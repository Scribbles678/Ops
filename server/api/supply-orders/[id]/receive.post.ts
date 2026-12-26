import { query, transaction } from '../../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../../utils/authorize'
import { teamToday } from '../../../utils/teamTime'
import { receiveOrder, listOrders } from '../../../utils/supplyOrders'

/** Record a delivery: `received_on` and how much of each line (`lines: [{ line_id, qty }]`). */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event)
  await transaction((client) => receiveOrder(client, siteId, user, id, today, body))
  return (await listOrders({ query }, siteId, today, { ids: [id] }))[0]
})
