import { query } from '../../utils/db'
import { requireSuperAdmin } from '../../utils/authorize'

/** Every site (Settings → Teams; migration 029). Which teams are in it: teams.site_id. */
export default defineEventHandler(async (event) => {
  requireSuperAdmin(event)
  const result = await query(`SELECT id, name, created_at FROM sites ORDER BY name`)
  return result.rows
})
