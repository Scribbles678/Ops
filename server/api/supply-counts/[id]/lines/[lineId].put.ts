import { query, transaction } from '../../../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../../../utils/authorize'
import { teamToday } from '../../../../utils/teamTime'
import { saveCountLine } from '../../../../utils/supplyCounts'

/**
 * Save one line of a count still open to change: `counted_qty` (null clears it) and/or
 * `note`. Returns the line and `count` — whether the save completed the count (or undid that).
 */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const countId = getRouterParam(event, 'id') ?? ''
  const lineId = getRouterParam(event, 'lineId') ?? ''
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event)
  return transaction((client) => saveCountLine(client, siteId, user, today, countId, lineId, body))
})
