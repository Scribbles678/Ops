import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { createOrder, listOrders } from '../../utils/supplyOrders'

/** Place an order with one vendor (lines: supply, quantity, price paid). */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event)
  const id = await transaction((client) => createOrder(client, siteId, user, today, body))
  return (await listOrders({ query }, siteId, today, { ids: [id] }))[0]
})
