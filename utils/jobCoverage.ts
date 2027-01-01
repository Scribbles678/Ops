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
import { clockRange, clockText } from './clockText'
import { prepare } from './scheduleEngineV2/prepare'
import { slotToTime } from './scheduleEngineV2/slots'
import { SLOTS_PER_DAY } from './scheduleEngineV2/types'

const SLOTS_PER_HOUR = 4
const SLOT_MIN = 15

/** `need` is null where nobody asks for anyone. */
export interface JobHour { on: number; need: number | null; short: boolean }
/** One stretch somebody is on the job, in 15-minute slots of the day. `job` is said only inside a group: "Meter 3". */
export interface JobStretch { id: string; name: string; job: string; from: number; to: number }
export interface JobRow {
  id: string
  name: string
  color: string
  hours: JobHour[]
  /** "4:30 to 6 PM", to the quarter hour. One stretch runs on through a break that isn't judged. */
  shortAt: string[]
  /** The same as blocks: a new one where the numbers change. */
  gaps: { from: number; to: number; on: number; need: number }[]
  /** Every 15 minutes of the day. `need` 0: nobody asks for anyone. `judged` false: some shift is on a break or lunch. */
  slots: { on: number; need: number; judged: boolean }[]
  people: JobStretch[]
  /** Meter 1, Meter 2…: who is on each, all day. Empty for every other job. */
  stations: { name: string; blocks: StationBlock[] }[]
  /** "Meter 3, 9 to 10 AM": one numbered station with two people on it. */
  doubled: string[]
}
export interface StationBlock { from: number; to: number; names: string[] }
export interface JobCoverage {
  hours: string[]
  /** The slot `hours` starts at. */
  start: number
  rows: JobRow[]
  /** Every job there is to look at, with a row this day or not. */
  jobs: { id: string; name: string; color: string }[]
}

const span = (fromSlot: number, toSlot: number) => clockRange(fromSlot * SLOT_MIN, toSlot * SLOT_MIN)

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

/** One station's day, cut wherever who is on it changes, so two people at once are one block with two names. */
function stationBlocks(people: JobStretch[]): StationBlock[] {
  const cuts = [...new Set(people.flatMap((p) => [p.from, p.to]))].sort((a, b) => a - b)
  return cuts.slice(0, -1).map((from, i) => ({ from, to: cuts[i + 1]!, names: people.filter((p) => p.from <= from && from < p.to).map((p) => p.name) })).filter((b) => b.names.length)
}

export function jobCoverage(day: {
  employees: any[]
  jobFunctions: any[]
  shifts: any[]
  staffingTargets: any[]
  /** The grid: employee → "HH:MM" → { assignment }. */
  slots: Record<string, any>
  timeOff: Record<string, any[]>
  /** Someone's breaks and lunch, in slots: a block drawn over one doesn't put them on the job then. */
  pausesOf?: (employeeId: string) => { from: number; to: number }[]
  /** Job id → its daily Target Hours. A job with some has a row even with nobody on it. */
  targetHours?: Record<string, number>
}): JobCoverage {
  const { functions } = prepare({
    employees: [], jobFunctions: day.jobFunctions, shifts: day.shifts, training: {},
    staffingTargets: day.staffingTargets, preferredAssignments: {}, ptoByEmployee: {},
  })
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const timed = day.shifts.filter((s) => s?.start_time && s?.end_time)
  if (!timed.length) return { hours: [], start: 0, rows: [], jobs: [] }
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
    const away = absencesOf(day.timeOff[e.id]), pauses = day.pausesOf?.(e.id) ?? []
    const jobAt = Array.from({ length: SLOTS_PER_DAY }, (_, s) => {
      const from = s * SLOT_MIN
      return away.some((d) => from + SLOT_MIN > d.startMin && from < d.endMin) || pauses.some((p) => p.from <= s && s < p.to) ? '' : grid[slotToTime(s)]?.assignment || ''
    })
    for (const name of new Set(jobAt.filter(Boolean))) {
      const job = byName.get(name)
      if (!job) continue
      for (const [from, to] of stretches(SLOTS_PER_DAY, (s) => jobAt[s] === name)) people.push({ id: e.id, name: personName(e), job: name, from, to, row: rowOf(job).id })
    }
  }

  const rows: JobRow[] = [], jobs: JobCoverage['jobs'] = []
  for (const job of day.jobFunctions.filter((j) => rowOf(j) === j)) {
    const name = job.is_active === false ? `${job.name} (inactive)` : job.name, color = job.color_code || '#9ca3af'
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
    const slots = Array.from({ length: SLOTS_PER_DAY }, (_, s) => ({ on: on(s), need: need(s), judged: counts?.[s] === 1 }))
    const short = stretches(SLOTS_PER_DAY, (s) => slots[s]!.judged && slots[s]!.on < slots[s]!.need)
    /** Nothing between the two but time nobody is judged on. */
    const runsOn = (a: number, b: number) => slots.slice(a, b).every((x) => !x.judged && x.need > 0)
    const gaps: JobRow['gaps'] = [], shortAt: [number, number][] = []
    for (const [from, to] of short) {
      const before = shortAt[shortAt.length - 1]
      if (before && runsOn(before[1], from)) before[1] = to
      else shortAt.push([from, to])
      for (let s = from; s < to; s++) {
        const last = gaps[gaps.length - 1], x = slots[s]!
        if (last && last.on === x.on && last.need === x.need && runsOn(last.to, s)) last.to = s + 1
        else gaps.push({ from: s, to: s + 1, on: x.on, need: x.need })
      }
    }
    if (mine.length || job.is_active !== false) jobs.push({ id: job.id, name, color })
    if (!mine.length && hours.every((h) => h.need === null) && !day.targetHours?.[job.id]) continue
    const numbered = [...new Set(mine.map((p) => p.job))].filter((n) => n !== job.name)
    const all = [...new Set([...day.jobFunctions.filter((j) => j !== job && j.is_active !== false && rowOf(j) === job).map((j) => j.name), ...numbered])]
    const stationNames = all.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    // Somebody on plain "Meter", with no number, still has a line.
    if (all.length && mine.some((p) => p.job === job.name)) stationNames.push(job.name)
    rows.push({
      id: job.id, name, color, hours, people: mine,
      stations: stationNames.map((n) => ({ name: n, blocks: stationBlocks(mine.filter((p) => p.job === n)) })),
      shortAt: shortAt.map(([a, b]) => span(a, b)), gaps, slots,
      doubled: numbered.flatMap((n) => stretches(SLOTS_PER_DAY, (s) => mine.filter((p) => p.job === n && p.from <= s && s < p.to).length > 1).map(([a, b]) => `${n}, ${span(a, b)}`)),
    })
  }
  return { hours: Array.from({ length: lastHour - firstHour }, (_, i) => clockText((firstHour + i) * 60)), start: firstHour * SLOTS_PER_HOUR, rows, jobs }
}
