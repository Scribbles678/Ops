/**
 * What an attendance mark means, in one place: the attendance window, the Employee
 * Overview and the server all read a mark through here. docs/SCHEDULE-PAGE.md
 *
 * Late = marked Not here, then Here after the shift had started. Somebody marked Here
 * straight away is on time whatever the clock says, so a lead who starts attendance late
 * never makes anyone late.
 */

/** Up to this many minutes is a small lateness; past it is when supervisors give a point (Michael, Dec 2026). */
export const LATE_GRACE_MINUTES = 5

/** What a press sends. Undo says what it takes back, so sending it twice changes nothing. */
export const MARK_STATES = ['here', 'not_here', 'undo_here', 'undo_not_here'] as const
export type MarkState = (typeof MARK_STATES)[number]

export interface AttendanceMark {
  id?: string
  employee_id: string
  /** ISO times. */
  not_here_at: string | null
  here_at: string | null
}
export interface AttendanceCheck {
  id: string
  kind: 'shift' | 'roll_call'
  shift_id: string | null
  shift_name: string | null
  /** "08:00:00", as it was that day. */
  shift_start: string | null
  started_at: string
  started_by_name: string | null
  marks: AttendanceMark[]
}

/** Minutes past midnight at the site for a moment in time. */
export const siteMinutes = (at: string | number | Date, timeZone?: string | null): number => {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timeZone || undefined, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(at))
  const of = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0)
  return of('hour') * 60 + of('minute')
}

export type MarkMeaning = { kind: 'on_time' } | { kind: 'late'; minutes: number; overGrace: boolean } | { kind: 'not_here' }

/** `dueMin`: when they were expected, in minutes past midnight: the shift's start, or later with an approved late arrival. */
export function readMark(mark: Pick<AttendanceMark, 'not_here_at' | 'here_at'>, dueMin: number, timeZone?: string | null): MarkMeaning {
  if (!mark.here_at) return { kind: 'not_here' }
  if (!mark.not_here_at) return { kind: 'on_time' }
  let minutes = siteMinutes(mark.here_at, timeZone) - dueMin
  if (minutes < -720) minutes += 1440 // a night shift, past midnight
  return minutes > 0 ? { kind: 'late', minutes, overGrace: minutes > LATE_GRACE_MINUTES } : { kind: 'on_time' }
}

/** When someone with these absences is due at a shift: its start, or the end of time off that covers its start. */
export const dueAt = (shiftStart: number, absences: { startMin: number; endMin: number }[]): number =>
  absences.reduce((due, a) => (a.startMin <= due && a.endMin > due ? a.endMin : due), shiftStart)
