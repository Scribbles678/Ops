import { getPricedAbsences, isUnplannedAbsence, type PricedAbsenceRow } from './ptoUsage'
import { hoursForPtoDay, type ShiftInfo } from './ptoHours'
import { isWorkingDay, openWeekendDays, weekdayOf, type WeekdayKey, type WeekendKey } from '../../utils/requestRuleSettings'
import {
  ATTRITION_COUNTS, SEPARATION_REASONS, countsWorkerInAttrition, reasonCountsAsAttrition, type AttritionCounts, type AttritionOver,
} from '../../utils/separations'
import type {
  AbsenceRate, GroupStats, PersonAbsenceRates, SiteMetrics, TeamMetrics, TrendPoint,
} from '../../utils/siteMetricsTypes'

/**
 * Site Metrics (docs/SITE-METRICS.md): staffing, absence, attrition and leave for every
 * team at one site, over a date range. ONE module: the page, its team rows and the CSV
 * all read what this returns; no component computes a rate of its own. The Employee
 * Overview's absence tiles come from here too (getPersonAbsenceRates).
 *
 * The rules, in one place:
 *  - A person is ON THE BOOKS on a day from their start date (employees.start_date, else
 *    the day their row was created) until their last day (employee_separations), and
 *    again from a reactivation. Someone deactivated before migration 036 has no last day
 *    on record, so they're left out entirely rather than counted for ever.
 *  - Contractor on a day: employees.is_contractor, or before became_employee_on.
 *  - Scheduled hours: every working day (Mon–Fri plus the team's open weekend days, less
 *    the site's closed days: a holiday is no absence for anyone, whatever is recorded) a
 *    person is on the books and not on a leave of absence, at their regular shift's
 *    full-day hours. Absent hours: their approved requests and hand-entered time off on
 *    those days, priced by ptoUsage/ptoHours exactly as the daily PTO limit prices them.
 *    Nothing is counted before the team's first schedule, time off or request in the
 *    app: there's no record of time off before then, and a start date entered years
 *    back would otherwise count those years as absence-free.
 *  - Planned or unplanned is isUnplannedAbsence() in ptoUsage.ts: planned was asked for
 *    and approved before the day. Protected sick time is a flag on top of either.
 *  - Leave of absence is reported on its own and kept out of the absence rate.
 *  - Attrition: people who left ÷ average headcount (its start and end), over the 12 months
 *    or the year so far that end with the period — the site picks (sites.attrition_over) —
 *    and never from before the first record. Counts only the worker types the site counts
 *    (sites.attrition_counts) and never "moved to another team at this site". One month
 *    scaled up to a year is not used: in the mock data it swung from 0% to 58% in a 23% year.
 *  - The period stops at today: days that haven't happened have no absences yet.
 *  - What it's compared with: a month with the month before, a year so far with the same
 *    dates a year earlier, any other period with the same number of days just before.
 *  - The site has a target headcount once every team with people has one. A total of some
 *    teams' targets beside everyone's headcount read as "170 of 170, 87%".
 */

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>
}

/** Leaving within this many days of starting is "early attrition". */
export const EARLY_LEAVER_DAYS = 90
/** "Back soon": a leave ending within this many days. */
export const BACK_SOON_DAYS = 14
/** Longest period the page asks for (a year to date, with room). */
export const MAX_PERIOD_DAYS = 400
const MS_PER_DAY = 86_400_000
/** A period of more weeks than this is charted by month: 52 weekly bars don't fit a phone. */
const MAX_WEEK_BARS = 14

// ---- dates as YYYY-MM-DD ------------------------------------------------------------
const toDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`)
const ymdOf = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (ymd: string, n: number): string => ymdOf(new Date(toDate(ymd).getTime() + n * MS_PER_DAY))
export const daysBetween = (a: string, b: string): number => Math.round((toDate(b).getTime() - toDate(a).getTime()) / MS_PER_DAY)
/** The Monday on or before `ymd`. */
const mondayOf = (ymd: string): string => {
  const dow = toDate(ymd).getUTCDay() // 0 Sun
  return addDays(ymd, dow === 0 ? -6 : 1 - dow)
}
const monthOf = (ymd: string): string => `${ymd.slice(0, 7)}-01`
/** The last day of the month `ymd` is in, `months` later (or earlier). */
const monthEnd = (ymd: string, months = 0): string => {
  const d = toDate(monthOf(ymd))
  return ymdOf(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0)))
}
/** The same day a year earlier; Feb 28 for a Feb 29. */
const yearEarlier = (ymd: string): string => `${Number(ymd.slice(0, 4)) - 1}-${ymd.slice(5) === '02-29' ? '02-28' : ymd.slice(5)}`
/** The first day the attrition rate covers, for a period ending on `through`; never before the first record. */
function attritionStart(over: AttritionOver, through: string, teams: Team[]): string {
  const start = over === 'year_to_date' ? `${through.slice(0, 4)}-01-01` : addDays(yearEarlier(through), 1)
  const first = teams.map((t) => t.firstRecord).filter((d) => d !== null).sort()[0]
  return first && first > start ? first : start
}
/** What a period is compared with: see the rules above. */
export function priorPeriod(from: string, to: string, through: string): { kind: 'month' | 'year' | 'days'; from: string; to: string } {
  if (from === monthOf(from) && to === monthEnd(from)) {
    const last = monthEnd(from, -1)
    return { kind: 'month', from: monthOf(last), to: last }
  }
  if (from.endsWith('-01-01')) return { kind: 'year', from: yearEarlier(from), to: yearEarlier(through) }
  const last = addDays(from, -1)
  return { kind: 'days', from: addDays(last, -daysBetween(from, through)), to: last }
}
const datesFrom = (from: string, to: string): string[] => {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

// ---- what is loaded -----------------------------------------------------------------
interface Separation {
  last_day: string
  reason: string
  was_contractor: boolean
  reactivated_on: string | null
}
interface LeaveSpan {
  start_date: string
  end_date: string | null
}
interface Person {
  id: string
  teamId: string
  started: string
  hasStartDate: boolean
  contractorNow: boolean
  becameEmployeeOn: string | null
  /** Inactive with no open leaving record: deactivated before migration 036. */
  untracked: boolean
  fullDayHours: number
  separations: Separation[]
  leaves: LeaveSpan[]
}
interface Team {
  id: string
  name: string
  target: number | null
  openWeekend: WeekendKey[]
  /** The site's holidays and shutdowns (supply_closed_days, entered in Supplies → Settings). */
  closed: Set<string>
  /** The first day the app has a schedule, time off or a request for the team. */
  firstRecord: string | null
}

const onBooks = (p: Person, d: string): boolean =>
  !p.untracked && d >= p.started && !p.separations.some((s) => s.last_day < d && (!s.reactivated_on || s.reactivated_on > d))
const contractorOn = (p: Person, d: string): boolean => p.contractorNow || (!!p.becameEmployeeOn && d < p.becameEmployeeOn)
const leaveOn = (p: Person, d: string): LeaveSpan | undefined =>
  p.leaves.find((l) => l.start_date <= d && (l.end_date === null || l.end_date >= d))

const pct = (part: number, whole: number): number | null => (whole > 0 ? (part / whole) * 100 : null)
const round2 = (n: number) => Math.round(n * 100) / 100

/** A site's teams, or one team, with what the rates need. */
async function loadTeams(db: Queryable, where: { siteId: string } | { teamId: string }): Promise<Team[]> {
  const [column, value] = 'siteId' in where ? ['t.site_id', where.siteId] : ['t.id', where.teamId]
  const rows = (await db.query(
    `SELECT t.id, t.name, t.target_headcount, s.setting_value AS open_weekend,
            ARRAY(SELECT day::text FROM supply_closed_days c WHERE c.site_id = t.site_id) AS closed,
            LEAST(
              (SELECT MIN(schedule_date) FROM schedule_assignments WHERE team_id = t.id),
              (SELECT MIN(schedule_date) FROM schedule_assignments_archive WHERE team_id = t.id),
              (SELECT MIN(pto_date) FROM pto_days WHERE team_id = t.id),
              (SELECT MIN(request_date) FROM schedule_requests WHERE team_id = t.id)
            )::text AS first_record
     FROM teams t
     LEFT JOIN team_settings s ON s.team_id = t.id AND s.setting_key = 'open_weekend_days'
     WHERE ${column} = $1 ORDER BY t.name`,
    [value]
  )).rows
  return rows.map((t) => ({
    id: t.id,
    name: t.name,
    target: t.target_headcount,
    openWeekend: openWeekendDays(t.open_weekend),
    closed: new Set<string>(t.closed),
    firstRecord: t.first_record,
  }))
}

/** Everyone who has been on these teams: start, contract, shift hours, leaving records, leaves. */
async function loadPeople(db: Queryable, teamIds: string[]): Promise<Person[]> {
  const [peopleRows, sepRows, leaveRows] = await Promise.all([
    db.query(
      `SELECT e.id, e.team_id, e.is_active, e.is_contractor, e.start_date IS NOT NULL AS has_start_date,
              e.became_employee_on::text AS became_employee_on,
              COALESCE(e.start_date, (e.created_at AT TIME ZONE t.timezone)::date)::text AS started,
              sh.start_time::text AS shift_start, sh.end_time::text AS shift_end,
              sh.lunch_start::text AS lunch_start, sh.lunch_end::text AS lunch_end
       FROM employees e
       JOIN teams t ON t.id = e.team_id
       LEFT JOIN shifts sh ON sh.id = e.shift_id
       WHERE e.team_id = ANY($1::uuid[])`,
      [teamIds]
    ),
    db.query(
      `SELECT employee_id, last_day::text AS last_day, reason, was_contractor, reactivated_on::text AS reactivated_on
       FROM employee_separations WHERE team_id = ANY($1::uuid[])`,
      [teamIds]
    ),
    db.query(
      `SELECT employee_id, start_date::text AS start_date, end_date::text AS end_date
       FROM employee_leaves WHERE team_id = ANY($1::uuid[])`,
      [teamIds]
    ),
  ])

  return peopleRows.rows.map((r) => {
    const shift: ShiftInfo = { start_time: r.shift_start, end_time: r.shift_end, lunch_start: r.lunch_start, lunch_end: r.lunch_end }
    const separations: Separation[] = sepRows.rows.filter((s) => s.employee_id === r.id)
    return {
      id: r.id,
      teamId: r.team_id,
      started: r.started,
      hasStartDate: r.has_start_date,
      contractorNow: r.is_contractor,
      becameEmployeeOn: r.became_employee_on,
      untracked: !r.is_active && !separations.some((s) => !s.reactivated_on),
      fullDayHours: hoursForPtoDay('full_day', null, null, r.shift_start ? shift : null),
      separations,
      leaves: leaveRows.rows.filter((l) => l.employee_id === r.id),
    }
  })
}

/**
 * Everything for one site — or one team at it (`teamId`) — `from`..`to` (inclusive),
 * stopping at `today`. A team's numbers are worked out exactly as the site's, over its
 * people only; the site's settings (goals, who counts toward attrition) still apply.
 */
export async function getSiteMetrics(
  db: Queryable,
  opts: { siteId: string; teamId?: string | null; from: string; to: string; today: string }
): Promise<SiteMetrics> {
  const { siteId, from, to, today } = opts
  const through = to < today ? to : today
  const before = priorPeriod(from, to, through)

  const site = (await db.query(
    `SELECT id, name, attrition_counts, attrition_over,
            goal_unplanned_pct::float8 AS goal_unplanned_pct, goal_attrition_pct::float8 AS goal_attrition_pct
     FROM sites WHERE id = $1`,
    [siteId]
  )).rows[0]
  if (!site) throw createError({ statusCode: 404, message: 'Site not found' })
  const attritionCounts: AttritionCounts = (ATTRITION_COUNTS as readonly string[]).includes(site.attrition_counts)
    ? site.attrition_counts
    : 'employees'

  const siteTeams = await loadTeams(db, { siteId })
  const teams = opts.teamId ? siteTeams.filter((t) => t.id === opts.teamId) : siteTeams
  if (opts.teamId && !teams.length) throw createError({ statusCode: 404, message: 'Team not found at this site' })
  const teamIds = teams.map((t) => t.id)

  const [people, absences] = await Promise.all([
    loadPeople(db, teamIds),
    teamIds.length ? getPricedAbsences(db, { teamIds }, before.from, through) : Promise.resolve([] as PricedAbsenceRow[]),
  ])

  const compute = (rangeFrom: string, rangeTo: string) =>
    computeRange({ teams, people, absences, attritionCounts, attritionOver: site.attrition_over, from: rangeFrom, to: rangeTo })
  const current = compute(from, through)
  const prior = compute(before.from, before.to)

  // Leave: who is on it at the end of the period (the totals), plus leaves begun and ended in it.
  const { onLeave, backSoon, noReturnDate } = current.total
  const leave = { onLeave, backSoon, noReturnDate, started: 0, returned: 0, leaveDays: current.leaveDays }
  for (const p of people) {
    if (!onBooks(p, through)) continue
    leave.started += p.leaves.filter((l) => l.start_date >= from && l.start_date <= through).length
    leave.returned += p.leaves.filter((l) => l.end_date !== null && l.end_date >= from && l.end_date < through).length
  }

  return {
    site: { id: site.id, name: site.name },
    siteTeams: siteTeams.map((t) => ({ id: t.id, name: t.name, target: t.target })),
    team: opts.teamId ? { id: teams[0]!.id, name: teams[0]!.name } : null,
    period: { from, to, through, days: daysBetween(from, through) + 1 },
    settings: {
      attritionCounts,
      attritionOver: site.attrition_over,
      goalUnplannedPct: site.goal_unplanned_pct,
      goalAttritionPct: site.goal_attrition_pct,
    },
    total: current.total,
    trend: current.trend,
    teams: current.teams,
    weekdays: current.weekdays,
    planned: current.planned,
    unplanned: current.unplanned,
    leavers: current.leavers,
    leave,
    prior: {
      ...before,
      plannedPct: prior.total.plannedPct,
      unplannedPct: prior.total.unplannedPct,
      contractorPct: prior.total.contractorPct,
    },
    gaps: {
      withoutStartDate: people.filter((p) => !p.hasStartDate && onBooks(p, through)).length,
      untracked: people.filter((p) => p.untracked).length,
      noHolidays: teams.length > 0 && ![...teams[0]!.closed].some((d) => d.startsWith(through.slice(0, 4))),
    },
  }
}

/**
 * One person's planned and unplanned absence rates, and their team's over the same days:
 * the Employee Overview's tiles. computeRange works them out, so they follow the rule
 * above to the letter and compare directly with Site Metrics.
 */
export async function getPersonAbsenceRates(
  db: Queryable,
  opts: { teamId: string; employeeId: string; from: string; to: string; today: string }
): Promise<PersonAbsenceRates> {
  const { teamId, employeeId, today } = opts
  const [teams, people, goal] = await Promise.all([
    loadTeams(db, { teamId }),
    loadPeople(db, [teamId]),
    db.query(
      `SELECT s.goal_unplanned_pct::float8 AS goal_unplanned_pct
       FROM teams t JOIN sites s ON s.id = t.site_id WHERE t.id = $1`,
      [teamId]
    ),
  ])
  const team = teams[0]
  const person = people.find((p) => p.id === employeeId)
  if (!team || !person) throw createError({ statusCode: 404, message: 'Employee not found' })

  // Nothing counts before the team's first record (or anyone's start) or after today,
  // so start there: "All" asks from the year 2000.
  const through = opts.to < today ? opts.to : today
  const earliest = team.firstRecord ?? people.reduce((min, p) => (p.started < min ? p.started : min), through)
  const from = opts.from > earliest ? opts.from : earliest
  const absences = from <= through ? await getPricedAbsences(db, { teamIds: [teamId] }, from, through) : []

  const rate = (group: Person[], rows: PricedAbsenceRow[]): AbsenceRate => {
    const r = computeRange({ teams: [team], people: group, absences: rows, attritionCounts: 'employees', attritionOver: 'last_12_months', from, to: through })
    const { scheduledHours, plannedHours, unplannedHours, sickHours, plannedPct, unplannedPct, sickPct, unplannedCount, callIns } = r.total
    return {
      scheduledDays: r.scheduledDays,
      scheduledHours, plannedHours, unplannedHours, sickHours, plannedPct, unplannedPct, sickPct, unplannedCount, callIns,
      planned: r.planned,
      unplanned: r.unplanned,
    }
  }

  return {
    from,
    through,
    firstRecord: team.firstRecord,
    hoursPerDay: person.fullDayHours,
    person: rate([person], absences.filter((a) => a.employeeId === employeeId)),
    team: { name: team.name, ...rate(people, absences) },
    goalUnplannedPct: goal.rows[0]?.goal_unplanned_pct ?? null,
  }
}

/** One period's numbers, per team and for the whole site. Pure: works on what's loaded. */
function computeRange(input: {
  teams: Team[]
  people: Person[]
  absences: PricedAbsenceRow[]
  attritionCounts: AttritionCounts
  attritionOver: AttritionOver
  from: string
  to: string
}) {
  const { teams, people, absences, attritionCounts, attritionOver, from, to } = input
  const days = datesFrom(from, to)
  // The chart's bars: weeks (Monday to Sunday), or months for a long period.
  const byMonth = days.length > MAX_WEEK_BARS * 7
  const barOf = byMonth ? monthOf : mondayOf
  const barStarts = [...new Set(days.map(barOf))]

  /** Running totals for one group: a team, or the site. */
  const blank = () => ({
    scheduled: 0, planned: 0, unplanned: 0, sick: 0, unplannedCount: 0, callIns: 0, monFri: 0,
  })
  const bars = new Map(barStarts.map((b) => [b, { scheduled: 0, planned: 0, unplanned: 0 }]))
  const byTeam = new Map(teams.map((t) => [t.id, blank()]))
  const site = blank()
  const peopleByTeam = new Map(teams.map((t) => [t.id, people.filter((p) => p.teamId === t.id)]))

  const weekdayCounts = new Map<WeekdayKey, number>()
  const planned = { fullDays: 0, partDays: 0, sick: 0 }
  const unplanned = {
    callIns: { count: 0, hours: 0 }, late: { count: 0, hours: 0 }, early: { count: 0, hours: 0 }, other: { count: 0, hours: 0 }, sick: 0,
  }
  let leaveDays = 0

  // Scheduled hours: each working day the site is open and someone is on the books and not
  // on leave, from the team's first record in the app.
  const counted = new Set<string>()
  for (const t of teams) {
    const agg = byTeam.get(t.id)!
    for (const d of days) {
      if (!isWorkingDay(d, t.openWeekend) || t.closed.has(d) || (t.firstRecord !== null && d < t.firstRecord)) continue
      const bar = bars.get(barOf(d))!
      for (const p of peopleByTeam.get(t.id)!) {
        if (!onBooks(p, d)) continue
        if (leaveOn(p, d)) { leaveDays++; continue }
        counted.add(`${p.id}|${d}`)
        for (const g of [agg, site, bar]) g.scheduled += p.fullDayHours
      }
    }
  }

  // Absent hours, on exactly those person-days.
  for (const a of absences) {
    if (a.date < from || a.date > to || !counted.has(`${a.employeeId}|${a.date}`)) continue
    const agg = byTeam.get(a.teamId)
    if (!agg) continue
    const isUnplanned = isUnplannedAbsence(a)
    const bar = bars.get(barOf(a.date))!
    if (isUnplanned) bar.unplanned += a.hours
    else bar.planned += a.hours
    const day = weekdayOf(a.date)
    for (const g of [agg, site]) {
      if (isUnplanned) {
        g.unplanned += a.hours
        g.unplannedCount++
        if (a.kind === 'call_in') g.callIns++
        if (day === 'mon' || day === 'fri') g.monFri++
      } else {
        g.planned += a.hours
      }
      if (a.isProtectedSick) g.sick += a.hours
    }
    if (isUnplanned) {
      weekdayCounts.set(day, (weekdayCounts.get(day) ?? 0) + 1)
      const bucket = a.kind === 'call_in' ? unplanned.callIns : a.kind === 'arrive_late' ? unplanned.late : a.kind === 'leave_early' ? unplanned.early : unplanned.other
      bucket.count++
      bucket.hours += a.hours
      if (a.isProtectedSick) unplanned.sick += a.hours
    } else if (a.isProtectedSick) {
      planned.sick += a.hours
    } else if (a.kind === 'full_day') {
      planned.fullDays += a.hours
    } else {
      planned.partDays += a.hours
    }
  }

  // People who left in the period.
  const leaverReasons = new Map(SEPARATION_REASONS.map((r) => [r.key as string, { reason: r.key as string, employees: 0, contractors: 0, counted: 0 }]))
  const leftByTeam = new Map(teams.map((t) => [t.id, { counted: 0, notCounted: 0, within90: 0 }]))
  const leavers = { counted: 0, within90: 0, employees: 0, contractors: 0, becameEmployees: 0 }
  const countsAsLeaver = (s: Separation) => reasonCountsAsAttrition(s.reason) && countsWorkerInAttrition(attritionCounts, s.was_contractor)
  for (const p of people) {
    for (const s of p.separations) {
      if (s.last_day < from || s.last_day > to) continue
      const counts = countsAsLeaver(s)
      const early = daysBetween(p.started, s.last_day) < EARLY_LEAVER_DAYS
      const row = leaverReasons.get(s.reason)! // the 036 CHECK allows only these reasons
      if (s.was_contractor) row.contractors++
      else row.employees++
      if (s.reason !== 'moved_team') {
        if (s.was_contractor) leavers.contractors++
        else leavers.employees++
      }
      const team = leftByTeam.get(p.teamId)!
      if (counts) {
        row.counted++
        leavers.counted++
        team.counted++
        if (early) { leavers.within90++; team.within90++ }
      } else if (s.reason !== 'moved_team') {
        team.notCounted++
      }
    }
    if (p.becameEmployeeOn && p.becameEmployeeOn >= from && p.becameEmployeeOn <= to) leavers.becameEmployees++
  }

  /** Headcount on a day: everyone on the books, and those the site counts toward attrition. */
  const headcount = (group: Person[], d: string) => {
    let people = 0, contractors = 0, attritionBase = 0, onLeave = 0, backSoon = 0, noReturnDate = 0
    for (const p of group) {
      if (!onBooks(p, d)) continue
      people++
      const isContractor = contractorOn(p, d)
      if (isContractor) contractors++
      if (countsWorkerInAttrition(attritionCounts, isContractor)) attritionBase++
      const l = leaveOn(p, d)
      if (l) {
        onLeave++
        if (l.end_date === null) noReturnDate++
        else if (l.end_date <= addDays(d, BACK_SOON_DAYS)) backSoon++
      }
    }
    return { people, contractors, attritionBase, onLeave, backSoon, noReturnDate }
  }

  const stats = (
    groupTeams: Team[],
    group: Person[],
    agg: ReturnType<typeof blank>,
    left: { counted: number; notCounted: number; within90: number },
    target: number | null
  ): GroupStats => {
    const end = headcount(group, to)
    const attritionFrom = attritionStart(attritionOver, to, groupTeams)
    const attritionLeft = group.reduce((n, p) => n + p.separations.filter((s) => s.last_day >= attritionFrom && s.last_day <= to && countsAsLeaver(s)).length, 0)
    // A period from before the first record has nothing to go on: no rate, rather than 0%.
    const attritionAvgHeadcount = attritionFrom > to ? 0 : (headcount(group, attritionFrom).attritionBase + end.attritionBase) / 2
    return {
      people: end.people,
      employees: end.people - end.contractors,
      contractors: end.contractors,
      contractorPct: pct(end.contractors, end.people),
      target,
      targetPct: target ? pct(end.people, target) : null,
      onLeave: end.onLeave,
      onLeavePct: pct(end.onLeave, end.people),
      available: end.people - end.onLeave,
      backSoon: end.backSoon,
      noReturnDate: end.noReturnDate,
      scheduledHours: round2(agg.scheduled),
      plannedHours: round2(agg.planned),
      unplannedHours: round2(agg.unplanned),
      sickHours: round2(agg.sick),
      plannedPct: pct(agg.planned, agg.scheduled),
      unplannedPct: pct(agg.unplanned, agg.scheduled),
      sickPct: pct(agg.sick, agg.scheduled),
      unplannedCount: agg.unplannedCount,
      callIns: agg.callIns,
      monFriPct: pct(agg.monFri, agg.unplannedCount),
      leftCounted: left.counted,
      leftNotCounted: left.notCounted,
      leftWithin90: left.within90,
      attritionFrom,
      attritionLeft,
      attritionAvgHeadcount,
      attritionPct: pct(attritionLeft, attritionAvgHeadcount),
    }
  }

  // A week or month that began before the period counts, and is labelled, from its first day in it.
  const points: TrendPoint[] = [...bars].map(([start, b]) => ({
    start: start < from ? from : start,
    plannedPct: pct(b.planned, b.scheduled),
    unplannedPct: pct(b.unplanned, b.scheduled),
  }))

  const teamOut: TeamMetrics[] = teams.map((t) => {
    return { id: t.id, name: t.name, ...stats([t], peopleByTeam.get(t.id)!, byTeam.get(t.id)!, leftByTeam.get(t.id)!, t.target) }
  })
  const needTarget = teamOut.filter((t) => t.people > 0 || t.target !== null)
  const siteTarget = needTarget.length && needTarget.every((t) => t.target !== null)
    ? needTarget.reduce((n, t) => n + t.target!, 0)
    : null
  const siteLeft = [...leftByTeam.values()].reduce(
    (a, b) => ({ counted: a.counted + b.counted, notCounted: a.notCounted + b.notCounted, within90: a.within90 + b.within90 }),
    { counted: 0, notCounted: 0, within90: 0 }
  )
  const total = stats(teams, people, site, siteLeft, siteTarget)

  // Weekdays: Monday to Friday always; a weekend day only where a team works it or it has data.
  const order: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
  const weekdays = order
    .filter((d) => !(d === 'sat' || d === 'sun') || teams.some((t) => t.openWeekend.includes(d)) || weekdayCounts.has(d))
    .map((day) => ({ day, count: weekdayCounts.get(day) ?? 0 }))

  const roundBucket = (b: { count: number; hours: number }) => ({ count: b.count, hours: round2(b.hours) })
  return {
    total,
    trend: { by: byMonth ? ('month' as const) : ('week' as const), points },
    teams: teamOut,
    weekdays,
    planned: {
      fullDays: round2(planned.fullDays),
      partDays: round2(planned.partDays),
      sick: round2(planned.sick),
      sickPct: pct(planned.sick, site.scheduled),
    },
    unplanned: {
      callIns: roundBucket(unplanned.callIns),
      late: roundBucket(unplanned.late),
      early: roundBucket(unplanned.early),
      other: roundBucket(unplanned.other),
      sick: round2(unplanned.sick),
      sickPct: pct(unplanned.sick, site.scheduled),
    },
    leavers: { byReason: [...leaverReasons.values()], ...leavers },
    leaveDays,
    scheduledDays: counted.size,
  }
}
