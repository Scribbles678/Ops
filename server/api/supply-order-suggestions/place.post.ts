import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { listOrders } from '../../utils/supplyOrders'
import { listSuggestions, placeSuggestions } from '../../utils/supplySuggestions'

/**
 * Place a vendor's To order (`vendor_id`, optional `po_number` and `confirmed_arrival`): it becomes an ordinary
 * order dated today. Returns the order and what's left on To order.
 */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event)
  const id = await transaction((client) => placeSuggestions(client, siteId, user, today, body))
  return {
    order: (await listOrders({ query }, siteId, today, { ids: [id] }))[0],
    suggestions: await listSuggestions({ query }, siteId, today),
  }
})
