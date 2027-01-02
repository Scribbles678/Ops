import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { updateOrder, listOrders } from '../../utils/supplyOrders'
import { suggestFromEstimate } from '../../utils/supplySuggestions'

/** Change an order: its date, PO number, confirmed ETA (each change kept), notes, or a line's quantity / price paid; `not_coming` on a line takes off what hasn't arrived. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const body = await readBody(event)
  const today = await teamToday({ query }, user.team_id!)
  await transaction(async (client) => {
    const dropped = await updateOrder(client, siteId, user, id, today, body)
    // No longer on the way: back on To order if that leaves it at min.
    if (dropped.length) await suggestFromEstimate(client, siteId, user, today, dropped, 'what was on order is not coming')
  })
  return (await listOrders({ query }, siteId, today, { ids: [id] }))[0]
})
