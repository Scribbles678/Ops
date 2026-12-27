import { query } from '../../utils/db'
import { requireView, getTeamFilter } from '../../utils/authorize'
import { leaveDayRows } from '../../utils/leave'
import { isCalendarDate } from '../../../utils/localDate'
import { isUnplannedAbsence } from '../../utils/ptoUsage'
import { isLimited, limitedTimeOff } from '../../utils/boardView'

/**
 * Everyone's time off on one date: the pto_days rows, plus a row for each person on
 * a leave of absence that day (server/utils/leave.ts — pto_type 'leave', no notes),
 * so the builder, the schedule page and the display board leave them off all day.
 */
export default defineEventHandler(async (event) => {
  const user = requireView(event, 'schedule')
  const teamId = getTeamFilter(user)
  const date = getRouterParam(event, 'date')
  if (!isCalendarDate(date)) {
    throw createError({ statusCode: 400, message: `Invalid date: ${String(date)} (use YYYY-MM-DD)` })
  }

  // from_request: a row an approved request created. Whether it's planned depends on
  // when the request was made (isUnplannedAbsence: on the day itself or after =
  // unplanned), so the schedule page's popup says which instead of asking (migration 037).
  const [result, leaveDays] = await Promise.all([
    query<any>(
      `SELECT p.*, req.asked_on IS NOT NULL AS from_request, req.asked_on::text AS request_asked_on
       FROM pto_days p
       LEFT JOIN LATERAL (
         SELECT (r.created_at AT TIME ZONE t.timezone)::date AS asked_on
         FROM schedule_requests r JOIN teams t ON t.id = r.team_id
         WHERE r.created_pto_id = p.id LIMIT 1
       ) req ON true
       WHERE p.pto_date = $1 AND p.team_id = $2`,
      [date, teamId]
    ),
    leaveDayRows({ query }, teamId, date, date),
  ])
  const withPlanning = result.rows.map(({ request_asked_on, ...r }) => ({
    ...r,
    from_request_unplanned:
      r.from_request &&
      isUnplannedAbsence({ date, kind: r.pto_type, source: 'request', isUnplanned: null, askedOn: request_asked_on }),
  }))
  const rows = [...withPlanning, ...leaveDays]
  // The wall board shows protected sick time as plain time off, View only sees just "Off",
  // and neither is sent any more than that.
  return isLimited(user) ? limitedTimeOff(user, rows) : rows
})
