import { query, transaction } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { getCount, syncOpenCount } from '../../utils/supplyCounts'
import { UUID } from '../../utils/supplies'

/**
 * One count with its lines (supply, vendor, expected, counted, note). The count in
 * progress first catches up with any supply added or deactivated that the supply writes
 * didn't already put on it (syncOpenCount) — e.g. a count started before Oct 25's change.
 * Not when a View only account opens it: that saves, and can complete the count in their
 * name. They see it as it stands.
 */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const id = getRouterParam(event, 'id')
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, message: 'Count not found' })
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  if (!user.viewing) await transaction((client) => syncOpenCount(client, siteId, user, today))
  return getCount({ query }, siteId, id)
})
