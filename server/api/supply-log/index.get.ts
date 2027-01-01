import { query } from '../../utils/db'
import { requireSuperAdmin, getSiteFilter } from '../../utils/authorize'

/**
 * The Supplies change log, newest first (migration 034; Supplies → Change log).
 * SUPER ADMINS ONLY, site-scoped: it's the record of the coordinator's work. Read-only — there is deliberately no
 * way to edit or delete an entry through the API.
 *
 * Query params: area (supply | vendor | count | order | request | settings), limit (default 25,
 * max 100), offset.
 */
const AREAS = ['supply', 'vendor', 'count', 'order', 'request', 'settings']

export default defineEventHandler(async (event) => {
  const user = requireSuperAdmin(event)
  const siteId = getSiteFilter(user)
  const p = getQuery(event)

  const values: unknown[] = [siteId]
  let where = 'WHERE site_id = $1'
  if (p.area && AREAS.includes(String(p.area))) {
    values.push(String(p.area))
    where += ` AND area = $${values.length}`
  }
  const limit = Math.min(100, Math.max(1, Number(p.limit) || 25))
  const offset = Math.max(0, Number(p.offset) || 0)

  const [rows, count] = await Promise.all([
    query<any>(
      `SELECT id, actor_name, area, action, entity_id, summary, created_at
       FROM supply_log ${where}
       ORDER BY created_at DESC, id
       LIMIT ${limit} OFFSET ${offset}`,
      values
    ),
    query<{ n: string }>(`SELECT count(*)::text AS n FROM supply_log ${where}`, values),
  ])
  return { entries: rows.rows, total: Number(count.rows[0]?.n ?? 0), limit, offset }
})
