/**
 * Who is on the team, off and here on one day: the Schedule page's cards, the counts on its
 * shifts, the attendance lists and the printout all come from here, so they can't disagree.
 * docs/SCHEDULE-PAGE.md
 *
 *   team − on leave − off all day = headcount, always.
 *
 * Somebody off for part of the day is here. Somebody with no shift is here too (nothing says
 * otherwise) and is listed apart, because the schedule has no row for them. On a day the
 * site doesn't work, only people with something on the schedule are here.
 */
import { describePto, ptoTypeLabel, type PtoDescription } from './ptoDisplay'
import { workableSlots, type WorkableSlots } from './workableSlots'

export interface DayPerson {
  id: string
  name: string
  shiftId: string | null
  shiftName: string
  /** Why they're off or away, or the part of the day they're off; '' when here all day. */
  note: string
}
export interface DayHeadcount {
  team: DayPerson[]
  onLeave: DayPerson[]
  offToday: DayPerson[]
  here: DayPerson[]
  /** In `here`, with no shift (or one that's switched off). */
  noShift: DayPerson[]
  /** Working time of everyone here with a shift: what's left after breaks and time off. */
  shapes: Record<string, WorkableSlots>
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
  const out: DayHeadcount = { team: [], onLeave: [], offToday: [], here: [], noShift: [], shapes: {} }
  for (const e of day.employees) {
    const shift = day.shiftOf(e.id)
    const rows = day.timeOff[e.id] ?? []
    const absences = absencesOf(rows)
    const shape = shift ? workableSlots(shift, rows) : null
    const person: DayPerson = { id: e.id, name: personName(e), shiftId: shift?.id ?? null, shiftName: shift?.name ?? 'No shift', note: '' }
    out.team.push(person)
    const typeOf = (r: any) => (r ? ptoTypeLabel(r.pto_type) : '')
    if (rows.some((r) => r.pto_type === 'leave')) {
      out.onLeave.push({ ...person, note: 'Leave of absence' })
    } else if (absences.some((d) => d.allDay) || (shape && absences.length && !shape.free.includes(1))) {
      out.offToday.push({ ...person, note: typeOf(rows[0]) })
    } else if (!day.open && !day.hasAssignment(e.id)) {
      out.offToday.push({ ...person, note: 'Not a working day' })
    } else {
      const here = { ...person, note: absences.map((d) => (d.label === 'OFF' ? `off ${d.timeText}` : `${d.label.toLowerCase()} ${d.timeText}`)).join(', ') }
      out.here.push(here)
      if (shape) out.shapes[e.id] = shape
      else out.noShift.push(here)
    }
  }
  return out
}

const SLOT = 15
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

/** Inside their shift at this minute, and not off then: who a fire drill has to find. */
export function inBuilding(shift: any, absences: PtoDescription[], nowMin: number): boolean {
  if (!shift?.start_time || !shift?.end_time) return false
  const start = minutes(shift.start_time)
  let end = minutes(shift.end_time)
  let now = nowMin
  if (end <= start) { end += 1440; if (now < start) now += 1440 }
  return now >= start && now < end && !absences.some((d) => d.startMin <= nowMin && nowMin < d.endMin)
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
