import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { buildOutlook } from '../../utils/supplyOutlook'

/**
 * Every active supply's status, most urgent first, the open orders with when each should
 * land, and a summary for the home card (docs/SUPPLIES.md phase 5).
 */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  const { projections: _projections, ...outlook } = await buildOutlook({ query }, siteId, today)
  return outlook
})
