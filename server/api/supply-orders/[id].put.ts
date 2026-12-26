import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { updateOrder, listOrders } from '../../utils/supplyOrders'

/** Change an order: its date, PO number, confirmed ETA (each change kept), notes, or a line's quantity / price paid. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const body = await readBody(event)
  const today = await teamToday({ query }, user.team_id!)
  await transaction((client) => updateOrder(client, siteId, user, id, today, body))
  return (await listOrders({ query }, siteId, today, { ids: [id] }))[0]
})
