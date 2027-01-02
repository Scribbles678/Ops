import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { getCount } from '../../utils/supplyCounts'
import { UUID } from '../../utils/supplies'

/** One count with its lines (supply, vendor, expected, counted, note), as it stands: how a past one is opened. */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const id = getRouterParam(event, 'id')
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, message: 'Count not found' })
  return getCount({ query }, getSiteFilter(user), id)
})
