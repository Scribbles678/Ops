import { query } from '../../utils/db'
import { requireTeamLead, getTeamFilter } from '../../utils/authorize'
import { attendanceOn } from '../../utils/attendance'
import { teamToday } from '../../utils/teamTime'
import { canManageTeam } from '../../../utils/roles'
import { isCalendarDate } from '../../../utils/localDate'

/**
 * A day's attendance: every shift's stand-up and every roll call, with their marks.
 * Team Lead and up for today, because they take it. Any other day is late history, which
 * is for Supervisors and up (Michael, Dec 2026).
 */
export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const teamId = getTeamFilter(user)
  const date = getRouterParam(event, 'date')
  if (!isCalendarDate(date)) throw createError({ statusCode: 400, message: 'Use a date (YYYY-MM-DD)' })
  if (!canManageTeam(user) && date !== (await teamToday({ query }, teamId))) {
    throw createError({ statusCode: 403, message: 'Past attendance is for supervisors.' })
  }
  return attendanceOn({ query }, teamId, date)
})
