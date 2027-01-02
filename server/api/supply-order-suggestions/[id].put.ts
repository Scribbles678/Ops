import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { listSuggestions, updateSuggestion } from '../../utils/supplySuggestions'

/**
 * Change a To order line: `qty` (in the UofM) or `dismissed` (take it off / put it back).
 * Logged. Returns the whole To order list.
 */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const body = await readBody(event)
  await transaction((client) => updateSuggestion(client, siteId, user, id, body))
  return listSuggestions({ query }, siteId, await teamToday({ query }, user.team_id!))
})
