import { query } from '../../utils/db'
import { requireTeamLead, getSiteFilter } from '../../utils/authorize'
import { listMyRequests, siteCoordinators } from '../../utils/supplyRequests'

/**
 * The signed-in person's own purchase requests, who they go to, and the team they're
 * asked from (Team Leads' Purchase requests page and the request form).
 */
export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const siteId = getSiteFilter(user)
  const team = (await query<{ name: string }>('SELECT name FROM teams WHERE id = $1', [user.team_id])).rows[0]?.name ?? null
  return {
    team,
    coordinators: await siteCoordinators({ query }, siteId),
    requests: await listMyRequests({ query }, user.id),
  }
})
