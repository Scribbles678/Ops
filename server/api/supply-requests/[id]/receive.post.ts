import { query, transaction } from '../../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../../utils/authorize'
import { teamToday } from '../../../utils/teamTime'
import { markReceived, getRequest } from '../../../utils/supplyRequests'

/** Mark an ordered request received: received_on (default today). Coordinator, Supervisors, Super Admins. Logged. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event).catch(() => ({}))
  await transaction((client) => markReceived(client, siteId, user, id, today, body))
  return getRequest({ query }, siteId, id)
})
