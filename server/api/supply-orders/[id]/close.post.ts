import { query, transaction } from '../../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../../utils/authorize'
import { teamToday } from '../../../utils/teamTime'
import { closeOrder, listOrders } from '../../../utils/supplyOrders'

/** Close an open order (cancelled, or the rest won't come) with a `reason`. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event)
  await transaction((client) => closeOrder(client, siteId, user, id, today, body))
  return (await listOrders({ query }, siteId, today, id))[0]
})
