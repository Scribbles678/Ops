/**
 * What the display board shows, worked out apart from the page (pages/display.vue) so
 * tests/board.test.mjs can check it: who is under which shift, and the boxes on their line.
 */
import { describePto, formatTimeOfDay, ptoTimeToMinutes, subtractPto } from './ptoDisplay'

/** One answer from the server, all of it for the same day. */
export interface BoardDay {
  shifts: any[]
  employees: any[]
  assignments: any[]
  pto: any[]
  swaps: any[]
}
export interface BoardBox {
  key: string
  name: string
  /** The job's color; null for time away. */
  color: string | null
  time: string
  /** Minutes past midnight. */
  start: number
  end: number
}
export interface BoardPerson { id: string; name: string; boxes: BoardBox[] }
export interface BoardShift {
  id: string
  name: string
  people: BoardPerson[]
  /** In today, with nothing to do yet. */
  waiting: string[]
}

/** "8:00 to 9:45": the clock at the top says morning or afternoon. */
const plain = (min: number) => formatTimeOfDay(min).replace(/ [AP]M$/, '')
export const boxTime = (start: number, end: number): string => `${plain(start)} to ${plain(end)}`

const AWAY: Record<string, string> = { OFF: 'Off', LEAVES: 'Leaves', ARRIVES: 'Arrives' }
/** By person. Map.groupBy and findLast do this, but the iPad on the wall may be too old for them. */
const perPerson = (rows: any[]) => {
  const out = new Map<string, any[]>()
  for (const r of rows) out.set(r.employee_id, [...(out.get(r.employee_id) ?? []), r])
  return out
}
const named = (e: any) => `${e.last_name}, ${e.first_name}`

/** One person's jobs: the same row twice counts once, and a job that carries straight on is one box. */
const jobsOf = (rows: any[]) => {
  const out: { id: string; job: any; start: number; end: number }[] = []
  for (const a of rows) {
    const start = ptoTimeToMinutes(a.start_time), end = ptoTimeToMinutes(a.end_time)
    if (start === null || end === null) continue
    out.push({ id: a.job_function_id, job: a.job_function, start, end })
  }
  out.sort((a, b) => a.start - b.start || a.end - b.end)
  const joined: typeof out = []
  for (const b of out) {
    const before = joined.filter((x) => x.id === b.id).pop()
    if (before && b.start <= before.end) before.end = Math.max(before.end, b.end)
    else joined.push(b)
  }
  return joined
}

/** The shifts that have someone in them today, earliest first, people by name. */
export function boardShifts(day: BoardDay): BoardShift[] {
  const rowsOf = perPerson(day.assignments)
  const awayOf = perPerson(day.pto)
  const swapOf = new Map(day.swaps.map((s) => [s.employee_id, s.swapped_shift_id]))

  const shifts: BoardShift[] = [...day.shifts]
    .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)) || String(a.name).localeCompare(String(b.name)))
    .map((s) => ({ id: s.id, name: s.name, people: [], waiting: [] }))
  const byId = new Map(shifts.map((s) => [s.id, s]))
  // Work that somebody with no shift, or a switched-off one, has today still shows.
  const none: BoardShift = { id: 'none', name: 'No shift', people: [], waiting: [] }

  const everyone = [...day.employees].sort((a, b) => named(a).localeCompare(named(b)))
  for (const e of everyone) {
    const away = (awayOf.get(e.id) ?? []).map(describePto).filter((d) => d !== null)
    if (away.some((d) => d.allDay)) continue

    // Not matched against the row's own shift: somebody swapped today is listed under the new
    // shift while a schedule built earlier still carries the old one.
    const boxes: BoardBox[] = jobsOf(rowsOf.get(e.id) ?? []).flatMap((j) =>
      // Time away trims a job, it doesn't drop it: the rest of it is still being worked.
      subtractPto(j.start, j.end, away).map((p) => ({
        key: `${j.id}-${p.start}`, name: j.job?.name ?? 'Job', color: j.job?.color_code ?? '#94A3B8', time: boxTime(p.start, p.end), start: p.start, end: p.end,
      })))
    const shift = byId.get(swapOf.get(e.id) ?? e.shift_id)
    if (!boxes.length) { shift?.waiting.push(named(e)); continue }

    for (const d of away) {
      boxes.push({ key: `away-${d.startMin}`, name: AWAY[d.label] ?? d.label, color: null, time: d.label === 'OFF' ? boxTime(d.startMin, d.endMin) : d.timeText, start: d.startMin, end: d.endMin })
    }
    boxes.sort((a, b) => a.start - b.start)
    ;(shift ?? none).people.push({ id: e.id, name: named(e), boxes })
  }
  return [...shifts, none].filter((s) => s.people.length || s.waiting.length)
}

/** Where a box is in the day. */
export const boxWhen = (b: Pick<BoardBox, 'start' | 'end'>, now: number): 'past' | 'now' | 'later' => (now >= b.end ? 'past' : now >= b.start ? 'now' : 'later')
