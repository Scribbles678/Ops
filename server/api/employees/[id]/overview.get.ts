import { query } from '../../../utils/db'
import { requireTeamLead, getTeamFilter } from '../../../utils/authorize'
import { countBusinessDaysBetween, fmtDate, HOUR_CONSUMING_TYPES } from '../../../utils/ptoHours'
import { getPricedAbsences, isUnplannedAbsence } from '../../../utils/ptoUsage'
import { canLead, canManageTeam } from '../../../../utils/roles'
import { attendanceHistory } from '../../../utils/attendance'
import { teamToday, teamTimeZone, dateOnly } from '../../../utils/teamTime'
import { LEAVE_COLUMNS } from '../../../utils/leave'
import { getPersonAbsenceRates } from '../../../utils/siteMetrics'
import type { PricedAbsenceRow } from '../../../utils/ptoUsage'

/**
 * Employee Overview — every metric behind the dashboard, aggregated in SQL.
 *
 * Assignment reads UNION schedule_assignments with schedule_assignments_archive.
 * The old Database Cleanup feature moved rows older than 30 days into the archive;
 * it's gone now, but installs that ran it still hold real history there, and
 * omitting it would silently truncate every historical metric.
 *
 * Absence hours come from server/utils/ptoUsage.ts, so they are priced by the same
 * code as the approval rule and the availability strip — the numbers here always
 * agree with the PTO calendar. Planned vs unplanned is isUnplannedAbsence(), and the
 * planned / unplanned rates (and the team's, to compare) are Site Metrics' own
 * (getPersonAbsenceRates in server/utils/siteMetrics.ts).
 *
 * Query params: from, to (YYYY-MM-DD; default = trailing 12 months)
 *
 * Team Lead and above. The kiosk (the only role below that) could otherwise read any
 * teammate's absence notes, call-ins and rejection reasons; it never opens this page.
 */

/** Trailing window the error trend reports on. */
const WINDOW_DAYS = 30
/** Most sample points to plot, so a wide range stays readable. */
const MAX_POINTS = 60

const ASSIGNMENTS_UNION = `
  SELECT employee_id, job_function_id, schedule_date, start_time, end_time, team_id
  FROM schedule_assignments
  UNION ALL
  SELECT employee_id, job_function_id, schedule_date, start_time, end_time, team_id
  FROM schedule_assignments_archive
`

export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const viewerTeam = getTeamFilter(user)
  const employeeId = getRouterParam(event, 'id')
  const params = getQuery(event)

  if (!employeeId) {
    throw createError({ statusCode: 400, message: 'Employee id is required' })
  }

  // The site's today (teams.timezone): the server's clock is UTC.
  const today = dateOnly(await teamToday({ query }, viewerTeam))
  const todayStr = fmtDate(today)
  const timeZone = await teamTimeZone({ query }, viewerTeam)
  const defaultFrom = new Date(today)
  defaultFrom.setFullYear(defaultFrom.getFullYear() - 1)

  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(params.from ?? ''))
    ? String(params.from)
    : fmtDate(defaultFrom)
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(params.to ?? ''))
    ? String(params.to)
    : fmtDate(today)

  if (to < from) {
    throw createError({ statusCode: 400, message: '"to" must be on or after "from"' })
  }

  // Employee + team scoping, and the header: employee or contractor, start, and (if
  // they've left) the open leaving record — the lateral join GET /api/employees uses.
  const empResult = await query<any>(
    `SELECT e.id, e.first_name, e.last_name, e.is_active, e.team_id, s.name AS shift_name,
            e.is_contractor, e.start_date::text AS start_date, e.became_employee_on::text AS became_employee_on,
            t.name AS team_name,
            sep.last_day::text AS left_on, sep.reason AS left_reason, sep.notes AS left_notes,
            sep.recorded_by_name AS left_recorded_by
     FROM employees e
     LEFT JOIN shifts s ON s.id = e.shift_id
     LEFT JOIN teams t ON t.id = e.team_id
     LEFT JOIN LATERAL (
       SELECT x.last_day, x.reason, x.notes, x.recorded_by_name FROM employee_separations x
       WHERE x.employee_id = e.id AND x.reactivated_on IS NULL
       ORDER BY x.last_day DESC, x.created_at DESC LIMIT 1
     ) sep ON NOT e.is_active
     WHERE e.id = $1`,
    [employeeId]
  )
  const employee = empResult.rows[0]
  if (!employee) {
    throw createError({ statusCode: 404, message: 'Employee not found' })
  }
  if (viewerTeam && employee.team_id !== viewerTeam) {
    throw createError({ statusCode: 404, message: 'Employee not found' })
  }
  const teamId: string | null = employee.team_id

  // Every leave of absence they've had, whatever the period: the page says when
  // they're on one, and lists them.
  const leaves = (await query<any>(
    `SELECT ${LEAVE_COLUMNS} FROM employee_leaves WHERE employee_id = $1 AND team_id = $2 ORDER BY start_date DESC`,
    [employeeId, employee.team_id]
  )).rows

  const [mixResult, totalsResult, trainingResult, benchResult, requestResult, rates] = await Promise.all([
    // Work mix: hours + days per job function
    query<any>(
      `SELECT jf.id, jf.name, jf.color_code,
              ROUND(SUM(EXTRACT(EPOCH FROM (a.end_time - a.start_time)) / 3600)::numeric, 2) AS hours,
              COUNT(DISTINCT a.schedule_date)::int AS days
       FROM (${ASSIGNMENTS_UNION}) a
       JOIN job_functions jf ON jf.id = a.job_function_id
       WHERE a.employee_id = $1 AND a.schedule_date BETWEEN $2 AND $3
       GROUP BY jf.id, jf.name, jf.color_code
       ORDER BY hours DESC`,
      [employeeId, from, to]
    ),

    // Totals: days, hours, block count/length
    query<any>(
      `SELECT COUNT(DISTINCT a.schedule_date)::int AS days_scheduled,
              COUNT(*)::int AS blocks,
              COALESCE(ROUND(SUM(EXTRACT(EPOCH FROM (a.end_time - a.start_time)) / 3600)::numeric, 2), 0) AS hours,
              COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (a.end_time - a.start_time)) / 3600)::numeric, 2), 0) AS avg_block_hours,
              MIN(a.schedule_date)::text AS first_date,
              MAX(a.schedule_date)::text AS last_date
       FROM (${ASSIGNMENTS_UNION}) a
       WHERE a.employee_id = $1 AND a.schedule_date BETWEEN $2 AND $3`,
      [employeeId, from, to]
    ),

    // How many functions they're trained on ("Functions worked … of N trained").
    query<any>(`SELECT COUNT(*)::int AS trained FROM employee_training WHERE employee_id = $1`, [employeeId]),

    // Team benchmark: the average number of functions active staff worked in the period
    query<any>(
      `SELECT ROUND(AVG(worked)::numeric, 2) AS avg_worked
       FROM (
         SELECT e.id,
           (SELECT COUNT(DISTINCT a.job_function_id) FROM (${ASSIGNMENTS_UNION}) a
             WHERE a.employee_id = e.id AND a.schedule_date BETWEEN $1 AND $2) AS worked
         FROM employees e
         WHERE e.is_active AND ($3::uuid IS NULL OR e.team_id = $3::uuid)
       ) x`,
      [from, to, teamId]
    ),

    // Requests: status counts, notice given, and the raw rows for the log. The day it
    // was asked for is the SITE's date: on the server's UTC clock an evening request
    // is already tomorrow, which made the notice a day short.
    query<any>(
      `SELECT id, request_type, status, request_date::text AS request_date,
              start_time::text AS start_time, end_time::text AS end_time,
              rejection_reason, notes, created_at, is_protected_sick,
              (created_at AT TIME ZONE $4)::date::text AS submitted_on
       FROM schedule_requests
       WHERE employee_id = $1 AND request_date BETWEEN $2 AND $3
       ORDER BY request_date DESC`,
      [employeeId, from, to, timeZone]
    ),

    // Planned / unplanned absence rates, theirs and their team's (Site Metrics' rule).
    teamId ? getPersonAbsenceRates({ query }, { teamId, employeeId, from, to, today: todayStr }) : null,
  ])

  const totals = totalsResult.rows[0] ?? {}
  const totalHours = Number(totals.hours ?? 0)

  const workMix = mixResult.rows.map((r: any) => ({
    id: r.id,
    name: r.name,
    color: r.color_code,
    hours: Number(r.hours),
    days: r.days,
    share: totalHours > 0 ? Math.round((Number(r.hours) / totalHours) * 1000) / 10 : 0,
  }))

  const functionsTrained: number = trainingResult.rows[0]?.trained ?? 0

  // --- Absences (priced by the shared PTO helpers) --------------------------
  const absences = await getPricedAbsences({ query }, { employeeId }, from, to)
  // "Taken" is time off that has happened. "All" reaches into the future (a schedule
  // already published), so booked vacation used to be counted as taken; it's counted
  // apart now, as booked ahead.
  const taken = absences.filter((a) => a.date <= todayStr)
  const booked = absences.filter((a) => a.date > todayStr)
  const sumHours = (list: typeof absences) => Math.round(list.reduce((s, a) => s + a.hours, 0) * 100) / 100

  // Time off taken, planned and unplanned (isUnplannedAbsence — Site Metrics' rule):
  // each by kind, with the protected sick time among it.
  const plannedTaken = taken.filter((a) => !isUnplannedAbsence(a))
  const unplannedTaken = taken.filter(isUnplannedAbsence)
  const timeOffGroup = (list: PricedAbsenceRow[]) => {
    const byKind = new Map<string, { kind: string; count: number; hours: number }>()
    for (const a of list) {
      const bucket = byKind.get(a.kind) ?? { kind: a.kind, count: 0, hours: 0 }
      bucket.count++
      bucket.hours += a.hours
      byKind.set(a.kind, bucket)
    }
    return {
      count: list.length,
      hours: sumHours(list),
      sickHours: sumHours(list.filter((a) => a.isProtectedSick)),
      kinds: [...byKind.values()]
        .map((k) => ({ ...k, hours: Math.round(k.hours * 100) / 100 }))
        .sort((a, b) => b.hours - a.hours || b.count - a.count),
    }
  }
  // Unplanned only: a Friday booked off weeks ahead isn't a pattern worth flagging.
  const unplannedByWeekday = [0, 0, 0, 0, 0, 0, 0] // Sun..Sat
  for (const a of unplannedTaken) {
    const [y, m, d] = a.date.split('-').map(Number)
    unplannedByWeekday[new Date(y, m - 1, d).getDay()]++
  }
  const absenceHours = sumHours(taken)
  const callIns = taken.filter((a) => a.kind === 'call_in').length

  // --- Requests -------------------------------------------------------------
  const requests = requestResult.rows
  const approved = requests.filter((r: any) => r.status === 'approved')
  const noticeDays = approved
    .map((r: any) => countBusinessDaysBetween(dateOnly(r.submitted_on), dateOnly(r.request_date)))
    .filter((n: number) => n >= 0)
  const avgNotice = noticeDays.length
    ? Math.round((noticeDays.reduce((s: number, n: number) => s + n, 0) / noticeDays.length) * 10) / 10
    : null

  // --- Activity log: requests + time off entered by hand, newest first --------
  // `source` says which storage convention the times follow (request rows and pto_days
  // rows differ — utils/requestDisplay.ts, utils/ptoDisplay.ts), and `kind` is the
  // request_type or pto_type, so the page labels both with the shared helpers.
  // `unplanned` and `sick` are the row's tags, by isUnplannedAbsence() — an approved
  // time-off request made on the day it's for, or after, is unplanned.
  const activity = [
    ...requests.map((r: any) => ({
      id: `req-${r.id}`,
      date: r.request_date,
      source: 'request',
      kind: r.request_type,
      status: r.status,
      startTime: r.start_time,
      endTime: r.end_time,
      notes: r.rejection_reason || r.notes || null,
      unplanned:
        r.status === 'approved' &&
        HOUR_CONSUMING_TYPES.includes(r.request_type) &&
        isUnplannedAbsence({ date: r.request_date, kind: r.request_type, source: 'request', isUnplanned: null, askedOn: r.submitted_on }),
      sick: r.is_protected_sick === true,
    })),
    ...absences
      .filter((a) => a.source === 'pto_day')
      .map((a, i) => ({
        id: `pto-${a.date}-${i}`,
        date: a.date,
        source: 'pto_day',
        kind: a.kind,
        status: a.kind === 'call_in' ? 'logged' : 'manual',
        startTime: a.startTime,
        endTime: a.endTime,
        notes: a.notes,
        unplanned: isUnplannedAbsence(a),
        sick: a.isProtectedSick,
      })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))

  const bench = benchResult.rows[0] ?? {}

  // --- Performance: errors + notes (ADMIN ONLY) -----------------------------
  // Team Lead and above (utils/roles.ts) — the same line the write endpoints draw.
  // Everyone past requireTeamLead meets it now; the check stays so the review
  // material can't come back for a lower role if that gate ever changes.
  const isAdmin = canLead(user)
  let performance: any = null
  // Attendance points (migration 019): half or full points on a date. Admin-only
  // like the performance tables, and null for everyone else so the UI hides the
  // tile, the button and the list together.
  let attendancePoints: { total: number; entries: any[] } | null = null

  if (isAdmin) {
    const pointRows = await query<any>(
      `SELECT ap.id, ap.point_date::text AS point_date, ap.points, ap.notes, ap.created_at,
              COALESCE(u.full_name, u.username) AS logged_by
       FROM attendance_points ap
       LEFT JOIN user_profiles u ON u.id = ap.created_by
       WHERE ap.employee_id = $1 AND ap.point_date BETWEEN $2 AND $3
       ORDER BY ap.point_date DESC, ap.created_at DESC`,
      [employeeId, from, to]
    )
    const entries = pointRows.rows.map((r: any) => ({ ...r, points: Number(r.points) }))
    attendancePoints = {
      total: Math.round(entries.reduce((s: number, r: any) => s + r.points, 0) * 10) / 10,
      entries,
    }
    // The trend reports a trailing 30-day count, so it needs 30 days of history
    // BEFORE the visible range — otherwise a short period (7d) would compute a
    // "30-day" figure from only 7 days of data and badly undercount.
    // Totals and the entries list are filtered back to [from, to] below.
    const lookbackFrom = (() => {
      const [y, m, d] = from.split('-').map(Number)
      const dt = new Date(y, m - 1, d)
      dt.setDate(dt.getDate() - WINDOW_DAYS)
      return fmtDate(dt)
    })()

    const [errorRows, noteRows] = await Promise.all([
      query<any>(
        `SELECT pe.id, pe.error_date::text AS error_date, pe.error_count, pe.error_type,
                pe.notes, pe.job_function_id, jf.name AS job_function_name,
                COALESCE(u.full_name, u.username) AS logged_by
         FROM performance_errors pe
         LEFT JOIN job_functions jf ON jf.id = pe.job_function_id
         LEFT JOIN user_profiles u ON u.id = pe.created_by
         WHERE pe.employee_id = $1 AND pe.error_date BETWEEN $2 AND $3
         ORDER BY pe.error_date DESC, pe.created_at DESC`,
        [employeeId, lookbackFrom, to]
      ),
      query<any>(
        `SELECT pn.id, pn.note_date::text AS note_date, pn.category, pn.body, pn.tag,
                pn.created_at, pn.updated_at,
                COALESCE(u.full_name, u.username, 'Unknown') AS author
         FROM performance_notes pn
         LEFT JOIN user_profiles u ON u.id = pn.created_by
         WHERE pn.employee_id = $1 AND pn.note_date BETWEEN $2 AND $3
         ORDER BY pn.note_date DESC, pn.created_at DESC`,
        [employeeId, from, to]
      ),
    ])

    // perDay spans the lookback so the rolling window is correct; the visible
    // totals and entries list use only rows inside [from, to].
    const perDay: Record<string, number> = {}
    for (const r of errorRows.rows) {
      perDay[r.error_date] = (perDay[r.error_date] ?? 0) + (Number(r.error_count) || 0)
    }

    const visibleErrors = errorRows.rows.filter((r: any) => r.error_date >= from && r.error_date <= to)

    let totalErrors = 0
    const byFunction: Record<string, { name: string; count: number }> = {}
    for (const r of visibleErrors) {
      const n = Number(r.error_count) || 0
      totalErrors += n
      const key = r.job_function_id || 'none'
      const bucket = (byFunction[key] ??= { name: r.job_function_name || 'Unspecified', count: 0 })
      bucket.count += n
    }

    // Rolling 30-day count.
    //
    // One person logs maybe 1–3 errors a month, so raw per-day counts are mostly
    // zeros with the occasional 1 — noise, not a trend. A trailing 30-day window
    // turns those sparse events into a curve with a readable direction.
    const dates = Object.keys(perDay).sort()
    const trend: { date: string; count: number }[] = []

    if (dates.length) {
      const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
      const DAY_MS = 86400000

      // End at today, or the range end if that's earlier; never before the last error.
      const rangeEnd = parse(to)
      const lastError = parse(dates[dates.length - 1])
      let end = today < rangeEnd ? new Date(today) : rangeEnd
      if (end < lastError) end = lastError

      // The plotted span follows the SELECTED PERIOD: ask for 90d and you see 90
      // days, including any flat stretch with no errors — that emptiness is itself
      // information, and trimming it would make recent activity look like the whole
      // story. The exception is the unbounded "All" preset (sent as 2000-01-01),
      // where we anchor to the data instead of plotting decades of nothing.
      const UNBOUNDED_DAYS = 3 * 365
      const rangeStart = parse(from)
      const firstError = parse(dates[0])
      const naturalStart = new Date(firstError)
      naturalStart.setDate(naturalStart.getDate() - WINDOW_DAYS)

      const requestedSpan = Math.round((end.getTime() - rangeStart.getTime()) / DAY_MS)
      let start = requestedSpan > UNBOUNDED_DAYS ? naturalStart : rangeStart
      if (start > end) start = new Date(end)

      // Never plot more than MAX_POINTS worth; clamp the left edge if needed.
      const spanDays = Math.round((end.getTime() - start.getTime()) / DAY_MS)
      const stepDays = Math.max(1, Math.ceil((spanDays + 1) / MAX_POINTS))
      if (spanDays / stepDays > MAX_POINTS) {
        start = new Date(end)
        start.setDate(start.getDate() - (MAX_POINTS - 1) * stepDays)
      }

      const sampleAt = (day: Date) => {
        const windowStart = new Date(day)
        windowStart.setDate(windowStart.getDate() - (WINDOW_DAYS - 1))
        let count = 0
        for (const [d, n] of Object.entries(perDay)) {
          const dd = parse(d)
          if (dd >= windowStart && dd <= day) count += n
        }
        trend.push({ date: fmtDate(day), count })
      }

      for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + stepDays)) {
        sampleAt(cursor)
      }

      // The walk can stop short of `end`, which would drop the most recent errors
      // and make the endpoint label ("N in last 30d") wrong. Always finish on `end`.
      if (!trend.length || trend[trend.length - 1].date !== fmtDate(end)) {
        sampleAt(end)
      }
    }

    // Tally quick-add tags so repeat incidents are countable, which free text isn't.
    const tagCounts: Record<string, number> = {}
    for (const n of noteRows.rows) {
      if (n.tag) tagCounts[n.tag] = (tagCounts[n.tag] ?? 0) + 1
    }

    performance = {
      totalErrors,
      // Only rows inside [from, to]. The extra lookback rows exist purely to make
      // the rolling window correct and must not appear in the period's own list.
      errorEntries: visibleErrors.length,
      windowDays: WINDOW_DAYS,
      trend,
      current30: trend.length ? trend[trend.length - 1].count : 0,
      peak30: trend.reduce((m, p) => Math.max(m, p.count), 0),
      byFunction: Object.values(byFunction).sort((a, b) => b.count - a.count),
      errors: visibleErrors,
      notes: noteRows.rows,
      tagCounts: Object.entries(tagCounts)
        .map(([tag, count]) => ({ tag, count }))
        .sort((a, b) => b.count - a.count),
    }
  }

  return {
    canSeePerformance: isAdmin,
    performance,
    attendancePoints,
    // Stand-ups missed or come to late (migration 049): Supervisors and up; null hides it.
    standUps: canManageTeam(user) ? await attendanceHistory({ query }, { teamId: teamId ?? viewerTeam, employeeId, from, to, timeZone }) : null,
    timeZone,
    employee: {
      id: employee.id,
      name: `${employee.last_name}, ${employee.first_name}`,
      firstName: employee.first_name,
      lastName: employee.last_name,
      shift: employee.shift_name,
      isActive: employee.is_active,
      isContractor: employee.is_contractor,
      startDate: employee.start_date,
      becameEmployeeOn: employee.became_employee_on,
      teamName: employee.team_name,
      // Their open leaving record; null while active, or if deactivated before migration 036.
      left: employee.left_on
        ? {
            lastDay: employee.left_on,
            reason: employee.left_reason,
            notes: employee.left_notes,
            recordedBy: employee.left_recorded_by,
          }
        : null,
    },
    leaves,
    today: todayStr,
    range: { from, to },
    rates,
    summary: {
      daysScheduled: totals.days_scheduled ?? 0,
      hoursScheduled: totalHours,
      blocks: totals.blocks ?? 0,
      avgBlockHours: Number(totals.avg_block_hours ?? 0),
      blocksPerDay: totals.days_scheduled
        ? Math.round((totals.blocks / totals.days_scheduled) * 10) / 10
        : 0,
      avgHoursPerDay: totals.days_scheduled
        ? Math.round((totalHours / totals.days_scheduled) * 10) / 10
        : 0,
      firstDate: totals.first_date,
      lastDate: totals.last_date,
      functionsWorked: workMix.length,
      functionsTrained,
      absenceHours,
      callIns,
      bookedHours: sumHours(booked),
      bookedCount: booked.length,
    },
    workMix,
    skills: {
      teamAvgWorked: bench.avg_worked != null ? Number(bench.avg_worked) : null,
    },
    attendance: {
      planned: timeOffGroup(plannedTaken),
      unplanned: timeOffGroup(unplannedTaken),
      unplannedByWeekday,
      totalHours: absenceHours,
      requestsSubmitted: requests.length,
      requestsApproved: approved.length,
      requestsRejected: requests.filter((r: any) => r.status === 'rejected').length,
      shiftChanges: approved.filter((r: any) => r.request_type === 'shift_swap').length,
      avgNoticeBusinessDays: avgNotice,
    },
    activity,
  }
})
