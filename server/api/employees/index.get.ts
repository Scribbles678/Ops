import { query } from '../../utils/db'
import { requireView, getTeamFilter } from '../../utils/authorize'
import { isLimited, limitedEmployee } from '../../utils/boardView'
import { isCalendarDate } from '../../../utils/localDate'

export default defineEventHandler(async (event) => {
  const user = requireView(event, 'schedule')
  const teamId = getTeamFilter(user)
  const qs = getQuery(event)
  const activeOnly = qs.active === 'true'
  // Who was on the team that day, for the Schedule page: started, and not left yet. Plus
  // anyone with a schedule that day whatever their dates say, so no saved row goes missing.
  const on = qs.on === undefined ? null : String(qs.on)
  if (on !== null && !isCalendarDate(on)) throw createError({ statusCode: 400, message: 'on must be a date (YYYY-MM-DD)' })

  // The migration-036 dates as text (EMPLOYEE_DATES_AS_TEXT in server/utils/separations.ts
  // says why), and an inactive person's open leaving record: when and why they left,
  // for Team Setup's Inactive employees list.
  let sql = `SELECT e.*, e.start_date::text AS start_date, e.became_employee_on::text AS became_employee_on,
                    sep.last_day::text AS left_on, sep.reason AS left_reason
             FROM employees e
             LEFT JOIN LATERAL (
               SELECT s.last_day, s.reason FROM employee_separations s
               WHERE s.employee_id = e.id AND s.reactivated_on IS NULL
               ORDER BY s.last_day DESC, s.created_at DESC LIMIT 1
             ) sep ON NOT e.is_active`
  const params: unknown[] = []
  const conditions: string[] = []

  if (teamId) {
    conditions.push(`e.team_id = $${params.length + 1}`)
    params.push(teamId)
  }
  if (activeOnly) {
    conditions.push(`e.is_active = true`)
  }
  if (on) {
    params.push(on)
    const day = `$${params.length}::date`
    conditions.push(`(((e.start_date IS NULL OR e.start_date <= ${day}) AND (e.is_active OR sep.last_day >= ${day}))
      OR EXISTS (SELECT 1 FROM schedule_assignments a WHERE a.employee_id = e.id AND a.schedule_date = ${day}))`)
  }
  if (conditions.length) sql += ` WHERE ` + conditions.join(' AND ')
  sql += ` ORDER BY e.last_name, e.first_name`

  const result = await query(sql, params)
  // The kiosk (the shared wall iPad) loads this list for its request form. Everyone's
  // UPI in it would defeat "check my requests", which uses the UPI as a soft gate
  // (POST /api/schedule-requests/lookup checks it server-side). Team Setup and the
  // other lead screens still get it.
  if (isLimited(user)) return result.rows.map(limitedEmployee(user))
  return result.rows
})
