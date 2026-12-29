import { daySlots, gapsOf, type Slot } from '../../utils/staffingGaps'
import { describePto, formatTimeOfDay, ptoTimeLabel } from '../../utils/ptoDisplay'
import { isWorkingDay, openWeekendDays, type WeekendKey } from '../../utils/requestRuleSettings'
import { leaveDay } from '../../utils/leaveDisplay'
import { closedDaysForTeam } from './closedDays'
import { leaveDayRows } from './leave'
import type { OutlookDay, OutlookGap, StaffingOutlook } from '../../utils/staffingOutlookTypes'

/**
 * Staffing Outlook (docs/STAFFING-OUTLOOK.md): the days ahead when the people in can't meet
 * the Staffing Targets, who is off, and which jobs have no trained people to spare.
 *
 * Michael's rule (Dec 26 2026): short means the targets can't be met, whatever the reason:
 * time off, a leave, several people changing shift on one day, or a gap between two shifts
 * that is there every day. The counting is utils/staffingGaps.ts; this gathers its rows and
 * words the answer. Until then the page built every day's schedule twice and showed what
 * time off added to "a normal day", which left out the everyday gaps and the shift changes.
 */

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>
}

/** Weeks on the page at once, and how many more the arrow reaches. */
export const OUTLOOK_WEEKS = 5
const MAX_WEEKS_AHEAD = 50

// ---- dates as YYYY-MM-DD (UTC arithmetic) ------------------------------------------------
const ymdOf = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (ymd: string, n: number) => ymdOf(new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000))
const isoDay = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay() || 7
const mondayOf = (ymd: string) => addDays(ymd, 1 - isoDay(ymd))

/** This week's Monday; the next one once this week has no working day left. */
export function firstOutlookMonday(today: string, open: readonly WeekendKey[]): string {
  const monday = mondayOf(today)
  for (let d = today; d < addDays(monday, 7); d = addDays(d, 1)) if (isWorkingDay(d, open)) return monday
  return addDays(monday, 7)
}

// ---- words -------------------------------------------------------------------------------
/** "10 AM", "4:30 PM": the time a 15-minute slot starts. */
const clock = (slot: number) => formatTimeOfDay(slot * 15).replace(':00', '')
const people = (n: number) => `${n} trained ${n === 1 ? 'person' : 'people'}`
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Everything for one team, five weeks from `from` (any day of the first week; earlier than now means now). */
export async function getStaffingOutlook(db: Queryable, opts: { teamId: string; today: string; from?: string }): Promise<StaffingOutlook> {
  const { teamId, today } = opts
  const team = (await db.query(
    `SELECT t.id, t.name, s.setting_value AS open_weekend
     FROM teams t LEFT JOIN team_settings s ON s.team_id = t.id AND s.setting_key = 'open_weekend_days'
     WHERE t.id = $1`,
    [teamId]
  )).rows[0]
  if (!team) throw createError({ statusCode: 404, message: 'Team not found' })
  const open = openWeekendDays(team.open_weekend)
  const first = firstOutlookMonday(today, open)
  const last = addDays(first, MAX_WEEKS_AHEAD * 7)
  const asked = opts.from ? mondayOf(opts.from) : first
  const from = asked < first ? first : asked > last ? last : asked
  const to = addDays(from, OUTLOOK_WEEKS * 7 - 1)
  const step = (n: number) => { const d = addDays(from, n * OUTLOOK_WEEKS * 7); return d < first ? first : d > last ? last : d }

  const [empR, fnR, shiftR, trainR, targetR, prefR, ptoR, swapR, leaveRows, closed] = await Promise.all([
    // start_date / last day as text (a DATE comes back as a Date that shifts a day).
    db.query(
      `SELECT e.*, e.start_date::text AS start_date, sep.last_day::text AS left_on
       FROM employees e
       LEFT JOIN LATERAL (
         SELECT x.last_day FROM employee_separations x
         WHERE x.employee_id = e.id AND x.reactivated_on IS NULL
         ORDER BY x.last_day DESC, x.created_at DESC LIMIT 1
       ) sep ON NOT e.is_active
       WHERE e.team_id = $1
       ORDER BY e.last_name, e.first_name, e.id`,
      [teamId]
    ),
    db.query('SELECT * FROM job_functions WHERE team_id = $1 AND is_active = true ORDER BY sort_order, name', [teamId]),
    db.query('SELECT * FROM shifts WHERE team_id = $1 AND is_active = true ORDER BY start_time, name', [teamId]),
    db.query(
      `SELECT et.employee_id, et.job_function_id
       FROM employee_training et
       JOIN employees e ON e.id = et.employee_id AND e.team_id = $1
       JOIN job_functions jf ON jf.id = et.job_function_id AND jf.team_id = $1
       WHERE et.team_id = $1`,
      [teamId]
    ),
    db.query('SELECT * FROM staffing_targets WHERE is_active = true AND team_id = $1', [teamId]),
    // Required assignments with their time blocks, as GET /api/preferred-assignments.
    db.query(
      `SELECT pa.*, COALESCE((
         SELECT json_agg(json_build_object('id', b.id, 'start_time', b.start_time, 'end_time', b.end_time,
                                           'job_function_id', b.job_function_id) ORDER BY b.start_time)
         FROM preferred_assignment_blocks b WHERE b.preferred_assignment_id = pa.id
       ), '[]'::json) AS blocks
       FROM preferred_assignments pa WHERE pa.team_id = $1`,
      [teamId]
    ),
    db.query('SELECT p.*, p.pto_date::text AS day FROM pto_days p WHERE p.team_id = $1 AND p.pto_date BETWEEN $2 AND $3', [teamId, from, to]),
    db.query('SELECT employee_id, swap_date::text AS day, swapped_shift_id FROM shift_swaps WHERE team_id = $1 AND swap_date BETWEEN $2 AND $3', [teamId, from, to]),
    leaveDayRows(db, teamId, from, to),
    closedDaysForTeam(db, teamId, from, to),
  ])
  const employees = empR.rows
  const shifts = shiftR.rows
  const shiftName = new Map<string, string>(shifts.map((s: any) => [s.id, s.name]))
  const holiday = new Map(closed.map((c) => [c.day, c.name]))
  const training: Record<string, string[]> = {}
  for (const r of trainR.rows) (training[r.employee_id] ??= []).push(r.job_function_id)
  const preferredAssignments: Record<string, Record<string, any>> = {}
  for (const pa of prefR.rows) (preferredAssignments[pa.employee_id] ??= {})[pa.job_function_id] = pa
  const byDay = (rows: any[], day: (r: any) => string) => {
    const m = new Map<string, any[]>()
    for (const r of rows) m.set(day(r), [...(m.get(day(r)) ?? []), r])
    return m
  }
  const ptoByDay = byDay([...ptoR.rows, ...leaveRows.map((r: any) => ({ ...r, day: r.pto_date }))], (r) => r.day)
  const swapsByDay = byDay(swapR.rows, (r) => r.day)

  const problems: string[] = []
  if (!targetR.rows.some((t: any) => t.headcount > 0)) problems.push('No Staffing Targets are set, so there is nothing to measure the days against.')
  if (!shifts.length) problems.push('There are no active shifts.')
  if (!employees.some((e: any) => e.is_active)) problems.push('There are no active employees.')

  // On the books on a day: started, and not past a recorded last day.
  const onBooks = (e: any, d: string) => (!e.start_date || e.start_date <= d) && (e.is_active || (!!e.left_on && d <= e.left_on))
  const slotsOf = (staff: any[], ptoByEmployee: Record<string, any[]> = {}, swappedShiftByEmployee: Record<string, string> = {}): Slot[] =>
    daySlots({
      employees: staff.map((e) => ({ ...e, is_active: true })),
      jobFunctions: fnR.rows, shifts, training, staffingTargets: targetR.rows, preferredAssignments, ptoByEmployee, swappedShiftByEmployee,
    })
  /** Everyone in, on their own shift: the same until somebody starts or leaves. */
  const everyoneIn = new Map<string, Slot[]>()
  const normally = (staff: any[]): Slot[] => {
    const key = staff.map((e) => e.id).join()
    if (!everyoneIn.has(key)) everyoneIn.set(key, slotsOf(staff))
    return everyoneIn.get(key)!
  }

  const workDays: string[] = []
  for (let d = from < today ? today : from; d <= to; d = addDays(d, 1)) if (isWorkingDay(d, open)) workDays.push(d)

  const days: OutlookDay[] = (problems.length ? [] : workDays).map((date) => {
    const day: OutlookDay = { date, closed: holiday.get(date) ?? null, offCount: 0, short: 0, at: null, worse: false, gaps: [], off: { allDay: [], partDay: [], leave: [] }, moved: [] }
    if (day.closed) return day
    const staff = employees.filter((e: any) => onBooks(e, date))
    const here = new Set(staff.map((e: any) => e.id))
    const pto: Record<string, any[]> = {}
    for (const r of ptoByDay.get(date) ?? []) if (here.has(r.employee_id)) (pto[r.employee_id] ??= []).push(r)
    const swaps: Record<string, string> = {}
    // A change to a shift that's no longer active leaves them on their own.
    for (const s of swapsByDay.get(date) ?? []) if (shiftName.has(s.swapped_shift_id)) swaps[s.employee_id] = s.swapped_shift_id

    for (const e of staff) {
      const name = `${e.last_name}, ${e.first_name}`
      const rows = pto[e.id] ?? []
      const leave = rows.find((r) => r.pto_type === 'leave')
      const allDay = !leave && rows.some((r) => describePto(r)?.allDay)
      if (leave) day.off.leave.push({ name, what: leave.leave_end ? `On leave until ${leaveDay(leave.leave_end)}` : 'On leave, no return date' })
      // Never which kind of time off (protected sick time stays private).
      else if (allDay) day.off.allDay.push({ name, what: rows.some((r) => r.pto_type === 'call_in') ? 'Call-in' : 'All day' })
      else if (rows.length) day.off.partDay.push({ name, what: upper(rows.map((r) => ptoTimeLabel(r)).filter(Boolean).join(', ')) || 'Part of the day' })
      if (swaps[e.id] && swaps[e.id] !== e.shift_id && !leave && !allDay) {
        const usual = shiftName.get(e.shift_id)
        day.moved.push({ name, what: `${shiftName.get(swaps[e.id]!)}${usual ? `, usually ${usual}` : ''}` })
      }
    }
    day.offCount = day.off.leave.length + day.off.allDay.length + day.off.partDay.length

    const slots = slotsOf(staff, pto, swaps)
    const usual = normally(staff)
    day.worse = slots.some((s, i) => s.short > usual[i]!.short)
    day.gaps = gapsOf(slots).map((g): OutlookGap => ({
      from: clock(g.from), to: clock(g.to), short: g.short, at: clock(g.at), need: g.need, in: g.in, everyone: usual[g.at]!.in,
      trained: g.trained.map((t) => t.jobs.length
        ? `${t.jobs.join(' and ')} needs ${t.need}, ${people(t.trained)} in`
        : 'Enough people are in, but too few of them are trained on more than one job.'),
    }))
    for (const g of day.gaps) if (g.short > day.short) { day.short = g.short; day.at = g.at }
    return day
  })

  // ---- with everyone in: what is short every day, and the jobs with nobody to spare ----------
  const firstWorked = days.find((d) => !d.closed)
  const usual = firstWorked ? normally(employees.filter((e: any) => onBooks(e, firstWorked.date))) : []
  /** Which shift leaves inside the gap, or ends it by starting. */
  const change = (g: { from: number; to: number }) => {
    const slot = (t: string) => { const [h = 0, m = 0] = String(t).split(':').map(Number); return h * 4 + m / 15 }
    const said = [
      ...shifts.filter((s: any) => slot(s.end_time) >= g.from && slot(s.end_time) < g.to).map((s: any) => `The ${s.name} shift leaves at ${clock(slot(s.end_time))}.`),
      ...shifts.filter((s: any) => slot(s.start_time) > g.from && slot(s.start_time) <= g.to).map((s: any) => `The ${s.name} shift starts at ${clock(slot(s.start_time))}.`),
    ]
    return said.join(' ')
  }

  return {
    team: { id: team.id, name: team.name },
    today, from, to,
    earlier: from > first ? step(-1) : null,
    later: from < last ? step(1) : null,
    weekdays: [1, 2, 3, 4, 5, ...(open.includes('sat') ? [6] : []), ...(open.includes('sun') ? [7] : [])],
    days,
    always: gapsOf(usual).map((g) => ({ from: clock(g.from), to: clock(g.to), short: g.short, at: clock(g.at), need: g.need, in: g.in, why: change(g) })),
    noSpare: noSpare(usual),
    problems,
  }
}

/** Jobs where one trained person off leaves a place empty, at their tightest hour. */
function noSpare(slots: Slot[]): StaffingOutlook['noSpare'] {
  const worst = new Map<string, { name: string; spare: number; from: number; to: number; need: number; trained: number }>()
  slots.forEach((slot, s) => {
    for (const j of slot.jobs) {
      const spare = j.trained - j.need
      const w = worst.get(j.id)
      if (!w || spare < w.spare) worst.set(j.id, { name: j.name, spare, from: s, to: s + 1, need: j.need, trained: j.trained })
      else if (spare === w.spare && w.to === s && j.need === w.need) w.to = s + 1
    }
  })
  return [...worst.values()]
    .filter((w) => w.spare <= 0)
    .sort((a, b) => a.spare - b.spare || a.name.localeCompare(b.name))
    .map((w) => ({ name: w.name, text: `${w.need} needed, ${w.spare < 0 ? 'only ' : ''}${w.trained} trained, ${clock(w.from)} to ${clock(w.to)}` }))
}
