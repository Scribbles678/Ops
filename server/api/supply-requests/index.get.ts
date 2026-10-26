import { query } from '../../utils/db'
import { requireSupplies, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { listRequests } from '../../utils/supplyRequests'

/** The site's purchase requests: open ones by needed-by date, and those closed in the last 30 days. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getSiteFilter(user)
  return listRequests({ query }, siteId, await teamToday({ query }, user.team_id!))
})
