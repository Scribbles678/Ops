import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { toOrderView } from '../../utils/supplySuggestions'

/**
 * To order (docs/SUPPLIES.md): `lines` — what the weekly count suggests ordering, by
 * vendor; `reached_min` — supplies that have come down to min since they were counted, by
 * the estimate, and aren't on the list yet.
 */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  return toOrderView({ query }, siteId, today)
})
