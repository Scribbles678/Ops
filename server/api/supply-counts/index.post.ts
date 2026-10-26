import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { startCount, getCount } from '../../utils/supplyCounts'

/** Start this week's count: a line per active supply, with what each is expected to be. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const today = await teamToday({ query }, user.team_id!)
  const id = await transaction((client) => startCount(client, siteId, user, today))
  return getCount({ query }, siteId, id)
})
