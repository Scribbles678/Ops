import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { UUID, badRequest } from '../../utils/supplies'
import { listSuggestions, reachedMin, suggestFromEstimate } from '../../utils/supplySuggestions'

/** Put supplies that have reached min since they were counted on To order: { supply_ids }. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const ids = (await readBody(event))?.supply_ids
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string' || !UUID.test(id))) throw badRequest('Pick at least one supply.')
  const today = await teamToday({ query }, user.team_id!)
  await transaction((client) => suggestFromEstimate(client, siteId, user, today, ids, 'reached its min since it was counted'))
  return { lines: await listSuggestions({ query }, siteId), reached_min: await reachedMin({ query }, siteId, today) }
})
