/**
 * When a day is short, and of what: the people each job still needs, every 15 minutes, for
 * the preview on Create Schedule. Counted from what's on the schedule, so a built day and a
 * copied one read the same. For a built day it adds up to the builder's own gaps
 * (tests/short-times.test.mjs).
 */
import type { EngineFunction } from './scheduleEngineV2/types'
import { SLOT_MINUTES, SLOTS_PER_DAY } from './scheduleEngineV2/types'
import { clockText } from './clockText'

export interface ShortTime {
  /** Minutes past midnight. */
  from: number
  to: number
  /** People missing, all jobs together. */
  people: number
  /** Most missing first. */
  jobs: { name: string; people: number }[]
}

/** "Meter 3" is said as Meter: its target was set there (expandFanOut in prepare.ts). */
const jobName = (name: string) => name.replace(/^(Meter) \d+$/, '$1')

export function shortTimes(
  functions: Pick<EngineFunction, 'id' | 'name' | 'demand' | 'mustCover'>[],
  rows: { job_function_id: string; start_time: string; end_time: string }[]
): ShortTime[] {
  const slot = (t: string) => (Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))) / SLOT_MINUTES
  const spans = rows.map((r) => ({ job: r.job_function_id, from: slot(r.start_time), to: slot(r.end_time) }))
  const out: ShortTime[] = []
  let same = ''
  for (let s = 0; s < SLOTS_PER_DAY; s++) {
    const missing = new Map<string, number>()
    for (const fn of functions) {
      if (!fn.mustCover[s] || !fn.demand[s]) continue
      const there = spans.filter((r) => r.job === fn.id && r.from <= s && r.to > s).length
      const n = fn.demand[s]! - there
      if (n > 0) missing.set(jobName(fn.name), (missing.get(jobName(fn.name)) ?? 0) + n)
    }
    if (!missing.size) { same = ''; continue }
    const jobs = [...missing].map(([name, people]) => ({ name, people })).sort((a, b) => b.people - a.people || (a.name < b.name ? -1 : 1))
    const key = JSON.stringify(jobs)
    if (key === same) out[out.length - 1]!.to += SLOT_MINUTES
    else out.push({ from: s * SLOT_MINUTES, to: (s + 1) * SLOT_MINUTES, people: jobs.reduce((n, j) => n + j.people, 0), jobs })
    same = key
  }
  return out
}

/** How many of the worst moments the one line names. */
const NAMED = 2

/** "Up to 9 people short at 11 AM, and 7 at 4:30 PM". '' when nothing is short. */
export function shortLine(times: ShortTime[]): string {
  // Stretches that touch are one: only its worst moment is worth naming.
  const peaks: ShortTime[] = []
  times.forEach((t, i) => {
    const last = peaks[peaks.length - 1]
    if (last && times[i - 1]!.to === t.from) { if (t.people > last.people) peaks[peaks.length - 1] = t }
    else peaks.push(t)
  })
  const worst = [...peaks].sort((a, b) => b.people - a.people || a.from - b.from).slice(0, NAMED)
  if (!worst.length) return ''
  const [first, second] = worst
  return `Up to ${first!.people} ${first!.people === 1 ? 'person' : 'people'} short at ${clockText(first!.from)}${second ? `, and ${second.people} at ${clockText(second.from)}` : ''}`
}
