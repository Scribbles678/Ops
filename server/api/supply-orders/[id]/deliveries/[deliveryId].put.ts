import { query, transaction } from '../../../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../../../utils/authorize'
import { teamToday } from '../../../../utils/teamTime'
import { correctDelivery, listOrders } from '../../../../utils/supplyOrders'

/** Correct one line of a delivery typed wrong: { qty (0 = it never came), received_on?, reason }. The wrong entry is voided, not erased. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const deliveryId = getRouterParam(event, 'deliveryId') ?? ''
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event)
  await transaction((client) => correctDelivery(client, siteId, user, id, deliveryId, today, body))
  return (await listOrders({ query }, siteId, today, { ids: [id] }))[0]
})
