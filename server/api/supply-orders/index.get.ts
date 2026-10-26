import { query } from '../../utils/db'
import { requireSupplies, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { listOrders } from '../../utils/supplyOrders'

/** The site's orders: every one still open, plus the last year's received or closed ones. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  return { today, orders: await listOrders({ query }, siteId, today) }
})
