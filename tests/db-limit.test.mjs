/**
 * A stuck statement is stopped, says so plainly, and leaves nothing behind
 * (server/utils/db.ts). Run by `npm run check` with a limit of its own.
 */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { ready, DB_ } from './helpers.mjs'
import { loadTs } from './load-ts.mjs'

const skip = ready ? false : 'needs a database: npm run check'
let db
before(async () => {
  if (!ready) return
  Object.assign(process.env, { DATABASE_URL: DB_, DATABASE_SSL: 'false', DB_STATEMENT_TIMEOUT_MS: '300' })
  globalThis.createError = (e) => Object.assign(new Error(e.message), e) // h3's, which the server has everywhere
  db = await loadTs('server/utils/db.ts')
})
after(() => db?.getPool().end())

test('ordinary work is untouched', { skip }, async () => {
  assert.equal((await db.query('SELECT 1 AS n, pg_sleep(0.05)')).rows[0].n, 1)
})
test('a stuck statement is stopped with a plain message', { skip }, async () => {
  await assert.rejects(db.query('SELECT pg_sleep(5)'), (e) => e.statusCode === 503 && /took too long/.test(e.message))
})
test('inside a save, everything is undone and the connection goes on working', { skip }, async () => {
  await db.query('CREATE TABLE IF NOT EXISTS check_limit (n int)')
  await assert.rejects(db.transaction(async (c) => { await c.query('INSERT INTO check_limit VALUES (1)'); await c.query('SELECT pg_sleep(5)') }), /took too long/)
  assert.equal((await db.query('SELECT count(*)::int AS n FROM check_limit')).rows[0].n, 0)
  await db.query('DROP TABLE check_limit')
})
test('the first error survives a connection that died', { skip }, async () => {
  await assert.rejects(db.transaction(async (c) => { await c.query('SELECT pg_terminate_backend(pg_backend_pid())') }), (e) => !/ROLLBACK/i.test(e.message))
  assert.equal((await db.query('SELECT 2 AS n')).rows[0].n, 2)
})
