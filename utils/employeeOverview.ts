import { LATE_GRACE_MINUTES, siteMinutes, type MarkMeaning } from './attendance'
import type { ErrorRate } from './errorRate'
import type { LeaveDates } from './leaveDisplay'
import { toLocalISO } from './localDate'
import { formatTimeOfDay, ptoTimeLabel, ptoTypeLabel } from './ptoDisplay'
import { requestTimeLabel, requestTypeLabel } from './requestDisplay'
import { personRateHelp } from './siteMetricsHelp'
import type { PersonAbsenceRates } from './siteMetricsTypes'
import { addDaysISO, dayLabel, weekStart, WEEKDAY_NAMES } from './supplyMath'

/** What the Employee Overview works out from the server's answer. docs/PTO-AND-REQUESTS.md */

export const OVERVIEW_PERIODS = [
  { key: '7d', label: '7 days', days: 7 },
  { key: '30d', label: '30 days', days: 30 },
  { key: '90d', label: '90 days', days: 90 },
  { key: '12mo', label: '12 months', days: null },
  { key: 'all', label: 'All', days: null },
] as const
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number]['key']

export const OVERVIEW_TABS = [
  { key: 'summary', label: 'Summary' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'work', label: 'Work and errors' },
  { key: 'notes', label: 'Notes' },
] as const
export type OverviewTab = (typeof OVERVIEW_TABS)[number]['key']

/** "All" reaches past today, so a schedule already published shows; the others end today, today included. */
export function periodRange(key: OverviewPeriod, today = new Date()): { from: string; to: string } {
  if (key === 'all') return { from: '2000-01-01', to: '2100-01-01' }
  const start = new Date(today)
  const days = OVERVIEW_PERIODS.find((p) => p.key === key)!.days
  if (days) start.setDate(start.getDate() - days + 1)
  else { start.setFullYear(start.getFullYear() - 1); start.setDate(start.getDate() + 1) }
  return { from: toLocalISO(start), to: toLocalISO(today) }
}

/** 1 → "1", 0.5 → "½", 1.5 → "1½": how the floor says it. */
export const fmtPoints = (n: number): string => {
  const whole = Math.floor(n)
  return n - whole >= 0.5 ? `${whole || ''}½` : String(whole)
}
export const pointsText = (n: number): string => `${fmtPoints(n)} point${n > 1 ? 's' : ''}`

/** "23h", "1.5h" */
export const hoursText = (n: number): string => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })}h`
/** "Mon, Dec 21", with the year once that could be another December. */
export const dayName = (date: string, today = toLocalISO(new Date())): string =>
  date < addDaysISO(today, -300) || date > addDaysISO(today, 300) ? `${dayLabel(date)}, ${date.slice(0, 4)}` : dayLabel(date)

// ---- attendance --------------------------------------------------------------------------
/** One stand-up, as server/utils/attendance.ts reads it. */
export interface StandUp {
  id: string
  date: string
  shift: string
  notHereAt: string | null
  hereAt: string | null
  by: string | null
  /** They had part of that day off, so something is recorded for it. */
  partOff: boolean
  meaning: MarkMeaning
}
export interface AttendanceDay {
  date: string
  state: 'on_time' | 'late' | 'not_here' | 'call_in' | 'off' | 'leave' | 'closed' | 'not_taken'
  minutes?: number
}
export interface AttendancePoint { id: string; point_date: string; points: number; notes: string | null; logged_by: string | null }

/** "8:09 AM", at the site. */
export const siteTime = (iso: string, timeZone: string): string => formatTimeOfDay(siteMinutes(iso, timeZone))
export const standUpText = (m: MarkMeaning): string => (m.kind === 'late' ? `${m.minutes} min late` : 'Not here')

/** On time out of every start attendance was taken for; null when it never was. */
export const onTimePct = (t: { onTime: number; late: number; notHere: number }): number | null => {
  const starts = t.onTime + t.late + t.notHere
  return starts ? (t.onTime / starts) * 100 : null
}

/** What "Give a point" starts with for a stand-up: half for late, a whole one for never here. */
export const pointForStandUp = (s: StandUp): PointFor => ({ date: s.date, about: standUpText(s.meaning), points: s.meaning.kind === 'late' ? 0.5 : 1 })
/** How far back "To look at" goes, whatever period is picked. */
export const LOOK_BACK_DAYS = 14

export interface AttendanceRow {
  key: string
  date: string
  text: string
  /** What was typed with a call-in. */
  note: string | null
  mark: StandUp | null
  points: AttendancePoint[]
  /** A call-in on protected sick time: no point is offered for it. */
  sick: boolean
  /** What's offered on it: a point, a call-in to record, or nothing (small lateness, or a point is given). */
  next: 'point' | 'call_in' | null
}

/** Late and missed starts, call-ins and points on one list, newest first: a point sits on the day it's for. */
export function attendanceRows(standUps: StandUp[], callIns: { date: string; notes: string | null; sick: boolean }[], points: AttendancePoint[]): AttendanceRow[] {
  const left = [...points]
  const take = (date: string) => {
    const mine = left.filter((p) => p.point_date === date)
    for (const p of mine) left.splice(left.indexOf(p), 1)
    return mine
  }
  const rows: AttendanceRow[] = [
    ...standUps.map((s) => {
      const given = take(s.date)
      const small = s.meaning.kind === 'late' && !s.meaning.overGrace
      const nothingRecorded = s.meaning.kind === 'not_here' && !s.partOff
      return { key: s.id, date: s.date, text: standUpText(s.meaning), note: null, mark: s, points: given, sick: false, next: nothingRecorded ? 'call_in' as const : small || given.length ? null : 'point' as const }
    }),
    ...callIns.map((c) => {
      const given = take(c.date)
      return { key: `call-in-${c.date}`, date: c.date, text: 'Call-in', note: c.notes, mark: null, points: given, sick: c.sick, next: given.length || c.sick ? null : 'point' as const }
    }),
  ]
  for (const date of new Set(left.map((p) => p.point_date))) {
    rows.push({ key: `point-${date}`, date, text: '', note: null, mark: null, points: take(date), sick: false, next: null })
  }
  return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

/** The days by week, newest first. Weekends only when one of the days is on one. */
export function calendarWeeks(days: AttendanceDay[]): { columns: number[]; weeks: { start: string; days: (AttendanceDay | null)[] }[] } {
  const weekday = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay()
  const byWeek = new Map<string, Map<number, AttendanceDay>>()
  const used = new Set<number>()
  for (const d of days) {
    const start = weekStart(d.date), on = weekday(d.date)
    used.add(on)
    byWeek.set(start, (byWeek.get(start) ?? new Map()).set(on, d))
  }
  const columns = [1, 2, 3, 4, 5, 6, 0].filter((d) => (d >= 1 && d <= 5) || used.has(d))
  const weeks = [...byWeek].sort(([a], [b]) => (a < b ? 1 : -1))
  return { columns, weeks: weeks.map(([start, on]) => ({ start, days: columns.map((c) => on.get(c) ?? null) })) }
}

/** Fewer than this and a weekday says nothing: one Monday call-in was once "100%". */
export const ENOUGH_TO_COMPARE = 4
/** "5 of the 7 late days were Mondays." or "All 7 …", when over half fell on one weekday; '' otherwise. */
export function mostlyOneDay(dates: string[], what: string): string {
  if (dates.length < ENOUGH_TO_COMPARE) return ''
  const n = [0, 0, 0, 0, 0, 0, 0]
  for (const d of dates) n[new Date(`${d}T00:00:00Z`).getUTCDay()]!++
  const most = Math.max(...n)
  return most * 2 > dates.length ? `${most === dates.length ? `All ${most}` : `${most} of the ${dates.length}`} ${what} were ${WEEKDAY_NAMES[n.indexOf(most)]}s.` : ''
}

export const ON_TIME_HELP = [
  'Here when the stand-up was taken, out of every start attendance was taken for (Take attendance on the Schedule page).',
  `Late: marked Not here, then Here after the shift started. Over ${LATE_GRACE_MINUTES} minutes is a darker orange. No attendance point is given by itself.`,
  'Not here: never marked Here that shift, with no time off or call-in recorded for the whole day.',
  'An approved late arrival counts from the time that was approved.',
  'Attendance taken with All is a roll call, so it is not counted here.',
]

// ---- notes ------------------------------------------------------------------------------
export const NOTE_CATEGORIES = [
  { key: 'positive', label: 'Positive', tone: 'good' },
  { key: 'coaching', label: 'Coaching', tone: 'info' },
  { key: 'concern', label: 'Concern', tone: 'act' },
  { key: 'general', label: 'General', tone: 'none' },
] as const
export interface NoteDraft { category: string; body: string; date: string }

// ---- requests and time off ----------------------------------------------------------------
// A request row and a pto_days row keep their times differently, and each helper knows its own.
export const activityType = (r: ActivityRow): string =>
  r.source === 'request' ? requestTypeLabel(r.kind) : r.kind === 'call_in' ? ptoTypeLabel(r.kind) : `${ptoTypeLabel(r.kind)} (entered by hand)`
export const activityTime = (r: ActivityRow): string =>
  r.source === 'request'
    ? requestTimeLabel({ request_type: r.kind, start_time: r.startTime, end_time: r.endTime })
    : ptoTimeLabel({ pto_type: r.kind, start_time: r.startTime, end_time: r.endTime })
const STATUSES: Record<string, string> = { approved: 'Approved', pending: 'Waiting', rejected: 'Rejected', logged: 'Recorded', manual: 'Recorded' }
export const activityStatus = (s: string): string => STATUSES[s] ?? s

/** The ⓘ beside Planned and Unplanned: the rule, then this person's sums. */
export const absenceHelp = (kind: 'planned' | 'unplanned', d: OverviewData) => {
  if (!d.rates) return null
  const inRate = kind === 'planned' ? d.rates.person.plannedHours : d.rates.person.unplannedHours
  return personRateHelp(kind, d.rates, { shift: d.employee.shift, requestedFrom: d.range.from, notInRate: Math.max(0, d.attendance[kind].hours - inRate) })
}

// ---- what GET /api/employees/:id/overview answers ------------------------------------------
export interface StandUpCounts { onTime: number; late: number; overGrace: number; notHere: number }
export interface TimeOffGroup { count: number; hours: number; sickHours: number; kinds: { kind: string; count: number; hours: number }[] }
export interface PerformanceNote {
  id: string; note_date: string; category: string; body: string; tag: string | null
  created_at: string; updated_at: string; author: string; supervisors_only: boolean
}
export interface LoggedError {
  id: string; error_date: string; error_count: number; error_type: string | null; notes: string | null
  job_function_name: string | null; log_operation: string | null; delivery_number: string | null; logged_by: string | null
}
export interface ActivityRow {
  id: string; date: string; source: 'request' | 'pto_day'; kind: string; status: string
  startTime: string | null; endTime: string | null; notes: string | null; unplanned: boolean; sick: boolean
}
export interface OverviewEmployee {
  id: string; name: string; firstName: string; lastName: string; shift: string | null
  isActive: boolean; isContractor: boolean; startDate: string | null; becameEmployeeOn: string | null; teamName: string | null
  left: { lastDay: string; reason: string; notes: string | null; recordedBy: string | null } | null
}
export interface OverviewData {
  employee: OverviewEmployee
  leaves: (LeaveDates & { id: string; notes: string | null })[]
  today: string
  timeZone: string
  range: { from: string; to: string }
  rates: PersonAbsenceRates | null
  /** Supervisors and up; null for a Team Lead. */
  standUps: (StandUpCounts & { entries: StandUp[]; team: StandUpCounts; days: AttendanceDay[]; toLookAt: StandUp[] }) | null
  attendancePoints: { total: number; entries: AttendancePoint[] }
  performance: {
    rate: (ErrorRate & { through: string; notCounted: number }) | null
    errors: LoggedError[]; notes: PerformanceNote[]; hiddenNotes: number; tagCounts: { tag: string; count: number }[]
  }
  summary: {
    daysScheduled: number; hoursScheduled: number; avgBlockHours: number; blocksPerDay: number; avgHoursPerDay: number
    firstDate: string | null; lastDate: string | null; functionsWorked: number; functionsTrained: number
    absenceHours: number; callIns: number; bookedHours: number; bookedCount: number
  }
  workMix: { id: string; name: string; color: string; hours: number; days: number; share: number }[]
  attendance: {
    planned: TimeOffGroup; unplanned: TimeOffGroup; totalHours: number
    requestsSubmitted: number; requestsApproved: number; requestsRejected: number; shiftChanges: number; avgNoticeBusinessDays: number | null
  }
  activity: ActivityRow[]
}

/** Something to take off the record: the page asks first, with the exact record named. */
export interface Removal { title: string; message: string; detail: string; sub?: string; url: string }
/** What a window starts with: the day, and what happened then. */
export interface PointFor { date?: string; about?: string; points?: number }
