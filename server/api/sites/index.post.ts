import { query } from '../../utils/db'
import { requireSuperAdmin } from '../../utils/authorize'
import { checkSiteName } from '../../utils/siteName'

/** Create a site. Teams join it from their Site dropdown in Settings → Teams. */
export default defineEventHandler(async (event) => {
  requireSuperAdmin(event)
  const body = await readBody(event)
  const name = await checkSiteName(body?.name)
  const result = await query(
    `INSERT INTO sites (name) VALUES ($1) RETURNING id, name, created_at`,
    [name]
  )
  return result.rows[0]
})
