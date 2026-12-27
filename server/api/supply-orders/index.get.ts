import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { listOrders } from '../../utils/supplyOrders'

/** The site's orders still open; `?past=1`: those received or closed, ordered in the last year. */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  return { today, orders: await listOrders({ query }, siteId, today, getQuery(event).past ? 'past' : 'open') }
})
