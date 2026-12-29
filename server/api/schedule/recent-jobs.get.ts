import { query } from '../../utils/db'
import { requireTeamLead, getTeamFilter } from '../../utils/authorize'
import { recentJobRows } from '../../utils/recentJobs'
import { isCalendarDate } from '../../../utils/localDate'

/** GET /api/schedule/recent-jobs?before=YYYY-MM-DD — for the schedule builder. */
export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const { before } = getQuery(event)
  if (!isCalendarDate(before)) {
    throw createError({ statusCode: 400, message: `Invalid date: ${String(before)} (use YYYY-MM-DD)` })
  }
  return recentJobRows({ query }, getTeamFilter(user), before)
})
