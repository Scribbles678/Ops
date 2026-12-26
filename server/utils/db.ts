import pg from 'pg'

const { Pool } = pg

let pool: pg.Pool | null = null

/**
 * How long one statement may run before the database stops it. The slowest in normal use
 * takes well under a second; one that runs for half a minute is stuck, and ten stuck ones
 * would hold every connection and stop the app for everyone. DB_STATEMENT_TIMEOUT_MS
 * changes it without a new build; 0 turns it off.
 */
const STATEMENT_TIMEOUT_MS = (() => {
  const v = Number(process.env.DB_STATEMENT_TIMEOUT_MS ?? 30_000)
  return Number.isInteger(v) && v >= 0 ? v : 30_000
})()
/** Postgres' code for a statement stopped by that limit. */
const STOPPED = '57014'
const tooSlow = (err: any) => {
  if (err?.code !== STOPPED) return err
  console.error(`[db] stopped a statement after ${STATEMENT_TIMEOUT_MS} ms`)
  return createError({ statusCode: 503, message: 'That took too long and was stopped. Nothing was saved. Try again in a moment.' })
}

export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL

    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not set')
    }

    pool = new Pool({
      connectionString,
      // SSL required for most hosted PostgreSQL (Rancher ingress, RDS, etc.)
      ssl: process.env.DATABASE_SSL === 'false'
        ? false
        : { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      // Notices a connection whose other end has gone (a database failover) instead of waiting on it.
      keepAlive: true,
    })
    // A SET, not a connection option: a connection pooler in front of Postgres refuses unknown options.
    pool.on('connect', (client) => {
      // A connection lost while in use (a database restart mid-save): the save fails with its own
      // error; without this the lost connection would also surface as an unhandled one.
      client.on('error', (err) => console.error('[db] a connection was lost', err.message))
      client.query(`SET statement_timeout = ${STATEMENT_TIMEOUT_MS}`).catch((err) => console.error('[db] could not set the time limit', err))
    })

    pool.on('error', (err) => {
      console.error('Unexpected error on idle PostgreSQL client', err)
    })
  }

  return pool
}

/**
 * Execute a parameterized query against the pool.
 * Usage: query('SELECT * FROM employees WHERE id = $1', [id])
 */
export async function query<T = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<pg.QueryResult<T>> {
  const client = getPool()
  return client.query<T>(text, params).catch((err) => { throw tooSlow(err) })
}

/**
 * Execute multiple queries in a single transaction.
 * Automatically rolls back on error.
 */
export async function transaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    // If the connection itself is gone the rollback fails too; the first error is the one that matters.
    await client.query('ROLLBACK').catch(() => {})
    throw tooSlow(err)
  } finally {
    client.release()
  }
}
