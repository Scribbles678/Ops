import { query } from '../utils/db'
import { requireSuppliesView, getSiteFilter } from '../utils/authorize'
import { teamToday } from '../utils/teamTime'
import { orderWeek } from '../utils/supplyWeek'

/** Where this week's count and its orders stand (docs/SUPPLIES.md): the line on top of the Overview. */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  return orderWeek({ query }, siteId, await teamToday({ query }, user.team_id!))
})
