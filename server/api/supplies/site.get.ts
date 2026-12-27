import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'

/**
 * The site whose supplies this session sees — the site of the team it works in —
 * and the teams that share them (docs/SUPPLIES.md). A team with no site yet gets
 * getSiteFilter's 403, which says what to do.
 */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const result = await query<{ id: string; name: string; teams: string[] }>(
    `SELECT s.id, s.name,
            COALESCE((SELECT array_agg(t.name ORDER BY t.name) FROM teams t WHERE t.site_id = s.id), '{}') AS teams
     FROM sites s WHERE s.id = $1`,
    [siteId]
  )
  if (!result.rows[0]) throw createError({ statusCode: 404, message: 'Site not found' })
  return result.rows[0]
})
