/**
 * Each site's dropdown lists for Supplies (migrations 033, 041; Supplies → Settings): a
 * supply's Unit of measure and Category, and a vendor's How to order. The UofM list is
 * also what a vendor can sell a supply by (supplies.order_unit, 042). A supply or vendor
 * stores the chosen text, so renaming an option renames it on the site's rows in the
 * same transaction, and an option in use can't be removed. Each list is filled the first
 * time it's needed with the defaults (utils/supplyOptions.ts) plus anything the site's
 * rows already use, then marked done (sites.supply_option_kinds_seeded) so a removed
 * option never returns.
 */
import type { AuthUser } from './authorize'
import { badRequest, UUID } from './supplies'
import { logSupplyActivity } from './supplyLog'
import { DEFAULT_SUPPLY_OPTIONS, SUPPLY_OPTION_KINDS, isSupplyOptionKind, type SupplyOptionKind } from '../../utils/supplyOptions'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

export interface SupplyOption { id: string; kind: SupplyOptionKind; name: string; sort_order: number }

/**
 * The table and column each list feeds, and what its rows are called; `also` is a second
 * column holding the same list (a supply's selling unit, where 'uom' means its own UofM).
 * Fixed names, never from a request.
 */
const TARGET: Record<SupplyOptionKind, {
  table: 'supplies' | 'supply_vendors'; column: 'uom' | 'category' | 'order_method'; also?: 'order_unit'; one: string; many: string
}> = {
  uom: { table: 'supplies', column: 'uom', also: 'order_unit', one: 'supply', many: 'supplies' },
  category: { table: 'supplies', column: 'category', one: 'supply', many: 'supplies' },
  order_method: { table: 'supply_vendors', column: 'order_method', one: 'vendor', many: 'vendors' },
}
const rowsText = (kind: SupplyOptionKind, n: number) => `${n} ${n === 1 ? TARGET[kind].one : TARGET[kind].many}`
const kindNoun = (kind: SupplyOptionKind) => SUPPLY_OPTION_KINDS.find((k) => k.key === kind)!.noun

/** Fill each of a site's lists the first time (defaults + what its rows use), once per list. */
async function ensureSeeded(db: Queryable, siteId: string): Promise<void> {
  const row = (await db.query('SELECT supply_option_kinds_seeded AS done FROM sites WHERE id = $1', [siteId])).rows[0]
  if (!row) return
  const done = new Set<string>(row.done ?? [])
  const missing = SUPPLY_OPTION_KINDS.filter((k) => !done.has(k.key))
  if (!missing.length) return
  for (const { key } of missing) {
    const { table, column } = TARGET[key]
    const used = (await db.query(
      `SELECT DISTINCT ${column} AS v FROM ${table} WHERE site_id = $1 AND ${column} IS NOT NULL`, [siteId]
    )).rows.map((r) => r.v as string)
    const names = [...DEFAULT_SUPPLY_OPTIONS[key], ...used.filter((u) => !DEFAULT_SUPPLY_OPTIONS[key].some((d) => d.toLowerCase() === u.toLowerCase()))]
    await db.query(
      `INSERT INTO supply_options (site_id, kind, name, sort_order)
       SELECT $1, $2, n, o FROM unnest($3::text[]) WITH ORDINALITY AS t(n, o)
       ON CONFLICT DO NOTHING`,
      [siteId, key, names]
    )
  }
  await db.query(
    `UPDATE sites SET supply_option_kinds_seeded = ARRAY(SELECT DISTINCT unnest(supply_option_kinds_seeded || $2::text[])),
            supply_options_seeded = true
     WHERE id = $1`,
    [siteId, missing.map((k) => k.key)]
  )
}

/** The site's options, in list order. `fill`: false only looks (View only accounts save nothing). */
export async function siteOptions(db: Queryable, siteId: string, fill = true): Promise<SupplyOption[]> {
  if (fill) await ensureSeeded(db, siteId)
  return (await db.query(
    'SELECT id, kind, name, sort_order FROM supply_options WHERE site_id = $1 ORDER BY kind, sort_order, lower(name)', [siteId]
  )).rows
}

/** Every list, each option with how many of the site's rows use it (the Settings window). */
export async function listOptions(db: Queryable, siteId: string, fill = true) {
  const options = await siteOptions(db, siteId, fill)
  const out = Object.fromEntries(SUPPLY_OPTION_KINDS.map((k) => [k.key, []])) as unknown as Record<SupplyOptionKind, (SupplyOption & { used: number })[]>
  const used = new Map<string, number>()
  for (const { key } of SUPPLY_OPTION_KINDS) {
    for (const r of (await db.query(
      `SELECT v, count(DISTINCT id)::int AS n FROM (${usesSql(key)}) u GROUP BY v`, [siteId]
    )).rows) used.set(`${key}|${r.v}`, r.n)
  }
  for (const o of options) out[o.kind].push({ ...o, used: used.get(`${o.kind}|${o.name.toLowerCase()}`) ?? 0 })
  return out
}

/** Every (row id, lower(value)) of the site using a list — both columns where there are two. */
function usesSql(kind: SupplyOptionKind): string {
  const { table, column, also } = TARGET[kind]
  const main = `SELECT id, lower(${column}) AS v FROM ${table} WHERE site_id = $1 AND ${column} IS NOT NULL`
  return also ? `${main} UNION SELECT id, lower(${also}) FROM ${table} WHERE site_id = $1 AND ${also} <> 'uom'` : main
}

function readName(raw: unknown, kind: SupplyOptionKind): string {
  const { noun, max } = SUPPLY_OPTION_KINDS.find((k) => k.key === kind)!
  const name = typeof raw === 'string' ? raw.trim() : ''
  if (!name) throw badRequest(`Enter the ${noun}.`)
  if (name.length > max) throw badRequest(`A ${noun} can be at most ${max} characters.`)
  return name
}

async function assertFree(db: Queryable, siteId: string, kind: SupplyOptionKind, name: string, exceptId?: string) {
  const clash = (await db.query(
    `SELECT name FROM supply_options WHERE site_id = $1 AND kind = $2 AND lower(name) = lower($3) AND ($4::uuid IS NULL OR id <> $4::uuid)`,
    [siteId, kind, name, exceptId ?? null]
  )).rows[0]
  if (clash) throw createError({ statusCode: 409, message: `"${clash.name}" is already on the list.` })
}

/** Two people adding the same name at once: the unique index catches the second → the same 409. */
async function unlessTaken<T>(name: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write()
  } catch (e: any) {
    if (e?.code === '23505') throw createError({ statusCode: 409, message: `"${name}" is already on the list.` })
    throw e
  }
}

/** Add an option to the end of its list. */
export async function addOption(db: Queryable, siteId: string, user: AuthUser, body: unknown) {
  const b = (body ?? {}) as Record<string, unknown>
  if (!isSupplyOptionKind(b.kind)) throw badRequest('kind must be uom, category or order_method.')
  await ensureSeeded(db, siteId)
  const name = readName(b.name, b.kind)
  await assertFree(db, siteId, b.kind, name)
  const kind = b.kind
  const added = await unlessTaken(name, async () => (await db.query(
    `INSERT INTO supply_options (site_id, kind, name, sort_order)
     VALUES ($1, $2, $3, COALESCE((SELECT max(sort_order) + 1 FROM supply_options WHERE site_id = $1 AND kind = $2), 1))
     RETURNING id, kind, name, sort_order`,
    [siteId, kind, name]
  )).rows[0])
  await logSupplyActivity(db, { siteId, actor: user, area: 'settings', action: 'add', entityId: added.id, summary: `Added ${kindNoun(kind)} "${name}"` })
  return added
}

async function findOption(db: Queryable, siteId: string, id: string) {
  if (!UUID.test(id)) throw createError({ statusCode: 404, message: 'Option not found' })
  const o = (await db.query('SELECT id, kind, name FROM supply_options WHERE id = $1 AND site_id = $2 FOR UPDATE', [id, siteId])).rows[0]
  if (!o) throw createError({ statusCode: 404, message: 'Option not found' })
  return o as { id: string; kind: SupplyOptionKind; name: string }
}

/** Rename an option, and every row of the site that uses it. Returns how many rows changed and what they are. */
export async function renameOption(db: Queryable, siteId: string, user: AuthUser, id: string, body: unknown) {
  const o = await findOption(db, siteId, id)
  const name = readName(((body ?? {}) as Record<string, unknown>).name, o.kind)
  await assertFree(db, siteId, o.kind, name, id)
  await unlessTaken(name, () => db.query('UPDATE supply_options SET name = $3 WHERE id = $1 AND site_id = $2', [id, siteId, name]))
  const { table, column, also } = TARGET[o.kind]
  const r = await db.query(
    `UPDATE ${table} SET ${column} = $3, updated_at = now() WHERE site_id = $1 AND lower(${column}) = lower($2) RETURNING id`,
    [siteId, o.name, name]
  )
  const ids = new Set(r.rows.map((x) => x.id as string))
  if (also) {
    for (const x of (await db.query(
      `UPDATE ${table} SET ${also} = $3, updated_at = now() WHERE site_id = $1 AND ${also} <> 'uom' AND lower(${also}) = lower($2) RETURNING id`,
      [siteId, o.name, name]
    )).rows) ids.add(x.id)
  }
  const n = ids.size
  await logSupplyActivity(db, {
    siteId, actor: user, area: 'settings', action: 'edit', entityId: id,
    summary: `Renamed ${kindNoun(o.kind)} "${o.name}" to "${name}"${n ? ` (and on ${rowsText(o.kind, n)})` : ''}`,
  })
  return { from: o.name, to: name, kind: o.kind, changed: n, changed_text: n ? rowsText(o.kind, n) : '' }
}

/** Remove an option no row uses. */
export async function removeOption(db: Queryable, siteId: string, user: AuthUser, id: string) {
  const o = await findOption(db, siteId, id)
  const n = (await db.query(
    `SELECT count(DISTINCT id)::int AS n FROM (${usesSql(o.kind)}) u WHERE v = lower($2)`, [siteId, o.name]
  )).rows[0].n as number
  if (n) {
    throw createError({ statusCode: 409, message: `${rowsText(o.kind, n)} ${n === 1 ? 'uses' : 'use'} "${o.name}". Change ${n === 1 ? 'it' : 'them'} first, or rename it instead.` })
  }
  await db.query('DELETE FROM supply_options WHERE id = $1 AND site_id = $2', [id, siteId])
  await logSupplyActivity(db, { siteId, actor: user, area: 'settings', action: 'delete', entityId: id, summary: `Removed ${kindNoun(o.kind)} "${o.name}"` })
}

/**
 * A value must be on the site's list for its kind. Matched ignoring case and returned as
 * the list spells it, so "EACH" is saved as "each". null and undefined pass through.
 */
async function onList(db: Queryable, siteId: string, kind: SupplyOptionKind, value: string | null | undefined, plural: string) {
  if (value === undefined || value === null) return value
  const options = await siteOptions(db, siteId)
  const found = options.find((o) => o.kind === kind && o.name.toLowerCase() === value.toLowerCase())?.name
  if (!found) throw badRequest(`"${value}" isn't one of this site's ${plural}. Add it in Supplies → Settings first.`)
  return found
}

/** A supply's UofM, category and selling unit ('uom' = its own UofM) must be on the site's lists. */
export async function checkSupplyOptions(
  db: Queryable, siteId: string, fields: { uom?: string | null; category?: string | null; order_unit?: string | null }
): Promise<{ uom?: string; category?: string | null; order_unit?: string }> {
  const out: { uom?: string; category?: string | null; order_unit?: string } = {}
  if (fields.uom !== undefined && fields.uom !== null) out.uom = (await onList(db, siteId, 'uom', fields.uom, 'units of measure'))!
  if (fields.category !== undefined) out.category = await onList(db, siteId, 'category', fields.category, 'categories')
  if (fields.order_unit != null && fields.order_unit !== 'uom') {
    out.order_unit = (await onList(db, siteId, 'uom', fields.order_unit, 'units of measure'))!
  }
  return out
}

/** A vendor's How to order must be on the site's list (or empty). */
export async function checkVendorOptions(
  db: Queryable, siteId: string, fields: { order_method?: string | null }
): Promise<{ order_method?: string | null }> {
  if (fields.order_method === undefined) return {}
  return { order_method: await onList(db, siteId, 'order_method', fields.order_method, 'ordering methods') }
}
