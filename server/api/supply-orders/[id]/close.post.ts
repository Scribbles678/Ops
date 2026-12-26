import { query, transaction } from '../../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../../utils/authorize'
import { teamToday } from '../../../utils/teamTime'
import { closeOrder, listOrders } from '../../../utils/supplyOrders'
import { suggestFromEstimate } from '../../../utils/supplySuggestions'

/** Close an open order (cancelled, or the rest won't come) with a `reason`. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event)
  await transaction(async (client) => {
    const dropped = await closeOrder(client, siteId, user, id, today, body)
    // What it was going to bring is no longer coming: back on To order if that leaves it at min.
    await suggestFromEstimate(client, siteId, user, today, dropped, 'the order it was on was closed')
  })
  return (await listOrders({ query }, siteId, today, { ids: [id] }))[0]
})
