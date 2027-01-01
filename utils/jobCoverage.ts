/**
 * The new Schedule page's By job view: how many people are on each job, hour by hour, beside
 * what the Staffing Targets ask for. docs/SCHEDULE-PAGE.md
 *
 * The targets are read by the builder's own prepare(), so this view and the builder agree on
 * what short means: only while somebody's shift runs, and never for a break or lunch of any
 * shift. An hour counts at its thinnest moment, so one that is short for 15 minutes is short.
 * Someone off then isn't on the job, whatever the grid still holds under their time off.
 */
import { absencesOf, personName } from './dayHeadcount'
import { formatTimeOfDay } from './ptoDisplay'
import { prepare } from './scheduleEngineV2/prepare'
import { slotToTime } from './scheduleEngineV2/slots'
import { SLOTS_PER_DAY } from './scheduleEngineV2/types'

const SLOTS_PER_HOUR = 4
const SLOT_MIN = 15

/** `need` is null where nobody asks for anyone. */
export interface JobHour { on: number; need: number | null; short: boolean }
/** One stretch somebody is on the job. `job` is said only inside a group: "Meter 3". */
export interface JobStretch { id: string; name: string; job: string; from: number; to: number }
export interface JobRow {
  id: string
  name: string
  color: string
  hours: JobHour[]
  /** "10 AM to 12 PM", for each stretch of short hours. */
  shortAt: string[]
  people: JobStretch[]
  /** "Meter 3, 9 AM to 10 AM": one numbered station with two people on it. */
  doubled: string[]
}
export interface JobCoverage { hours: string[]; rows: JobRow[] }

/** "8 AM", "8:45 AM". */
export const clock = (min: number): string => formatTimeOfDay(min).replace(':00', '')
const span = (fromSlot: number, toSlot: number) => `${clock(fromSlot * SLOT_MIN)} to ${clock(toSlot * SLOT_MIN)}`

/** The stretches where `is` holds, as [from, to). */
function stretches(length: number, is: (i: number) => boolean): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < length; i++) {
    if (!is(i)) continue
    const from = i
    while (i < length && is(i)) i++
    out.push([from, i])
  }
  return out
}

export function jobCoverage(day: {
  employees: any[]
  jobFunctions: any[]
  shifts: any[]
  staffingTargets: any[]
  /** The grid: employee → "HH:MM" → { assignment }. */
  slots: Record<string, any>
  timeOff: Record<string, any[]>
}): JobCoverage {
  const { functions } = prepare({
    employees: [], jobFunctions: day.jobFunctions, shifts: day.shifts, training: {},
    staffingTargets: day.staffingTargets, preferredAssignments: {}, ptoByEmployee: {},
  })
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const timed = day.shifts.filter((s) => s?.start_time && s?.end_time)
  if (!timed.length) return { hours: [], rows: [] }
  const firstHour = Math.floor(Math.min(...timed.map((s) => minutes(s.start_time))) / 60)
  const lastHour = Math.ceil(Math.max(...timed.map((s) => minutes(s.end_time))) / 60)
  const counts = functions[0]?.mustCover

  /** "Meter 3" is a row of Meter's when there is a Meter; every other job is its own. */
  const rowOf = (job: any) => {
    const parent = /^(.+) \d+$/.exec(job.name)?.[1]
    return day.jobFunctions.find((j) => parent && j.name === parent) ?? job
  }
  const byName = new Map(day.jobFunctions.map((j) => [j.name, j]))

  const people: (JobStretch & { row: string })[] = []
  for (const e of day.employees) {
    const grid = day.slots[e.id]
    if (!grid) continue
    const away = absencesOf(day.timeOff[e.id])
    const jobAt = Array.from({ length: SLOTS_PER_DAY }, (_, s) => {
      const from = s * SLOT_MIN
      return away.some((d) => from + SLOT_MIN > d.startMin && from < d.endMin) ? '' : grid[slotToTime(s)]?.assignment || ''
    })
    for (const name of new Set(jobAt.filter(Boolean))) {
      const job = byName.get(name)
      if (!job) continue
      for (const [from, to] of stretches(SLOTS_PER_DAY, (s) => jobAt[s] === name)) people.push({ id: e.id, name: personName(e), job: name, from, to, row: rowOf(job).id })
    }
  }

  const rows: JobRow[] = []
  for (const job of day.jobFunctions.filter((j) => rowOf(j) === j)) {
    const mine = people.filter((p) => p.row === job.id).sort((a, b) => a.from - b.from || a.name.localeCompare(b.name))
    const wanted = functions.filter((f) => f.id === job.id || rowOf(f).id === job.id)
    const need = (s: number) => wanted.reduce((sum, f) => sum + (f.demand[s] ?? 0), 0)
    const on = (s: number) => mine.filter((p) => p.from <= s && s < p.to).length
    const hours: JobHour[] = []
    for (let h = firstHour; h < lastHour; h++) {
      const slots = Array.from({ length: SLOTS_PER_HOUR }, (_, i) => h * SLOTS_PER_HOUR + i)
      const asked = slots.filter((s) => need(s) > 0)
      if (!asked.length) { hours.push({ on: Math.max(...slots.map(on)), need: null, short: false }); continue }
      const counted = asked.filter((s) => counts?.[s] === 1)
      const at = Math.min(...(counted.length ? counted : asked).map(on)), wants = need(asked[0]!)
      hours.push({ on: at, need: wants, short: counted.length > 0 && at < wants })
    }
    if (!mine.length && hours.every((h) => h.need === null)) continue
    const numbered = [...new Set(mine.map((p) => p.job))].filter((name) => name !== job.name)
    rows.push({
      id: job.id, name: job.is_active === false ? `${job.name} (inactive)` : job.name, color: job.color_code || '#9ca3af', hours, people: mine,
      shortAt: stretches(hours.length, (i) => hours[i]!.short).map(([a, b]) => span((firstHour + a) * SLOTS_PER_HOUR, (firstHour + b) * SLOTS_PER_HOUR)),
      doubled: numbered.flatMap((name) => stretches(SLOTS_PER_DAY, (s) => mine.filter((p) => p.job === name && p.from <= s && s < p.to).length > 1).map(([a, b]) => `${name}, ${span(a, b)}`)),
    })
  }
  return { hours: Array.from({ length: lastHour - firstHour }, (_, i) => clock((firstHour + i) * 60)), rows }
}
