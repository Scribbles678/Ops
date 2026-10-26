import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { updateOrder, listOrders } from '../../utils/supplyOrders'

/** Change an order: PO number, confirmed ETA (each change kept), notes, or a line's quantity / price paid. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const body = await readBody(event)
  await transaction((client) => updateOrder(client, siteId, user, id, body))
  return (await listOrders({ query }, siteId, await teamToday({ query }, user.team_id!), id))[0]
})
