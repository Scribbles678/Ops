import { query, transaction } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { getThisWeeksCount, syncOpenCount } from '../../utils/supplyCounts'

/**
 * This week's count with its lines, or the same sheet still empty (`id` null) before the
 * first number: opening it starts nothing. It first catches up with any supply added or
 * deactivated that the supply writes didn't already put on it (syncOpenCount). Not when a
 * View only account opens it: that saves, and can complete the count in their name. They
 * see it as it stands.
 */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  if (!user.viewing) await transaction((client) => syncOpenCount(client, siteId, user, today))
  return getThisWeeksCount({ query }, siteId, today)
})
