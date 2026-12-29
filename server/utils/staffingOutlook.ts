import { prepare } from '../../utils/scheduleEngineV2/prepare'
import { runEngine } from '../../utils/scheduleEngineV2/engine'
import { SLOTS_PER_DAY, type EngineFunction, type EngineGap, type GapCause } from '../../utils/scheduleEngineV2/types'
import { slotToMinutes, toMinutes } from '../../utils/scheduleEngineV2/slots'
import { describePto, formatTimeOfDay, ptoTimeLabel } from '../../utils/ptoDisplay'
import { isWorkingDay, openWeekendDays, type WeekendKey } from '../../utils/requestRuleSettings'
import { leaveDay } from '../../utils/leaveDisplay'
import { trainingDepth, belowTrainingTarget } from '../../utils/trainingMatrix'
import { shiftHours } from '../../utils/shiftHours'
import { leaveDayRows } from './leave'
import type {
  DayStatus, OutlookDay, OutlookHour, OutlookJob, OutlookPeriodKey, ShortCause, StaffingOutlook, TrainingNeed,
} from '../../utils/staffingOutlookTypes'

/**
 * Staffing Outlook (docs/STAFFING-OUTLOOK.md): how well staffed each upcoming working day
 * looks, and where training is thin. For every day it runs the Automated Builder's OWN
 * engine (utils/scheduleEngineV2: prepare() + runEngine(), exactly as
 * composables/useScheduleBuilderV2.ts calls them) as a dry run — nothing is saved — on that
 * day's approved time off, leaves of absence, shift swaps and required assignments, against
 * the Staffing Targets. So the outlook can't disagree with what Create Schedule would build
 * from today's data.
 *
 * Each day is run twice: as it is, and as a NORMAL day with everyone in (no time off or
 * leave; same people, same swaps). The day's colour is what time off and leaves add on top
 * of the normal day; a gap the targets leave even with everyone in is reported once
 * (`usualGap`). Michael's pick, Oct 25 2026 — on the dev data every day was 8 people short
 * at 4:30 PM with nobody off, and colouring by that painted every day red.
 *
 * In PEOPLE, at the worst 15 minutes (the lessons of the removed dated coverage preview,
 * docs/SCHEDULE-BUILDER.md): an hours total hid "3 people short at 11 AM". Break and lunch
 * holes don't count, as in the builder (the engine's mustCover mask).
 *
 * People count from their start date (employees.start_date) to their last day (an open
 * leaving record): someone who has given notice is on the floor until then, and a new hire
 * isn't before they start. The builder itself only looks at Active.
 */

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>
}

/** 1–2 more people short than a normal day is "tight"; 3 or more is "short". */
export const TIGHT_UP_TO = 2

// ---- dates as YYYY-MM-DD (UTC arithmetic, like server/utils/siteMetrics.ts) --------------------
const MS_PER_DAY = 86_400_000
const toDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`)
const ymdOf = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (ymd: string, n: number) => ymdOf(new Date(toDate(ymd).getTime() + n * MS_PER_DAY))
const datesFrom = (from: string, to: string): string[] => {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}
const mondayOf = (ymd: string) => {
  const dow = toDate(ymd).getUTCDay() // 0 Sunday
  return addDays(ymd, dow === 0 ? -6 : 1 - dow)
}
const shortDay = (ymd: string) => leaveDay(ymd)
const clock = (slot: number) => formatTimeOfDay(slotToMinutes(slot))
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const OUTLOOK_PERIOD_LABELS: Record<OutlookPeriodKey, string> = {
  'this-week': 'This week',
  'next-month': 'Next month',
  'this-quarter': 'This quarter',
}

/**
 * The dates a period covers, never before the site's `today`.
 *  - This week: today to Sunday. When no working day is left in it (a weekend), the coming
 *    week instead — on a Saturday "this week" means the one about to start.
 *  - Next month: the whole next calendar month.
 *  - This quarter: today to the end of the calendar quarter.
 */
export function outlookPeriod(key: OutlookPeriodKey, today: string, openWeekend: WeekendKey[]) {
  const [y, m] = today.split('-').map(Number) as [number, number]
  let from = today
  let to: string
  if (key === 'this-week') {
    to = addDays(mondayOf(today), 6)
    if (!datesFrom(from, to).some((d) => isWorkingDay(d, openWeekend))) {
      from = addDays(to, 1)
      to = addDays(from, 6)
    }
  } else if (key === 'next-month') {
    from = ymdOf(new Date(Date.UTC(y, m, 1)))
    to = ymdOf(new Date(Date.UTC(y, m + 1, 0)))
  } else {
    const quarterEndMonth = Math.ceil(m / 3) * 3
    to = ymdOf(new Date(Date.UTC(y, quarterEndMonth, 0)))
  }
  const working = datesFrom(from, to).filter((d) => isWorkingDay(d, openWeekend))
  const span = working.length ? `${shortDay(working[0]!)} – ${shortDay(working[working.length - 1]!)}` : ''
  const label = key === 'next-month'
    ? toDate(from).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : `${OUTLOOK_PERIOD_LABELS[key]}${span ? ` · ${span}` : ''}`
  return { key, label, from, to }
}

// ---- why a job goes short, in plain words ------------------------------------------------
const TRAINING_CAUSES: GapCause[] = ['no-one-trained', 'no-one-trained-on-shift', 'all-trained-busy']
const causeOf = (c: GapCause): ShortCause =>
  TRAINING_CAUSES.includes(c) ? 'training' : c === 'floor-short' ? 'people' : c === 'capped' ? 'setting' : 'brief'
/** The cause a job is labelled with when its gaps have several: training first — it's the one to act on. */
const CAUSE_ORDER: ShortCause[] = ['training', 'people', 'setting', 'brief']

/**
 * The engine reports "no-one-trained" when nobody trained is IN that day — which is also what
 * happens when everyone trained is off. `trainedTotal` (trained people on the books) tells
 * the two apart.
 */
const whyText = (cause: GapCause, fn: EngineFunction, trainedTotal: number, trainedOff: number): string => {
  const off = trainedOff ? ` ${trainedOff} of its ${plural(trainedTotal, 'trained person', 'trained people')} ${trainedOff === 1 ? 'is' : 'are'} off.` : ''
  switch (cause) {
    case 'no-one-trained':
      return trainedTotal
        ? `Everyone trained on ${fn.name} is off (${trainedOff || trainedTotal} of ${trainedTotal}).`
        : `Nobody on the team is trained on ${fn.name}.`
    case 'no-one-trained-on-shift': return `Nobody trained on ${fn.name} is working then.${off}`
    case 'all-trained-busy': return `Its trained people who are in are needed on other jobs at the same time.${off}`
    case 'floor-short': return 'More people are needed than are on the floor then.'
    case 'capped': return `${fn.name} is at its most-at-once limit (${fn.maxHeadcount}).`
    default: return "Short for under half an hour — shorter than the builder's blocks."
  }
}
/** The same, short, for one day in the Training gaps list ("4 of 9 trained off; the rest are busy on other jobs"). */
const dayWhyText = (cause: GapCause, trainedTotal: number, trainedOff: number): string => {
  const off = trainedOff ? `${trainedOff} of ${trainedTotal} trained off` : ''
  switch (cause) {
    case 'no-one-trained': return trainedTotal ? `all ${trainedTotal} trained people are off` : 'nobody is trained'
    case 'no-one-trained-on-shift': return `nobody trained is working then${off ? ` (${off})` : ''}`
    case 'all-trained-busy': return off ? `${off}; the rest are busy on other jobs` : 'its trained people are all busy on other jobs'
    default: return ''
  }
}
/** What would help, for a job short for training. `anyTrained`: someone active is trained on it at all. */
const helpText = (causes: Set<GapCause>, shiftsShort: Set<string>, anyTrained: boolean): string => {
  const shifts = [...shiftsShort].join(' or ')
  if (!anyTrained) return 'Nobody is trained on it — train at least one person.'
  if (causes.has('no-one-trained')) return `Train more people on it, so it isn't left uncovered when they're off${shifts ? ` — ideally people who work ${shifts}` : ''}.`
  if (causes.has('no-one-trained-on-shift')) return `Train someone who works ${shifts || 'the shift where it goes short'}.`
  return 'Training 1 or 2 more people on it would help.'
}

/** One builder dry run for a day, and what it leaves short every 15 minutes. */
interface DayRun {
  functions: EngineFunction[]
  employees: number
  gaps: EngineGap[]
  /** 1 where a shortfall counts (not a break or lunch). */
  counts: Uint8Array
  needAt: Int16Array
  floorAt: Int16Array
  shortAt: Int16Array
  /** Per job: short each 15 minutes where it counts. */
  fnShort: Map<string, Int16Array>
}

/** Everything for one team's period. */
export async function getStaffingOutlook(
  db: Queryable,
  opts: { teamId: string; period: OutlookPeriodKey; today: string }
): Promise<StaffingOutlook> {
  const { teamId, today } = opts
  const team = (await db.query(
    `SELECT t.id, t.name, s.setting_value AS open_weekend
     FROM teams t LEFT JOIN team_settings s ON s.team_id = t.id AND s.setting_key = 'open_weekend_days'
     WHERE t.id = $1`,
    [teamId]
  )).rows[0]
  if (!team) throw createError({ statusCode: 404, message: 'Team not found' })
  const openWeekend = openWeekendDays(team.open_weekend)
  const period = outlookPeriod(opts.period, today, openWeekend)
  const { from, to } = period

  const [empR, fnR, shiftR, trainR, targetR, prefR, ptoR, swapR, leaveRows] = await Promise.all([
    // start_date / last day as text (a DATE comes back as a Date that shifts a day).
    db.query(
      `SELECT e.*, e.start_date::text AS start_date, sep.last_day::text AS left_on
       FROM employees e
       LEFT JOIN LATERAL (
         SELECT x.last_day FROM employee_separations x
         WHERE x.employee_id = e.id AND x.reactivated_on IS NULL
         ORDER BY x.last_day DESC, x.created_at DESC LIMIT 1
       ) sep ON NOT e.is_active
       WHERE e.team_id = $1`,
      [teamId]
    ),
    db.query('SELECT * FROM job_functions WHERE team_id = $1 AND is_active = true ORDER BY sort_order, name', [teamId]),
    db.query('SELECT * FROM shifts WHERE team_id = $1 AND is_active = true ORDER BY start_time', [teamId]),
    db.query(
      `SELECT et.employee_id, et.job_function_id
       FROM employee_training et
       JOIN employees e ON e.id = et.employee_id AND e.team_id = $1
       JOIN job_functions jf ON jf.id = et.job_function_id AND jf.team_id = $1
       WHERE et.team_id = $1`,
      [teamId]
    ),
    db.query(
      `SELECT st.*, jf.name AS job_function_name FROM staffing_targets st
       JOIN job_functions jf ON jf.id = st.job_function_id
       WHERE st.is_active = true AND st.team_id = $1 ORDER BY jf.name, st.hour_start`,
      [teamId]
    ),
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
    db.query(`SELECT p.*, p.pto_date::text AS day FROM pto_days p WHERE p.team_id = $1 AND p.pto_date BETWEEN $2 AND $3`, [teamId, from, to]),
    db.query(`SELECT employee_id, swap_date::text AS day, swapped_shift_id FROM shift_swaps WHERE team_id = $1 AND swap_date BETWEEN $2 AND $3`, [teamId, from, to]),
    leaveDayRows(db, teamId, from, to),
  ])
  const employees = empR.rows
  const jobFunctions = fnR.rows
  const shifts = shiftR.rows
  const staffingTargets = targetR.rows

  const training: Record<string, string[]> = {}
  for (const r of trainR.rows) (training[r.employee_id] ??= []).push(r.job_function_id)
  const preferredAssignments: Record<string, Record<string, any>> = {}
  for (const pa of prefR.rows) (preferredAssignments[pa.employee_id] ??= {})[pa.job_function_id] = pa
  const byDay = (rows: any[], key: (r: any) => string): Map<string, any[]> => {
    const m = new Map<string, any[]>()
    for (const r of rows) {
      const k = key(r)
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(r)
    }
    return m
  }
  const ptoByDay = byDay(ptoR.rows, (r) => r.day)
  const leaveByDay = byDay(leaveRows, (r) => r.pto_date)
  const swapsByDay = byDay(swapR.rows, (r) => r.day)

  // On the books on a day: started, and not past a recorded last day.
  const onBooks = (e: any, d: string) =>
    (!e.start_date || e.start_date <= d) && (e.is_active || (!!e.left_on && d <= e.left_on))

  const problems: string[] = []
  if (!staffingTargets.length) problems.push('No staffing targets are set (Rules & Targets), so there is nothing to measure the days against.')
  if (!shifts.length) problems.push('There are no active shifts.')
  if (!employees.some((e: any) => e.is_active)) problems.push('There are no active employees.')

  const days = problems.length ? [] : datesFrom(from, to).filter((d) => isWorkingDay(d, openWeekend))
  const fnColor = new Map(jobFunctions.map((f: any) => [f.id, f.color_code]))
  // The hours shown: every hour an active shift covers — the shared rule (utils/shiftHours.ts)
  // the Staffing Targets grid and the Training Matrix use.
  const teamHours = [...new Set(shifts.flatMap((s: any) => shiftHours(s)))].sort((a, b) => a - b)
  const shiftSpans = shifts.map((s: any) => ({ name: s.name, start: toMinutes(s.start_time) ?? 0, end: toMinutes(s.end_time) ?? 0 }))
  const shiftsAt = (min: number) =>
    shiftSpans.filter((s) => min >= s.start && min < (s.end <= s.start ? s.end + 1440 : s.end)).map((s) => s.name)
  const trainedOn = (fnId: string) => Object.entries(training).filter(([, fns]) => fns.includes(fnId)).map(([id]) => id)

  /** The builder's dry run for one day: the people on the books, with these absences. */
  const runDay = (people: any[], ptoByEmployee: Record<string, any[]>, swapped: Record<string, string | null>): DayRun => {
    const prepared = prepare({
      employees: people, jobFunctions, shifts, training, staffingTargets, preferredAssignments,
      ptoByEmployee, swappedShiftByEmployee: swapped,
    })
    // Who's on the floor each 15 minutes, read BEFORE the engine spends their free time.
    const floorAt = new Int16Array(SLOTS_PER_DAY)
    for (const emp of prepared.employees) for (let s = 0; s < SLOTS_PER_DAY; s++) if (emp.free[s] === 1) floorAt[s] = (floorAt[s] ?? 0) + 1
    const result = runEngine({
      employees: prepared.employees, functions: prepared.functions, preferred: prepared.preferred, requiredPins: prepared.requiredPins,
      untangle: false, // only who does what, which this page doesn't show
    })
    const counts = new Uint8Array(SLOTS_PER_DAY)
    const needAt = new Int16Array(SLOTS_PER_DAY)
    const shortAt = new Int16Array(SLOTS_PER_DAY)
    const fnShort = new Map<string, Int16Array>()
    for (const fn of prepared.functions) {
      const mine = new Int16Array(SLOTS_PER_DAY)
      for (let s = 0; s < SLOTS_PER_DAY; s++) {
        needAt[s] = (needAt[s] ?? 0) + (fn.demand[s] ?? 0)
        if (fn.mustCover[s] !== 1) continue
        counts[s] = 1
        mine[s] = Math.max(0, (fn.demand[s] ?? 0) - (fn.covered[s] ?? 0))
        shortAt[s] = (shortAt[s] ?? 0) + (mine[s] ?? 0)
      }
      fnShort.set(fn.id, mine)
    }
    return { functions: prepared.functions, employees: prepared.employees.length, gaps: result.gaps, counts, needAt, floorAt, shortAt, fnShort }
  }
  const worstOf = (arr: Int16Array, counts: Uint8Array): { n: number; slot: number } => {
    let n = 0
    let slot = -1
    for (let s = 0; s < SLOTS_PER_DAY; s++) if (counts[s] && (arr[s] ?? 0) > n) { n = arr[s]!; slot = s }
    return { n, slot }
  }
  const windowsOf = (gaps: EngineGap[]) => gaps.map((g) => `${clock(g.startSlot)}–${clock(g.endSlot)}`)

  const peopleOnLeave = new Set<string>()
  /** Per job, per day: what time off adds, and the cause (for the training notes and the grid). */
  const gridShort = new Map<string, Map<string, { extra: number; cause: ShortCause | null; causes: GapCause[]; why: string; dayWhy: string; startMins: number[] }>>()
  let usualGap: StaffingOutlook['usualGap'] = null
  /** The first day's normal-day run: the standing gaps, and the every-day training gaps. */
  let firstUsual: { run: DayRun; date: string; present: Set<string> } | null = null

  /** The normal-day run, kept: it only differs between days when the people or the swaps do. */
  const normalDays = new Map<string, DayRun>()
  const normalDay = (people: any[], swapped: Record<string, string | null>): DayRun => {
    const key = JSON.stringify([people.map((e: any) => e.id), swapped])
    if (!normalDays.has(key)) normalDays.set(key, runDay(people, {}, swapped))
    return normalDays.get(key)!
  }

  const outlookDay = (d: string): OutlookDay => {
    const people = employees.filter((e: any) => onBooks(e, d)).map((e: any) => ({ ...e, is_active: true }))
    const present = new Set(people.map((e: any) => e.id))
    const ptoByEmployee: Record<string, any[]> = {}
    for (const r of [...(ptoByDay.get(d) ?? []), ...(leaveByDay.get(d) ?? [])]) {
      if (present.has(r.employee_id)) (ptoByEmployee[r.employee_id] ??= []).push(r)
    }
    const swapped: Record<string, string | null> = {}
    for (const s of swapsByDay.get(d) ?? []) if (s.swapped_shift_id) swapped[s.employee_id] = s.swapped_shift_id

    const usual = normalDay(people, swapped)
    const run = Object.keys(ptoByEmployee).length ? runDay(people, ptoByEmployee, swapped) : usual
    if (!firstUsual) firstUsual = { run: usual, date: d, present }

    // What time off adds, every 15 minutes.
    const extraAt = new Int16Array(SLOTS_PER_DAY)
    for (let s = 0; s < SLOTS_PER_DAY; s++) extraAt[s] = Math.max(0, (run.shortAt[s] ?? 0) - (usual.shortAt[s] ?? 0))
    const extra = worstOf(extraAt, run.counts)
    const worst = worstOf(run.shortAt, run.counts)
    const status: DayStatus = extra.n === 0 ? 'usual' : extra.n <= TIGHT_UP_TO ? 'tight' : 'short'

    // Each hour at its worst 15 minutes, so a break cliff inside an hour isn't averaged away.
    const hours: OutlookHour[] = teamHours.map((hour) => {
      let pick = -1
      for (let s = hour * 4; s < hour * 4 + 4; s++) {
        if (!run.counts[s]) continue
        if (pick < 0 || run.shortAt[s]! > run.shortAt[pick]! || (run.shortAt[s] === run.shortAt[pick] && extraAt[s]! > extraAt[pick]!)) pick = s
      }
      return pick < 0
        ? { hour, needed: null, floor: null, short: null, usual: null }
        : { hour, needed: run.needAt[pick]!, floor: run.floorAt[pick]!, short: run.shortAt[pick]!, usual: usual.shortAt[pick]! }
    })

    // Who's off.
    const off: OutlookDay['off'] = { leave: [], allDay: [], partDay: [] }
    const offAllDay = new Set<string>()
    const byName = [...people].sort((a: any, b: any) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`))
    for (const e of byName) {
      const rows = ptoByEmployee[e.id] ?? []
      if (!rows.length) continue
      const name = `${e.last_name}, ${e.first_name}`
      const leave = rows.find((r) => r.pto_type === 'leave')
      if (leave) {
        peopleOnLeave.add(e.id)
        offAllDay.add(e.id)
        off.leave.push({ name, what: leave.leave_end ? `on leave until ${leaveDay(leave.leave_end)}` : 'on leave, no return date' })
        continue
      }
      const whole = rows.find((r) => describePto(r)?.allDay)
      if (whole) {
        offAllDay.add(e.id)
        // Never which kind of time off (protected sick time stays private): just "full day".
        off.allDay.push({ name, what: whole.pto_type === 'call_in' ? 'call-in' : 'full day' })
        continue
      }
      const parts = rows.map((r) => ptoTimeLabel(r)).filter(Boolean)
      off.partDay.push({ name, what: parts.join(', ') || 'part of the day' })
    }
    const offCount = off.leave.length + off.allDay.length + off.partDay.length

    // Job by job.
    const jobs: OutlookJob[] = []
    for (const fn of run.functions) {
      let needAtMost = 0
      for (let s = 0; s < SLOTS_PER_DAY; s++) needAtMost = Math.max(needAtMost, fn.demand[s] ?? 0)
      if (!needAtMost) continue
      const gaps = run.gaps.filter((g) => g.functionId === fn.id).sort((a, b) => a.startSlot - b.startSlot)
      const mine = run.fnShort.get(fn.id)!
      const theirs = usual.fnShort.get(fn.id)
      let short = 0, usualShort = 0, jobExtra = 0
      for (let s = 0; s < SLOTS_PER_DAY; s++) {
        short = Math.max(short, mine[s] ?? 0)
        usualShort = Math.max(usualShort, theirs?.[s] ?? 0)
        jobExtra = Math.max(jobExtra, (mine[s] ?? 0) - (theirs?.[s] ?? 0))
      }
      const cats = [...new Set(gaps.map((g) => causeOf(g.cause)))]
      const cause = CAUSE_ORDER.find((c) => cats.includes(c)) ?? null
      const lead = gaps.find((g) => causeOf(g.cause) === cause)
      const trainedHere = trainedOn(fn.id).filter((id) => present.has(id))
      const trainedOff = trainedHere.filter((id) => offAllDay.has(id)).length
      const why = lead ? whyText(lead.cause, fn, trainedHere.length, trainedOff) : ''
      jobs.push({
        id: fn.id, name: fn.name, color: fnColor.get(fn.id) ?? '#9ca3af',
        needAtMost, short, usual: usualShort, extra: jobExtra, windows: windowsOf(gaps), cause, why,
      })
      if (!gridShort.has(fn.id)) gridShort.set(fn.id, new Map())
      gridShort.get(fn.id)!.set(d, {
        extra: jobExtra, cause, causes: gaps.map((g) => g.cause), why,
        dayWhy: lead ? dayWhyText(lead.cause, trainedHere.length, trainedOff) : '',
        startMins: gaps.map((g) => slotToMinutes(g.startSlot)),
      })
    }
    jobs.sort((a, b) => b.extra - a.extra || b.short - a.short || a.name.localeCompare(b.name))
    const trainingGaps = jobs.filter((j) => j.extra && j.cause === 'training').map((j) => j.name)

    // The one line for "Days that need a look": what time off adds, and why.
    let summary = ''
    if (extra.n) {
      const hit = jobs.filter((j) => j.extra)
      const list = hit.slice(0, 3).map((j) => `${j.name} +${j.extra}`).join(', ')
      const trainingJob = hit.find((j) => j.cause === 'training')
      const leaveCount = off.leave.length
      const reason = trainingJob
        ? `${trainingJob.name}: ${trainingJob.why}`
        : `${plural(offCount, 'person', 'people')} off${leaveCount ? `, ${leaveCount} on leave` : ''} — not enough people on the floor.`
      summary = `${list}${hit.length > 3 ? ', …' : ''} more short than a normal day, around ${clock(extra.slot)}. ${reason}`
    }

    return {
      date: d,
      status,
      extraShort: extra.n,
      extraAt: extra.slot >= 0 ? clock(extra.slot) : null,
      worstShort: worst.n,
      worstAt: worst.slot >= 0 ? clock(worst.slot) : null,
      working: run.employees,
      off,
      offCount,
      hours,
      jobs,
      trainingGaps,
      summary,
    }
  }
  const outDays: OutlookDay[] = []
  for (const d of days) {
    outDays.push(outlookDay(d))
    // A quarter is some 65 builds. Let the server answer everyone else between them.
    await new Promise((next) => setImmediate(next))
  }

  // ---- the gap a normal day leaves, with everyone in -------------------------------------
  const activeNow = employees.filter((e: any) => e.is_active)
  const trainingNeeds: TrainingNeed[] = []
  const trainedPerShift = (fnId: string) => {
    const people = activeNow.filter((e: any) => (training[e.id] ?? []).includes(fnId))
    const perShift = shifts.map((s: any) => {
      const n = people.filter((e: any) => e.shift_id === s.id).length
      return n ? `${n} on ${s.name}` : `none on ${s.name}`
    })
    return `${plural(people.length, 'person', 'people')}: ${perShift.join(', ')}`
  }
  const first = firstUsual as { run: DayRun; date: string; present: Set<string> } | null
  if (first) {
    const worst = worstOf(first.run.shortAt, first.run.counts)
    if (worst.n) {
      const jobs = first.run.functions
        .map((fn) => {
          const gaps = first.run.gaps.filter((g) => g.functionId === fn.id).sort((a, b) => a.startSlot - b.startSlot)
          const short = gaps.reduce((n, g) => Math.max(n, g.shortfall), 0)
          return { name: fn.name, short, windows: windowsOf(gaps) }
        })
        .filter((j) => j.short)
        .sort((a, b) => b.short - a.short || a.name.localeCompare(b.name))
      usualGap = { date: first.date, worstShort: worst.n, worstAt: clock(worst.slot), jobs }
    }
    // Jobs short for training even with everyone in: more training would help every day.
    for (const fn of first.run.functions) {
      const gaps = first.run.gaps.filter((g) => g.functionId === fn.id && TRAINING_CAUSES.includes(g.cause))
      if (!gaps.length) continue
      const trainedHere = trainedOn(fn.id).filter((id) => first.present.has(id))
      const shiftsShort = new Set(gaps.flatMap((g) => shiftsAt(slotToMinutes(g.startSlot))))
      trainingNeeds.push({
        id: fn.id, name: fn.name, color: fnColor.get(fn.id) ?? '#9ca3af', kind: 'every-day', days: [],
        why: whyText(gaps[0]!.cause, fn, trainedHere.length, 0),
        trained: trainedPerShift(fn.id),
        help: helpText(new Set(gaps.map((g) => g.cause)), shiftsShort, trainedHere.length > 0),
      })
    }
  }

  // ---- training: jobs time off leaves short because of who's trained -----------------------
  for (const fn of jobFunctions) {
    const perDay = gridShort.get(fn.id)
    if (!perDay) continue
    const trainingDays = [...perDay].filter(([, v]) => v.extra && v.cause === 'training')
    if (!trainingDays.length) continue
    const causes = new Set(trainingDays.flatMap(([, v]) => v.causes.filter((c) => TRAINING_CAUSES.includes(c))))
    const shiftsShort = new Set(trainingDays.flatMap(([, v]) => v.startMins.flatMap(shiftsAt)))
    trainingNeeds.push({
      id: fn.id, name: fn.name, color: fn.color_code ?? '#9ca3af', kind: 'time-off',
      days: trainingDays.map(([date, v]) => ({ date, short: v.extra, why: v.dayWhy })),
      why: '',
      trained: trainedPerShift(fn.id),
      help: helpText(causes, shiftsShort, activeNow.some((e: any) => (training[e.id] ?? []).includes(fn.id))),
    })
  }
  trainingNeeds.sort((a, b) =>
    a.kind === b.kind ? b.days.length - a.days.length || a.name.localeCompare(b.name) : a.kind === 'every-day' ? -1 : 1
  )

  const depth = trainingDepth({ jobFunctions, shifts, employees: activeNow, training: trainR.rows, staffingTargets })
  const thinJobs = depth.rows
    .map((r) => ({ r, c: belowTrainingTarget(r) }))
    .filter((x) => x.c)
    .map(({ r, c }) => ({ name: r.name, hour: c!.hour, trained: c!.trained, target: r.trainingTarget! }))

  const grid = jobFunctions
    .filter((f: any) => gridShort.has(f.id))
    .map((f: any) => ({
      id: f.id,
      name: f.name,
      color: f.color_code ?? '#9ca3af',
      cells: outDays.map((day) => {
        const v = gridShort.get(f.id)!.get(day.date)
        return { short: v?.extra ?? 0, cause: v?.extra ? v.cause : null }
      }),
    }))

  const offPersonDays = outDays.reduce((n, d) => n + d.offCount, 0)
  return {
    team: { id: team.id, name: team.name },
    period,
    today,
    usualGap,
    days: outDays,
    summary: {
      workingDays: outDays.length,
      usual: outDays.filter((d) => d.status === 'usual').length,
      tight: outDays.filter((d) => d.status === 'tight').length,
      short: outDays.filter((d) => d.status === 'short').length,
      shortDates: outDays.filter((d) => d.status === 'short').map((d) => d.date),
      offPersonDays,
      offPerDay: outDays.length ? Math.round((offPersonDays / outDays.length) * 10) / 10 : 0,
      peopleOnLeave: peopleOnLeave.size,
    },
    trainingNeeds,
    thinJobs,
    grid,
    problems,
  }
}
