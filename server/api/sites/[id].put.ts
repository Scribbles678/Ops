import { query } from '../../utils/db'
import { requireSuperAdmin } from '../../utils/authorize'
import { checkSiteName } from '../../utils/siteName'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Rename a site (Settings → Teams). */
export default defineEventHandler(async (event) => {
  requireSuperAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, message: 'Site not found' })
  const body = await readBody(event)
  const name = await checkSiteName(body?.name, id)

  const result = await query(
    `UPDATE sites SET name = $1, updated_at = NOW() WHERE id = $2 RETURNING id, name, created_at`,
    [name, id]
  )
  if (!result.rows.length) throw createError({ statusCode: 404, message: 'Site not found' })
  return result.rows[0]
})
