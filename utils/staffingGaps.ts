/**
 * When the people in can't meet the Staffing Targets (docs/STAFFING-OUTLOOK.md).
 *
 * For every 15 minutes: how many people the targets ask for, how many are in, and how many
 * places nobody can fill. It is the best anyone could do with those people, not one
 * schedule: a place counts as short only when no way of sharing out the people in, by what
 * they're trained on, would fill it. So the outlook never blames a day on how a schedule
 * happened to be built.
 *
 * Pure: no database, no dates. Who is in, on which shift, trained on what and for which
 * hours is read by the builder's own prepare(), so the two can't disagree about a person.
 *
 *  - Breaks and lunch don't count: somebody on a break is in. Leaving out every shift's
 *    break for the whole floor, as the builder does, hid real gaps at a shift change.
 *  - Somebody required on one job can only fill that job then (a team lead required on TL
 *    all day fills no other place).
 */
import { prepare, type PrepareInput } from './scheduleEngineV2/prepare'
import { SLOTS_PER_DAY } from './scheduleEngineV2/types'

export interface SlotJob {
  id: string
  name: string
  need: number
  /** People in then who could do it. */
  trained: number
}
export interface Slot {
  /** What the targets ask for, every job added up. */
  need: number
  /** People in who can fill any of those places. */
  in: number
  /** Places nobody can fill. */
  short: number
  jobs: SlotJob[]
}
/** A job with fewer trained people in than it needs, or jobs that need more between them than are trained on any of them. */
export interface TrainedShort {
  jobs: string[]
  need: number
  trained: number
}
/** A stretch the targets can't be met. `from` and `to` are 15-minute slots of the day; the numbers are at its worst moment. */
export interface Gap {
  from: number
  to: number
  short: number
  at: number
  need: number
  in: number
  trained: TrainedShort[]
}

type Input = Omit<PrepareInput, 'swappedShiftByEmployee'> & { swappedShiftByEmployee?: Record<string, string | null> }

const EMPTY: Slot = { need: 0, in: 0, short: 0, jobs: [] }
const NO_BREAKS = { lunch_start: null, lunch_end: null, break_1_start: null, break_1_end: null, break_2_start: null, break_2_end: null }

/** The day, 15 minutes at a time. */
export function daySlots(input: Input): Slot[] {
  const { employees, functions, requiredPins } = prepare({ ...input, shifts: input.shifts.map((s: any) => ({ ...s, ...NO_BREAKS })) })
  /** "Meter 1" to "Meter 9" are said as one job, Meter: training on it covers them all (prepare's expandFanOut). */
  const saidAs = (f: { id: string; name: string }) => {
    const parent = /^(.+) \d+$/.exec(f.name)?.[1]
    return input.jobFunctions.find((j: any) => parent && j.name === parent) ?? f
  }
  const slots: Slot[] = []
  let last = { key: '', slot: EMPTY }
  for (let s = 0; s < SLOTS_PER_DAY; s++) {
    const jobs = functions.filter((f) => (f.demand[s] ?? 0) > 0)
    if (!jobs.length) { slots.push(EMPTY); continue }
    /** For everyone who can fill a place now, which of `jobs` they could do. */
    const can: number[][] = []
    for (const e of employees) {
      if (e.free[s] !== 1) continue
      const pin = requiredPins.find((p) => p.employeeId === e.id && s >= p.startSlot && s < p.endSlot && e.trained.has(p.functionId))
      const mine = jobs.flatMap((j, i) => (pin ? j.id === pin.functionId : e.trained.has(j.id)) ? [i] : [])
      if (mine.length) can.push(mine)
    }
    const need = jobs.map((j) => j.demand[s] ?? 0)
    const key = JSON.stringify([jobs.map((j) => j.id), need, can])
    if (key !== last.key) {
      const total = need.reduce((a, b) => a + b, 0)
      last = {
        key,
        slot: {
          need: total,
          in: can.length,
          short: total - placed(can, need),
          jobs: said(jobs.map(saidAs), need, can),
        },
      }
    }
    slots.push(last.slot)
  }
  return slots
}

/** Each job as it's said: what it needs, and how many people in could do it. */
function said(jobs: { id: string; name: string }[], need: number[], can: number[][]): SlotJob[] {
  return [...new Set(jobs.map((j) => j.id))].map((id) => ({
    id,
    name: jobs.find((j) => j.id === id)!.name,
    need: need.reduce((sum, n, i) => (jobs[i]!.id === id ? sum + n : sum), 0),
    trained: can.filter((c) => c.some((i) => jobs[i]!.id === id)).length,
  }))
}

/** The most places these people can fill: each fills one, among the jobs they can do. */
function placed(can: number[][], need: number[]): number {
  const on: number[][] = need.map(() => [])
  /** Find `person` a place, moving others along if that makes room. */
  const seat = (person: number, tried: Set<number>): boolean => {
    for (const job of can[person]!) {
      if (tried.has(job)) continue
      tried.add(job)
      if (on[job]!.length < need[job]!) { on[job]!.push(person); return true }
      for (let i = 0; i < on[job]!.length; i++) {
        if (seat(on[job]![i]!, tried)) { on[job]![i] = person; return true }
      }
    }
    return false
  }
  let n = 0
  for (let p = 0; p < can.length; p++) if (seat(p, new Set())) n++
  return n
}

/** Every stretch the targets can't be met, in order. */
export function gapsOf(slots: Slot[]): Gap[] {
  const gaps: Gap[] = []
  for (let s = 0; s < slots.length; s++) {
    if (!slots[s]!.short) continue
    const from = s
    let at = s
    while (s < slots.length && slots[s]!.short) { if (slots[s]!.short > slots[at]!.short) at = s; s++ }
    const { short, need, in: here } = slots[at]!
    gaps.push({ from, to: s, short, at, need, in: here, trained: trainedShort(slots.slice(from, s)) })
  }
  return gaps
}

/** The jobs a stretch can't fill for want of trained people, each at its worst. */
function trainedShort(slots: Slot[]): TrainedShort[] {
  const worst = new Map<string, TrainedShort>()
  let together: TrainedShort | null = null
  for (const slot of slots) {
    const lacking = slot.jobs.filter((j) => j.trained < j.need)
    for (const j of lacking) {
      const was = worst.get(j.id)
      if (!was || j.need - j.trained > was.need - was.trained) worst.set(j.id, { jobs: [j.name], need: j.need, trained: j.trained })
    }
    // Enough people in, and enough trained on each job, yet short: the same few people are
    // the only ones trained on two or more of them.
    if (slot.in >= slot.need && slot.short && !lacking.length) together ??= { jobs: [], need: slot.need, trained: slot.need - slot.short }
  }
  return [...worst.values(), ...(together ? [together] : [])]
}
