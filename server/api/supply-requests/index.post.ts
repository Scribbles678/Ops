import { query, transaction } from '../../utils/db'
import { requireTeamLead, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { createRequest, getRequest } from '../../utils/supplyRequests'

/**
 * Ask the site's Supplies Coordinator to buy something — Team Leads, Supervisors and
 * Super Admins (requireTeamLead). Body: item, link?, quantity, price_each?, need_by, reason.
 */
export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const siteId = getWriteSiteId(user)
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event)
  const id = await transaction((client) => createRequest(client, siteId, user, today, body))
  return getRequest({ query }, siteId, id)
})
