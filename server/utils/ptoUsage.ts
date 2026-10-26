import {
  HOUR_CONSUMING_TYPES,
  hoursForPtoDay,
  hoursForRequest,
  type ShiftInfo,
} from './ptoHours'
import { PTO_TYPE_FOR_REQUEST } from './timeOff'
import { countsLeaveInLimit, isWorkingDay, openWeekendDays } from '../../utils/requestRuleSettings'

/**
 * Team-wide PTO hours already committed, per date.
 *
 * Counts these, which together are "who is already off":
 *   1. approved schedule_requests of an hour-consuming type
 *   2. pto_days rows NOT materialized by a request — manual entries and call-ins
 *   3. days of a leave of absence (employee_leaves, migration 028) — ONLY when the
 *      team counts them (Request rules, count_leave_in_pto_limit; off by default),
 *      each a full day at that person's shift hours, on days the site works, for
 *      active people, and not on a day (1) or (2) already charges them for
 *
 * (2) is deduped against (1) via schedule_requests.created_pto_id so an approved
 * request and the pto_days row it created are never both charged.
 *
 * Each row is priced against the employee's effective shift for that date, honouring
 * a shift_swap if one exists.
 */

/** Anything with .query — the pool helper or an in-transaction client. */
interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>
}

interface PricedRow {
  date: string
  shift: ShiftInfo
}

const shiftFrom = (r: any): ShiftInfo => ({
  start_time: r.shift_start,
  end_time: r.shift_end,
  lunch_start: r.lunch_start,
  lunch_end: r.lunch_end,
})

// Effective shift for the employee on the row's date: the swapped shift if one is
// on file for that date, otherwise their default shift.
const SHIFT_JOIN = `
  JOIN employees e ON e.id = src.employee_id
  LEFT JOIN shift_swaps sw ON sw.employee_id = src.employee_id AND sw.swap_date = src.the_date
  LEFT JOIN shifts sh ON sh.id = COALESCE(sw.swapped_shift_id, e.shift_id)
`

const SHIFT_COLS = `
  sh.start_time::text  AS shift_start,
  sh.end_time::text    AS shift_end,
  sh.lunch_start::text AS lunch_start,
  sh.lunch_end::text   AS lunch_end
`

/**
 * Returns a map of YYYY-MM-DD -> hours already used, for every date in the inclusive
 * range that has any usage. Dates with no absences are simply absent from the map.
 *
 * `teamId` null means no team filter (super admin viewing every team) — note the
 * approval rule itself is always single-team, so callers that need the two to agree
 * should pass a concrete team.
 */
export async function getUsedHoursByDate(
  db: Queryable,
  teamId: string | null,
  dateFrom: string,
  dateTo: string
): Promise<Record<string, number>> {
  const breakdown = await getUsedHoursBreakdownByDate(db, teamId, dateFrom, dateTo)
  const used: Record<string, number> = {}
  for (const [date, b] of Object.entries(breakdown)) used[date] = b.total
  return used
}

/** How a date's committed hours split by where they came from. */
export interface UsedHoursBreakdown {
  /** Approved schedule_requests - time off that went through the request workflow. */
  approved: number
  /** Unplanned call-ins: pto_days with pto_type 'call_in' and no originating request. */
  callIn: number
  /** Any other pto_days entered by hand, with no originating request. */
  manual: number
  /** Days of a leave of absence; always 0 unless the team counts leave toward the limit. */
  leave: number
  /** approved + callIn + manual + leave. */
  total: number
}

/**
 * The same accounting as getUsedHoursByDate, itemised by source.
 *
 * getUsedHoursByDate is a thin wrapper over this, so the total a supervisor reads
 * on the calendar is by construction the same number the approval rule measures
 * against the cap - they cannot drift apart, which is the failure this whole area
 * has already suffered twice.
 *
 * The `manual` bucket exists because "approved + call-ins" does NOT add up: an
 * admin can enter a pto_days row directly, and rows with no pto_type at all exist
 * in real data. Dropping them would quietly understate the day.
 */
export async function getUsedHoursBreakdownByDate(
  db: Queryable,
  teamId: string | null,
  dateFrom: string,
  dateTo: string
): Promise<Record<string, UsedHoursBreakdown>> {
  const used: Record<string, UsedHoursBreakdown> = {}
  const round2 = (n: number) => Math.round(n * 100) / 100
  const bucket = (date: string): UsedHoursBreakdown =>
    (used[date] ??= { approved: 0, callIn: 0, manual: 0, leave: 0, total: 0 })
  const add = (date: string, hours: number, kind: 'approved' | 'callIn' | 'manual' | 'leave' = 'approved') => {
    if (!hours) return
    const b = bucket(date)
    b[kind] = round2(b[kind] + hours)
    b.total = round2(b.approved + b.callIn + b.manual + b.leave)
  }
  /** "employee|date" pairs already charged by (1) or (2), so a leave day never doubles them. */
  const charged = new Set<string>()

  // ---- 1. Approved schedule_requests -------------------------------------------
  const reqParams: unknown[] = [dateFrom, dateTo]
  let reqTeamClause = ''
  if (teamId) {
    reqParams.push(teamId)
    reqTeamClause = `AND src.team_id = $${reqParams.length}`
  }

  const requests = await db.query(
    `SELECT src.the_date::text AS date, src.employee_id, src.request_type,
            src.start_time::text AS start_time,
            src.end_time::text   AS end_time,
            ${SHIFT_COLS}
     FROM (
       SELECT id, employee_id, team_id, request_type, start_time, end_time,
              request_date AS the_date
       FROM schedule_requests
       WHERE status = 'approved'
         AND request_type = ANY($${reqParams.length + 1}::text[])
         AND request_date BETWEEN $1 AND $2
     ) src
     ${SHIFT_JOIN}
     WHERE TRUE ${reqTeamClause}`,
    [...reqParams, HOUR_CONSUMING_TYPES]
  )

  for (const r of requests.rows) {
    add(r.date, hoursForRequest(r.request_type, r.start_time, r.end_time, shiftFrom(r)))
    charged.add(`${r.employee_id}|${r.date}`)
  }

  // ---- 2. pto_days with no originating request ---------------------------------
  const ptoParams: unknown[] = [dateFrom, dateTo]
  let ptoTeamClause = ''
  if (teamId) {
    ptoParams.push(teamId)
    ptoTeamClause = `AND src.team_id = $${ptoParams.length}`
  }

  const ptoDays = await db.query(
    `SELECT src.the_date::text AS date, src.employee_id, src.pto_type,
            src.start_time::text AS start_time,
            src.end_time::text   AS end_time,
            ${SHIFT_COLS}
     FROM (
       SELECT p.id, p.employee_id, p.team_id, p.pto_type, p.start_time, p.end_time,
              p.pto_date AS the_date
       FROM pto_days p
       WHERE p.pto_date BETWEEN $1 AND $2
         AND NOT EXISTS (
           SELECT 1 FROM schedule_requests sr WHERE sr.created_pto_id = p.id
         )
     ) src
     ${SHIFT_JOIN}
     WHERE TRUE ${ptoTeamClause}`,
    ptoParams
  )

  for (const r of ptoDays.rows) {
    add(
      r.date,
      hoursForPtoDay(r.pto_type, r.start_time, r.end_time, shiftFrom(r)),
      r.pto_type === 'call_in' ? 'callIn' : 'manual'
    )
    charged.add(`${r.employee_id}|${r.date}`)
  }

  // ---- 3. Leave of absence, when the team counts it -----------------------------
  // Read here, not passed in, so every caller (the rule, the strip, the calendar)
  // gets the same answer from the same setting.
  if (teamId) {
    const settings = await db.query(
      `SELECT setting_key, setting_value FROM team_settings
       WHERE team_id = $1 AND setting_key IN ('count_leave_in_pto_limit', 'open_weekend_days')`,
      [teamId]
    )
    const setting = (k: string) => settings.rows.find((s: any) => s.setting_key === k)?.setting_value
    if (countsLeaveInLimit(setting('count_leave_in_pto_limit'))) {
      const open = openWeekendDays(setting('open_weekend_days'))
      const leaveDays = await db.query(
        `SELECT src.the_date::text AS date, src.employee_id, ${SHIFT_COLS}
         FROM (
           SELECT l.employee_id, d::date AS the_date
           FROM employee_leaves l
           JOIN employees le ON le.id = l.employee_id AND le.is_active
           CROSS JOIN LATERAL generate_series(
             GREATEST(l.start_date, $1::date), LEAST(COALESCE(l.end_date, $2::date), $2::date), interval '1 day'
           ) AS d
           WHERE l.team_id = $3 AND l.start_date <= $2::date AND (l.end_date IS NULL OR l.end_date >= $1::date)
         ) src
         ${SHIFT_JOIN}`,
        [dateFrom, dateTo, teamId]
      )
      for (const r of leaveDays.rows) {
        if (!isWorkingDay(r.date, open) || charged.has(`${r.employee_id}|${r.date}`)) continue
        add(r.date, hoursForPtoDay('full_day', null, null, shiftFrom(r)), 'leave')
      }
    }
  }

  return used
}

/** Convenience wrapper for the single-date case used by the approval rule. */
export async function getUsedHoursForDate(
  db: Queryable,
  teamId: string | null,
  date: string
): Promise<number> {
  const map = await getUsedHoursByDate(db, teamId, date, date)
  return map[date] ?? 0
}

export interface PricedAbsence {
  date: string
  /** Normalized bucket: full_day | partial | leave_early | arrive_late | call_in */
  kind: string
  hours: number
  source: 'request' | 'pto_day'
  startTime: string | null
  endTime: string | null
  notes: string | null
}

/** A priced absence with who it is and what was recorded about it (getPricedAbsences). */
export interface PricedAbsenceRow extends PricedAbsence {
  employeeId: string
  teamId: string
  /** Protected sick time (migration 037). */
  isProtectedSick: boolean
  /** pto_days.is_unplanned for time off entered by hand; null for a request or when not recorded. */
  isUnplanned: boolean | null
  /** The day a request was made, on the site's clock (YYYY-MM-DD); null for time off entered by hand. */
  askedOn: string | null
}

/**
 * Absences over a range — one employee's, or every one on a set of teams — each priced
 * in paid hours by the same helpers the approval rule uses. Approved requests plus any
 * pto_days with no originating request (manual entries and call-ins), deduped via
 * created_pto_id: the same accounting as the daily budget above. The Employee Overview
 * and Site Metrics (server/utils/siteMetrics.ts) both read this.
 */
export async function getPricedAbsences(
  db: Queryable,
  scope: { employeeId: string } | { teamIds: string[] },
  dateFrom: string,
  dateTo: string
): Promise<PricedAbsenceRow[]> {
  const out: PricedAbsenceRow[] = []
  const [who, whoParam] = 'employeeId' in scope
    ? ['employee_id = $3', scope.employeeId]
    : ['team_id = ANY($3::uuid[])', scope.teamIds]

  const requests = await db.query(
    `SELECT src.the_date::text AS date, src.employee_id, src.team_id, src.request_type,
            src.start_time::text AS start_time,
            src.end_time::text   AS end_time,
            src.notes, src.is_protected_sick, src.asked_on::text AS asked_on,
            ${SHIFT_COLS}
     FROM (
       SELECT r.id, r.employee_id, r.team_id, r.request_type, r.start_time, r.end_time, r.notes,
              r.is_protected_sick, r.request_date AS the_date,
              (r.created_at AT TIME ZONE t.timezone)::date AS asked_on
       FROM schedule_requests r
       JOIN teams t ON t.id = r.team_id
       WHERE r.${who} AND r.status = 'approved'
         AND r.request_type = ANY($4::text[])
         AND r.request_date BETWEEN $1 AND $2
     ) src
     ${SHIFT_JOIN}`,
    [dateFrom, dateTo, whoParam, HOUR_CONSUMING_TYPES]
  )
  for (const r of requests.rows) {
    out.push({
      date: r.date,
      kind: PTO_TYPE_FOR_REQUEST[r.request_type] ?? r.request_type,
      hours: hoursForRequest(r.request_type, r.start_time, r.end_time, shiftFrom(r)),
      source: 'request',
      startTime: r.start_time,
      endTime: r.end_time,
      notes: r.notes,
      employeeId: r.employee_id,
      teamId: r.team_id,
      isProtectedSick: !!r.is_protected_sick,
      isUnplanned: null,
      askedOn: r.asked_on,
    })
  }

  const ptoDays = await db.query(
    `SELECT src.the_date::text AS date, src.employee_id, src.team_id, src.pto_type,
            src.start_time::text AS start_time,
            src.end_time::text   AS end_time,
            src.notes, src.is_protected_sick, src.is_unplanned,
            ${SHIFT_COLS}
     FROM (
       SELECT p.id, p.employee_id, p.team_id, p.pto_type, p.start_time, p.end_time, p.notes,
              p.is_protected_sick, p.is_unplanned, p.pto_date AS the_date
       FROM pto_days p
       WHERE p.${who} AND p.pto_date BETWEEN $1 AND $2
         AND NOT EXISTS (
           SELECT 1 FROM schedule_requests sr WHERE sr.created_pto_id = p.id
         )
     ) src
     ${SHIFT_JOIN}`,
    [dateFrom, dateTo, whoParam]
  )
  for (const r of ptoDays.rows) {
    out.push({
      date: r.date,
      kind: r.pto_type || 'full_day',
      hours: hoursForPtoDay(r.pto_type, r.start_time, r.end_time, shiftFrom(r)),
      source: 'pto_day',
      startTime: r.start_time,
      endTime: r.end_time,
      notes: r.notes,
      employeeId: r.employee_id,
      teamId: r.team_id,
      isProtectedSick: !!r.is_protected_sick,
      isUnplanned: r.is_unplanned,
      askedOn: null,
    })
  }

  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

/**
 * Planned or unplanned — Michael's definition (Oct 25 2026): PLANNED was asked for and
 * approved ahead of the day; UNPLANNED is anything that wasn't. Employees and
 * contractors alike.
 *  - A call-in is always unplanned, protected sick time or not.
 *  - A request is planned only if it was made BEFORE the day it's for (the site's
 *    clock). One made on the day itself, or after it, is unplanned.
 *  - Time off entered by hand is what the supervisor answered to "Was this arranged
 *    ahead?" (pto_days.is_unplanned, migration 037). Entries from before that question
 *    existed record nothing, and count as planned.
 * Site Metrics and the Employee Overview both ask this; the ⓘ text that explains it is
 * utils/siteMetricsHelp.ts — change both together.
 */
export const isUnplannedAbsence = (
  a: Pick<PricedAbsenceRow, 'date' | 'kind' | 'source' | 'isUnplanned' | 'askedOn'>
): boolean =>
  a.kind === 'call_in' ||
  (a.source === 'pto_day' ? a.isUnplanned === true : a.askedOn !== null && a.askedOn >= a.date)

/** The effective shift for one employee on one date (swap-aware). */
export async function getEffectiveShift(
  db: Queryable,
  employeeId: string,
  date: string
): Promise<ShiftInfo | null> {
  const r = await db.query(
    `SELECT ${SHIFT_COLS}
     FROM (SELECT $1::uuid AS employee_id, $2::date AS the_date) src
     ${SHIFT_JOIN}`,
    [employeeId, date]
  )
  const row = r.rows[0]
  if (!row || !row.shift_start) return null
  return shiftFrom(row)
}
