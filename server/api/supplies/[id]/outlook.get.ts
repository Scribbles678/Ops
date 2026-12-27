import { query } from '../../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../../utils/authorize'
import { teamToday, teamTimeZone } from '../../../utils/teamTime'
import { supplyDetail } from '../../../utils/supplyDetail'

/** One supply's page: outlook, level history, projection, usage the counts show, lead times, what happened. */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  return supplyDetail({ query }, siteId, getRouterParam(event, 'id') ?? '', today, await teamTimeZone({ query }, user.team_id!))
})
