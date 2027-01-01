import { query } from '../../utils/db'
import { requireSupplies, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { countSettings } from '../../utils/supplyCounts'
import { canManageTeam } from '../../../utils/roles'

/** The site's Supplies settings (Supplies → Settings): the count day, the working days, the stock battery, and whether this person may change them. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getSiteFilter(user)
  return countSettings({ query }, siteId, await teamToday({ query }, user.team_id!), canManageTeam(user))
})
