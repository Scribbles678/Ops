import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { listRequests } from '../../utils/supplyRequests'

/** The site's purchase requests: open ones by needed-by date, and those closed in the last 30 days; `?all=1`: every closed one. */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  return listRequests({ query }, siteId, await teamToday({ query }, user.team_id!), !!getQuery(event).all)
})
