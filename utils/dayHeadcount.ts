/**
 * Who is on the team, off and here on one day: the Schedule page's cards, the counts on its
 * shifts, the attendance lists and the printout all come from here, so they can't disagree.
 * docs/SCHEDULE-PAGE.md
 *
 * People: everyone on the team is on leave, off all day or here, always one of the three.
 * Totals: counted in halves (Michael, Dec 2026). Someone is worth their paid hours over a
 * full-time day's 8, to the nearest half and never more than 1: a 4:00-8:30 PM shift is 0.5,
 * and so is somebody who leaves at half day. Attendance and the printout count whole people.
 *
 * Somebody off for part of the day is here. Somebody with no shift is here too (nothing says
 * otherwise) and is listed apart, because the schedule has no row for them. On a day the
 * site doesn't work, only people with something on the schedule are here.
 */
import { describePto, ptoTypeLabel, type PtoDescription } from './ptoDisplay'
import { hoursForPtoDay, paidMinutesFullDay } from './paidHours'
import { workableSlots } from './workableSlots'

const FULL_TIME_HOURS = 8
/** Paid hours as a person: 8 or more is 1, else to the nearest half. */
export const asPeople = (hours: number): number => Math.min(1, Math.round((hours / FULL_TIME_HOURS) * 2) / 2)

export interface DayPerson {
  id: string
  name: string
  shiftId: string | null
  shiftName: string
  /** Why they're off or away, or the part of the day they're off; '' when here all day. */
  note: string
  /** Paid hours off that day; 0 on leave, which is counted apart. */
  hoursOff: number
  /** Paid hours they're here for. */
  hoursHere: number
  /** What they count for in the list they're in: 1, 0.5 or 0. */
  counts: number
}
export interface DayHeadcount {
  team: DayPerson[]
  onLeave: DayPerson[]
  offToday: DayPerson[]
  here: DayPerson[]
  /** In `here`, with no shift (or one that's switched off). */
  noShift: DayPerson[]
  /** `labor` is `headcount` in hours, exact instead of to the half. */
  totals: { team: number; onLeave: number; hoursOff: number; headcount: number; labor: number }
}

export const personName = (e: any): string => `${e.last_name}, ${e.first_name}`

/** Someone's time off as the hours they're out. */
export const absencesOf = (rows: any[] | undefined): PtoDescription[] =>
  (rows ?? []).map(describePto).filter((d): d is PtoDescription => d != null)

export function dayHeadcount(day: {
  employees: any[]
  shiftOf: (employeeId: string) => any | null
  timeOff: Record<string, any[]>
  /** The site works that day. */
  open: boolean
  hasAssignment: (employeeId: string) => boolean
}): DayHeadcount {
  const out: DayHeadcount = { team: [], onLeave: [], offToday: [], here: [], noShift: [], totals: { team: 0, onLeave: 0, hoursOff: 0, headcount: 0, labor: 0 } }
  for (const e of day.employees) {
    const shift = day.shiftOf(e.id)
    const rows = day.timeOff[e.id] ?? []
    const absences = absencesOf(rows)
    // No shift set: a full-time day, like the time-off limits count it.
    const paid = paidMinutesFullDay(shift) / 60
    const hoursOff = Math.min(paid, rows.reduce((sum, r) => sum + (r.pto_type === 'leave' ? 0 : hoursForPtoDay(r.pto_type, r.start_time, r.end_time, shift)), 0))
    const person: DayPerson = {
      id: e.id, name: personName(e), shiftId: shift?.id ?? null, shiftName: shift?.name ?? 'No shift',
      note: '', hoursOff: 0, hoursHere: 0, counts: asPeople(paid),
    }
    out.team.push(person)
    if (rows.some((r) => r.pto_type === 'leave')) {
      out.onLeave.push({ ...person, note: 'Leave of absence' })
    } else if (absences.some((d) => d.allDay) || (shift && absences.length && !workableSlots(shift, rows)?.free.includes(1))) {
      out.offToday.push({ ...person, note: ptoTypeLabel(rows[0]?.pto_type), hoursOff })
    } else if (!day.open && !day.hasAssignment(e.id)) {
      out.offToday.push({ ...person, note: 'Not a working day' })
    } else {
      const here = {
        ...person, hoursOff, hoursHere: paid - hoursOff, counts: asPeople(paid - hoursOff),
        note: absences.map((d) => (d.label === 'OFF' ? `off ${d.timeText}` : `${d.label.toLowerCase()} ${d.timeText}`)).join(', '),
      }
      out.here.push(here)
      if (!shift) out.noShift.push(here)
    }
  }
  const sum = (list: DayPerson[], of: 'counts' | 'hoursOff' | 'hoursHere') => Math.round(list.reduce((s, p) => s + p[of], 0) * 100) / 100
  out.totals = {
    team: sum(out.team, 'counts'), onLeave: sum(out.onLeave, 'counts'), headcount: sum(out.here, 'counts'),
    hoursOff: sum([...out.offToday, ...out.here], 'hoursOff'), labor: sum(out.here, 'hoursHere'),
  }
  return out
}

const SLOT = 15
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

/**
 * Where someone should be at this minute of the day, from their shift (a swap already in it)
 * and their time off. `in`: here. `before`: their shift hasn't started. `out`: off now and due
 * back or due in later today. `gone`: done for the day, because the shift is over or they
 * left early.
 */
export type Presence = 'in' | 'before' | 'out' | 'gone'
export function presenceAt(shift: any, absences: PtoDescription[], nowMin: number): Presence {
  if (!shift?.start_time || !shift?.end_time) return 'gone'
  const start = minutes(shift.start_time), end = minutes(shift.end_time)
  const overnight = end <= start
  // Between the end and the start of a night shift, it's the coming one that counts.
  if (overnight ? nowMin >= end && nowMin < start : nowMin < start) return 'before'
  if (!overnight && nowMin >= end) return 'gone'
  let back = nowMin
  for (let a; (a = absences.find((d) => d.startMin <= back && back < d.endMin));) back = a.endMin
  if (back === nowMin) return 'in'
  return back >= (overnight ? 1440 : end) ? 'gone' : 'out'
}
/** Inside their shift at this minute, and not off then. */
export const inBuilding = (shift: any, absences: PtoDescription[], nowMin: number): boolean => presenceAt(shift, absences, nowMin) === 'in'

/** "Lunch" or "Break", and when it ends, if the shift is on one at this minute. */
export function pauseAt(shift: any, min: number): { name: string; until: number } | null {
  for (const [name, from, to] of [['Lunch', shift?.lunch_start, shift?.lunch_end], ['Break', shift?.break_1_start, shift?.break_1_end], ['Break', shift?.break_2_start, shift?.break_2_end]]) {
    if (from && to && minutes(from) <= min && min < minutes(to)) return { name, until: minutes(to) }
  }
  return null
}

/** What someone is on at a minute of the day, from the grid's slots: "Conveyor until 2:45 PM" needs both. */
export function assignmentAt(slots: Record<string, any> | undefined, min: number): { job: string; until: number } | null {
  const at = (m: number) => slots?.[`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`]?.assignment || ''
  let m = Math.floor(min / SLOT) * SLOT
  const job = at(m)
  if (!job) return null
  while (m < 1440 && at(m) === job) m += SLOT
  return { job, until: m }
}
