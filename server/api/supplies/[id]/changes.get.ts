import { query } from '../../../utils/db'
import { requireSupplies, getSiteFilter } from '../../../utils/authorize'
import { UUID } from '../../../utils/supplies'

/** One supply's recorded changes to min, max, daily usage and active, newest first. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getSiteFilter(user)
  const id = getRouterParam(event, 'id')
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, message: 'Supply not found' })

  const r = await query(
    `SELECT id, field, old_value, new_value, changed_by_name, changed_at
     FROM supply_changes WHERE supply_id = $1 AND site_id = $2
     ORDER BY changed_at DESC LIMIT 100`,
    [id, siteId]
  )
  return r.rows
})
