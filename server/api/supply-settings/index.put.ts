import { query, transaction } from '../../utils/db'
import { requireSupervisor, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { countSettings, saveSupplySettings } from '../../utils/supplyCounts'

/**
 * Change the site's weekly count day and/or the days it works — SUPERVISORS AND SUPER
 * ADMINS ONLY (the Supplies Coordinator sees them, read-only). Body: { count_weekday?:
 * 0–6, work_days?: [0–6, …] } (0 = Sunday). Each change is logged.
 */
export default defineEventHandler(async (event) => {
  const user = requireSupervisor(event)
  const siteId = getWriteSiteId(user)
  const today = await teamToday({ query }, user.team_id!)
  const body = await readBody(event)
  await transaction((client) => saveSupplySettings(client, siteId, user, today, body))
  return countSettings({ query }, siteId, today, true)
})
