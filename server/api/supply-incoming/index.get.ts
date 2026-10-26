import { query } from '../../utils/db'
import { requireTeamLead, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { incomingMonth, isMonth } from '../../utils/supplyCalendar'

/**
 * "What's coming in" for Team Leads (and Supervisors) on the Purchase requests page: one
 * month of deliveries due / overdue / received and purchase requests due or received, at
 * the site of the session's team. No counts, orders placed or prices. ?month=YYYY-MM.
 */
export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  const month = getQuery(event).month
  if (month !== undefined && !isMonth(month)) throw createError({ statusCode: 400, message: 'month must be YYYY-MM.' })
  return incomingMonth({ query }, siteId, today, (month as string | undefined) ?? today.slice(0, 7))
})
