import { query, transaction } from '../../../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../../../utils/authorize'
import { teamToday } from '../../../../utils/teamTime'
import { saveCountLine } from '../../../../utils/supplyCounts'

/**
 * Save one supply on the count due `due`: `counted_qty` (null clears it). By day and supply,
 * not by row, because the week's first number is what starts its count. Returns the line and
 * `count` — whether the save completed the count (or undid that).
 */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const due = getRouterParam(event, 'due') ?? ''
  const supplyId = getRouterParam(event, 'supplyId') ?? ''
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event)
  return transaction((client) => saveCountLine(client, siteId, user, today, due, supplyId, body))
})
