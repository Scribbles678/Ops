import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { toOrderView } from '../../utils/supplySuggestions'

/**
 * To order (docs/SUPPLIES.md): `lines` — what the weekly count suggests ordering, by
 * vendor; `week` — where the count and its orders stand; `runs_out_soon` — supplies that run out
 * before the next count's order could come; `too_late` — orders already placed that come after a
 * supply runs out; `first_out` — what runs out first on each open order.
 */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  return toOrderView({ query }, siteId, today)
})
