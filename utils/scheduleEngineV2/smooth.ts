/**
 * The smoothing pass: rework WHO does what, after the coverage fill and the surplus
 * deployment have placed everybody (engine.ts, phases D and F).
 *
 * Why it exists: the fill places one person at a time, one job at a time, and cuts every
 * block where a target changes. It never looks back. So somebody could go
 * Projects > EM9 > Projects in one day, or sit on one job from start to finish, and a job
 * could run short while a person trained for it was spare on a job that was already full.
 *
 * What it does: looks for the change to one person's day, or to two people's days together,
 * that makes the whole schedule better by the most, makes it, and repeats until there is none.
 *   - move: one person takes another job for a while. If that leaves their old job short, one
 *     other person may step into it.
 *   - trade: two people swap everything they do between two times, such as after lunch.
 * Then it tries to untangle what is left (see below).
 *
 * What "better" means, in this order. There are no settings behind it (staffing priorities
 * went in Dec 2026): what the floor needs is said in the targets grid.
 *   1. The targets: as few people short as can be, added over all jobs.
 *   2. When some job must go short: never leave one with nobody on it, and staff a job fully
 *      in the hour its target goes up, because that is when its work arrives.
 *   3. The day a person likes: two jobs, half and half, changing at lunch or a break. Between
 *      breaks people move only when 1 or 2 needs it.
 *   4. Between days that are otherwise as good: not the jobs they have just been doing.
 *
 * Required assignments are never touched. Deterministic: whole-number scores, no randomness,
 * no clock.
 */
import {
  ENGINE_MIN_BLOCK_MINUTES,
  SLOTS_PER_DAY,
  SLOT_MINUTES,
  type EngineAssignment,
  type EngineEmployee,
  type EngineFunction,
} from './types'

/**
 * The prices. Whole numbers, so sums are exact and a build can never turn on a rounding
 * error. A slot is 15 minutes. The first four each outweigh everything below them; the rest
 * are weighed against each other. At 80 a slot for a job that has closed, somebody with half
 * an hour left finishes where they are, and somebody with longer goes to a job that is running.
 */
export const SMOOTHING = {
  /** Per person-slot over a job's "max people at once". */
  overCap: 1e10,
  /** Per person-slot short. */
  short: 1e7,
  /** Per slot a job has nobody on it. */
  empty: 1e5,
  /** Per person-slot short in the hour a job's target goes up. */
  newWork: 1e4,
  /** A person changes job in the middle of a stretch, not at a break or lunch. */
  midStretch: 200,
  /** Per slot one job takes beyond HALF_SHARE of a full day. */
  sameJob: 20,
  /** A person changes job at all. */
  change: 10,
  /** Times the square of a person's changes: three for one person is worse than one for three. */
  manyChanges: 4,
  /** Sent back to a job they had left. */
  sentBack: 40,
  /** Each different job beyond two in a day. */
  extraJob: 20,
  /** Per slot a stay on a job falls short of FULL_STAY_SLOTS, on a day with changes. */
  shortStay: 8,
  /** Per person-slot on a job whose target is zero at that hour (Locus after it closes). */
  closedJob: 80,
  /** Per person-slot of a hole during a break or lunch: not a gap, but not worth making for nothing. */
  breakHole: 2,
  /** Reward per spare person-slot on a "send spare people here first" job. */
  overflow: 12,
  /** Reward per slot on a preferred job. */
  preferred: 1,
  /**
   * Per slot on a job that was all somebody did lately; half of it, half as much. Small on
   * purpose: the longest stretch between breaks comes to 80, so it can choose which jobs a
   * person gets but never pays for a change in the middle of a stretch.
   */
  recentJob: 8,
}

/**
 * Half a day is up to this share of it: lunch rarely falls in the exact middle (an 8:00 to
 * 16:30 shift works 57% of its day before lunch).
 */
const HALF_SHARE = 0.6
/** Days under six working hours aren't split in two. */
const FULL_DAY_SLOTS = 24
/** A stay of two hours or more is a full one. */
const FULL_STAY_SLOTS = 8
const MIN_BLOCK_SLOTS = ENGINE_MIN_BLOCK_MINUTES / SLOT_MINUTES
const SLOTS_PER_HOUR = 60 / SLOT_MINUTES
/** Safety stop. Real days settle in 5 to 10 rounds. */
const MAX_ROUNDS = 40
/**
 * How many times the untangling may try to keep somebody where they are. A count, not a
 * time limit: the same day must build the same schedule on a slow laptop.
 */
const MAX_UNTANGLE_TRIES = 60
/** "No job" in a person's day, and "nobody" in a change. */
const NONE = -1

export function smoothAssignments(
  employees: EngineEmployee[],
  functions: EngineFunction[],
  assignments: EngineAssignment[],
  preferred: Map<string, Set<string>>,
  options: { untangle?: boolean; recent?: Map<string, Map<string, number>>; prices?: typeof SMOOTHING } = {}
): EngineAssignment[] {
  const w = options.prices ?? SMOOTHING
  const F = functions.length
  const E = employees.length
  const fnIndex = new Map(functions.map((f, i) => [f.id, i]))
  const empIndex = new Map(employees.map((e, i) => [e.id, i]))

  // ---------------------------------------------------------------------------
  // The board: the day cut into pieces at every time anything changes (a target, a break,
  // somebody's block). Nothing differs inside a piece, so changes are made of whole pieces.
  // ---------------------------------------------------------------------------
  const cut = new Uint8Array(SLOTS_PER_DAY + 1)
  cut[0] = cut[SLOTS_PER_DAY] = 1
  for (let s = 1; s < SLOTS_PER_DAY; s++) {
    if (functions.some((f) => f.demand[s] !== f.demand[s - 1] || f.mustCover[s] !== f.mustCover[s - 1])) cut[s] = 1
  }
  // Times worth changing somebody's job at: a target or a break changes, or somebody comes
  // in or goes home (a job can lose its only person in the middle of everyone else's stretch).
  const turningPoint = Uint8Array.from(cut)
  const atWork = employees.map(() => new Uint8Array(SLOTS_PER_DAY))
  for (const a of assignments) {
    cut[a.startSlot] = cut[a.endSlot] = 1
    atWork[empIndex.get(a.employeeId)!]!.fill(1, a.startSlot, a.endSlot)
  }
  for (const w of atWork) for (let s = 1; s < SLOTS_PER_DAY; s++) if (w[s] !== w[s - 1]) turningPoint[s] = 1
  /** First slot of each piece, plus the end of the day. */
  const start: number[] = []
  const pieceAt = new Int16Array(SLOTS_PER_DAY + 1)
  for (let s = 0; s <= SLOTS_PER_DAY; s++) {
    if (cut[s]) start.push(s)
    pieceAt[s] = start.length - 1
  }
  const P = start.length - 1

  /** row[person][piece] = the job they are on, or NONE. */
  const row = employees.map(() => new Int8Array(P).fill(NONE))
  /** 1 where a required assignment holds the person. */
  const locked = employees.map(() => new Uint8Array(P))
  /** count[job][piece] = people on it. */
  const count = functions.map(() => new Int16Array(P))
  for (const a of assignments) {
    const e = empIndex.get(a.employeeId)!
    const f = fnIndex.get(a.functionId)!
    for (let k = pieceAt[a.startSlot]!; k < pieceAt[a.endSlot]!; k++) {
      row[e]![k] = f
      count[f]![k]!++
      if (a.reason === 'required-pin') locked[e]![k] = 1
    }
  }
  /** The first piece a person works, and one past the last. -1 and 0 for nobody's day. */
  const first = row.map((r) => r.findIndex((f) => f !== NONE))
  const last = row.map((r) => { let k = P; while (k > 0 && r[k - 1] === NONE) k--; return k })
  const working = employees.map((_, e) => e).filter((e) => first[e]! >= 0)
  const can = employees.map((e) => functions.map((f) => e.trained.has(f.id)))
  const jobsOf = can.map((c) => functions.map((_, f) => f).filter((f) => c[f]))
  const trainedOn = functions.map((_, f) => working.filter((e) => can[e]![f]))

  // ---------------------------------------------------------------------------
  // The price of a schedule = what every job's headcount costs + what every person's day costs.
  // ---------------------------------------------------------------------------
  const C = E + 2
  /** headcountCost[job, piece, people on it] */
  const headcountCost = new Float64Array(F * P * C)
  for (let f = 0; f < F; f++) {
    const fn = functions[f]!
    for (let k = 0; k < P; k++) {
      const s = start[k]!
      const need = fn.demand[s] ?? 0
      const hourBefore = s < SLOTS_PER_HOUR ? 0 : fn.demand[s - (s % SLOTS_PER_HOUR) - 1] ?? 0
      const perShort = fn.mustCover[s] !== 1 ? w.breakHole : need > hourBefore ? w.short + w.newWork : w.short
      for (let c = 0; c < C; c++) {
        let x = 0
        if (c < need) x += (need - c) * perShort + (c === 0 && fn.mustCover[s] === 1 ? w.empty : 0)
        else if (fn.isOverflow) x -= (c - need) * w.overflow
        else if (need === 0) x += c * w.closedJob
        if (fn.maxHeadcount != null && c > fn.maxHeadcount) x += (c - fn.maxHeadcount) * w.overCap
        headcountCost[(f * P + k) * C + c] = x * (start[k + 1]! - s)
      }
    }
  }
  /** What it costs to take one person off a job during a piece... */
  const leave = (f: number, k: number): number => {
    const i = (f * P + k) * C + count[f]![k]!
    return headcountCost[i - 1]! - headcountCost[i]!
  }
  /** ...and to put one more on it. */
  const join = (f: number, k: number): number => {
    const i = (f * P + k) * C + count[f]![k]!
    return headcountCost[i + 1]! - headcountCost[i]!
  }

  /** Per slot: above zero for a preferred job, below for one they have just been doing. */
  const likes = employees.map((e) => functions.map((f) =>
    (preferred.get(e.id)?.has(f.id) ? w.preferred : 0) - Math.round((options.recent?.get(e.id)?.get(f.id) ?? 0) * w.recentJob)
  ))
  const jobSeen = new Int32Array(F)
  const jobSlots = new Int32Array(F)
  let dayNumber = 0
  /** What one person's day costs. Infinity: it holds a block under the builder's minimum. */
  const dayCost = (e: number, r: Int8Array): number => {
    const like = likes[e]!
    let x = 0
    let job = NONE
    let stay = 0 // slots on this job, breaks left out
    let block = 0 // slots on this job without a gap
    let changes = 0
    let jobs = 0
    let missing = 0 // slots the stays fall short of a full one
    let total = 0
    let most = 0 // slots on the job they do most
    let worked = false // was the piece before this one worked?
    dayNumber++
    for (let k = first[e]!; k < last[e]!; k++) {
      const f = r[k]!
      if (f === NONE) {
        if (worked && block < MIN_BLOCK_SLOTS) return Infinity
        worked = false
        block = 0
        continue
      }
      if (f !== job) {
        if (job !== NONE) {
          if (worked && block < MIN_BLOCK_SLOTS) return Infinity
          changes++
          x += worked ? w.change + w.midStretch : w.change
          missing += Math.max(0, FULL_STAY_SLOTS - stay)
        }
        job = f
        stay = 0
        block = 0
        if (jobSeen[f] !== dayNumber) { jobSeen[f] = dayNumber; jobSlots[f] = 0; jobs++ }
      }
      const slots = start[k + 1]! - start[k]!
      stay += slots
      block += slots
      total += slots
      jobSlots[f] = jobSlots[f]! + slots
      most = Math.max(most, jobSlots[f]!)
      worked = true
      x -= like[f]! * slots
    }
    if (worked && block < MIN_BLOCK_SLOTS) return Infinity
    if (changes) {
      missing += Math.max(0, FULL_STAY_SLOTS - stay)
      x += missing * w.shortStay + changes * changes * w.manyChanges + (changes + 1 - jobs) * w.sentBack
    }
    if (total >= FULL_DAY_SLOTS) x += Math.max(0, most - Math.ceil(total * HALF_SHARE)) * w.sameJob
    return x + Math.max(0, jobs - 2) * w.extraJob
  }
  const day = row.map((r, e) => dayCost(e, r))
  /** The most a person's day could still get cheaper by. */
  const leastDay = likes.map((like) => (like.some((x) => x > 0) ? -w.preferred * SLOTS_PER_DAY : 0))
  const roomIn = (e: number): number => day[e]! - leastDay[e]!

  // ---------------------------------------------------------------------------
  // Finding the best change. Each search offers what it finds; the best one is made.
  // ---------------------------------------------------------------------------
  const best = { change: 0, e1: NONE, e2: NONE, day1: new Int8Array(P), day2: new Int8Array(P) }
  const day1 = new Int8Array(P)
  const day2 = new Int8Array(P)
  let helped = false // did the search now running offer anything that helps?
  const offer = (change: number, e1: number, e2: number): void => {
    if (change < 0) helped = true
    if (change >= best.change) return
    best.change = change
    best.e1 = e1
    best.e2 = e2
    best.day1.set(day1)
    if (e2 !== NONE) best.day2.set(day2)
  }

  // Memory of what has been looked at, so only what changed is looked at again. A person's
  // version changes with their day: a pair at the same two versions has nothing new to offer.
  let clock = 1
  const version = new Int32Array(E).fill(1)
  const pairDone = new Int32Array(E * E * 2)
  /** 1: their day, or the headcount of a job they can do, changed since their moves were tried. */
  const retryMoves = new Uint8Array(E).fill(1)

  /** Per person: what stepping into the hole would do to the headcounts, and whether they can. */
  const stepInCost = new Float64Array(E)
  const canStepIn = new Uint8Array(E)

  /**
   * Put person e on another job for a while, between any two times worth changing at: where
   * their own day changes, or at a turning point for everyone.
   */
  const tryMoves = (e: number): void => {
    const now = row[e]!
    const worthChanging = (k: number): boolean => turningPoint[start[k]!] === 1 || k === last[e] || now[k] !== now[k - 1]
    for (let a = first[e]!; a < last[e]!; a++) {
      if (now[a] === NONE || locked[e]![a] || !(a === first[e] || worthChanging(a))) continue
      for (const job of jobsOf[e]!) {
        if (job === now[a]) continue
        day1.set(now)
        let coverage = 0 // what the move does to the headcounts, leaving aside...
        let hole = 0 // ...the cost of the shortage it leaves behind, on holeJob from holeStart
        let holeJob = NONE
        let holeStart = NONE
        let oneHole = true
        for (let k = a; k < last[e]!; k++) {
          const f = now[k]!
          if (f === NONE) continue
          if (locked[e]![k]) break
          if (f !== job) {
            const left = leave(f, k)
            coverage += join(job, k)
            day1[k] = job
            if (left <= 0) coverage += left
            else {
              hole += left
              if (holeJob === NONE) {
                holeJob = f
                holeStart = k
                stepInCost.fill(0)
                canStepIn.fill(0)
              } else if (holeJob !== f) oneHole = false
              if (oneHole) {
                for (const e2 of trainedOn[f]!) {
                  const theirs = row[e2]![k]!
                  if (theirs === NONE || theirs === f || locked[e2]![k]) continue
                  // Their job loses them, or keeps its number if it is the one e just joined.
                  stepInCost[e2]! += (theirs === job ? -join(job, k) : leave(theirs, k)) - left
                  canStepIn[e2] = 1
                }
              }
            }
          }
          if (!worthChanging(k + 1)) continue
          if (coverage >= roomIn(e)) continue // even their best possible day isn't worth it
          const own = dayCost(e, day1) - day[e]!
          if (own === Infinity) continue
          offer(own + coverage + hole, e, NONE)

          if (!hole || !oneHole || own + coverage >= 0) continue
          for (const e2 of trainedOn[holeJob]!) {
            if (!canStepIn[e2] || e2 === e) continue
            const both = own + coverage + hole + stepInCost[e2]!
            if (both >= roomIn(e2)) continue
            const theirs = row[e2]!
            day2.set(theirs)
            for (let m = holeStart; m <= k; m++) {
              if (now[m] === holeJob && theirs[m] !== NONE && !locked[e2]![m] && leave(holeJob, m) > 0) day2[m] = holeJob
            }
            offer(both + dayCost(e2, day2) - day[e2]!, e, e2)
          }
        }
      }
    }
  }

  /** 1 at the pieces where a trade may start or end: where either person's job changes. */
  const edge = new Uint8Array(P + 1)
  /** Let two people swap everything they do between two times. */
  const tryTrade = (e1: number, e2: number): void => {
    const room = roomIn(e1) + roomIn(e2)
    const from = Math.max(first[e1]!, first[e2]!)
    const to = Math.min(last[e1]!, last[e2]!)
    if (room <= 0 || to <= from) return
    const now1 = row[e1]!
    const now2 = row[e2]!
    edge.fill(0)
    edge[from] = edge[to] = 1
    for (let k = from + 1; k < to; k++) if (now1[k] !== now1[k - 1] || now2[k] !== now2[k - 1]) edge[k] = 1
    for (let a = from; a < to; a++) {
      if (!edge[a]) continue
      day1.set(now1)
      day2.set(now2)
      let coverage = 0
      let moved = false
      // The job each is on, reading across their own breaks: their breaks may differ.
      let on1 = now1[a]!
      let on2 = now2[a]!
      for (let k = a - 1; on1 === NONE; k--) on1 = now1[k]!
      for (let k = a - 1; on2 === NONE; k--) on2 = now2[k]!
      for (let k = a; k < to; k++) {
        const f1 = now1[k]!
        const f2 = now2[k]!
        if (f1 !== NONE) on1 = f1
        if (f2 !== NONE) on2 = f2
        const go1 = f1 !== NONE && !locked[e1]![k] && on2 !== f1
        const go2 = f2 !== NONE && !locked[e2]![k] && on1 !== f2
        if ((go1 && !can[e1]![on2]) || (go2 && !can[e2]![on1])) break
        // With both working, a trade leaves every headcount alone. With one on a break, not.
        if (go1 && !go2) coverage += leave(f1, k) + join(on2, k)
        if (go2 && !go1) coverage += leave(f2, k) + join(on1, k)
        if (go1) day1[k] = on2
        if (go2) day2[k] = on1
        moved ||= go1 || go2
        if (!moved || !edge[k + 1] || coverage >= room) continue
        offer(coverage + dayCost(e1, day1) + dayCost(e2, day2) - day[e1]! - day[e2]!, e1, e2)
      }
    }
  }

  const headcountChange = new Int16Array(F * P)
  /** Make one or two people's new days real, and note whose options that changed. */
  const make = (e1: number, new1: Int8Array, e2: number, new2: Int8Array): void => {
    headcountChange.fill(0)
    const redraw = (e: number, next: Int8Array): void => {
      const now = row[e]!
      for (let k = first[e]!; k < last[e]!; k++) {
        if (now[k] === next[k]) continue
        headcountChange[now[k]! * P + k]!--
        headcountChange[next[k]! * P + k]!++
        now[k] = next[k]!
      }
      day[e] = dayCost(e, now)
      version[e] = ++clock
      retryMoves[e] = 1
    }
    redraw(e1, new1)
    if (e2 !== NONE) redraw(e2, new2)
    for (let f = 0; f < F; f++) {
      let any = false
      for (let k = 0; k < P; k++) {
        const n = headcountChange[f * P + k]!
        if (n) { count[f]![k]! += n; any = true }
      }
      if (any) for (const e of trainedOn[f]!) retryMoves[e] = 1
    }
  }

  /** Person by person, make the best change there is, until nobody has one. */
  const settle = (): void => {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      let improved = false
      for (const e of working) {
        best.change = 0
        if (retryMoves[e]) {
          helped = false
          tryMoves(e)
          if (!helped) retryMoves[e] = 0
        }
        for (const e2 of working) {
          const here = (e * E + e2) * 2
          if (e2 === e || (pairDone[here] === version[e] && pairDone[here + 1] === version[e2])) continue
          helped = false
          tryTrade(e, e2)
          if (helped) continue
          const mirror = (e2 * E + e) * 2
          pairDone[here] = pairDone[mirror + 1] = version[e]!
          pairDone[here + 1] = pairDone[mirror] = version[e2]!
        }
        if (best.change === 0) continue
        make(best.e1, best.day1, best.e2, best.day2)
        improved = true
      }
      if (!improved) return
    }
  }
  settle()

  // ---------------------------------------------------------------------------
  // Untangling. A change in the middle of a stretch that no move or trade can remove
  // sometimes goes when three or more people shift together. So: keep this person where
  // they are, let everyone else settle around it, and keep the result only if the whole
  // schedule came out better AND every job is covered exactly as it was. That second rule
  // is what lets the Staffing Outlook skip this step and still agree with the builder.
  // ---------------------------------------------------------------------------
  const totalCost = (): number => {
    let x = 0
    for (const e of working) x += day[e]!
    for (let f = 0; f < F; f++) for (let k = 0; k < P; k++) x += headcountCost[(f * P + k) * C + count[f]![k]!]!
    return x
  }
  const sameCoverage = (before: Int16Array[]): boolean =>
    functions.every((fn, f) => before[f]!.every((was, k) => {
      const need = fn.demand[start[k]!] ?? 0
      return fn.mustCover[start[k]!] !== 1 || Math.min(was, need) === Math.min(count[f]![k]!, need)
    }))

  let score = totalCost()
  let tries = 0
  const keepOn = (e: number, from: number, to: number, job: number): boolean => {
    if (!can[e]![job] || tries >= MAX_UNTANGLE_TRIES) return false
    day1.set(row[e]!)
    for (let k = from; k < to; k++) {
      if (locked[e]![k]) return false
      day1[k] = job
    }
    // If the job is closed by then, that alone can cost more than the change saves.
    let price = dayCost(e, day1) - day[e]!
    for (let k = from; k < to; k++) if (functions[job]!.demand[start[k]!] === 0) price += join(job, k)
    if (price >= 0) return false

    tries++
    const before = { row: row.map((r) => r.slice()), count: count.map((c) => c.slice()), day: day.slice(), version: version.slice() }
    const required = locked[e]!.slice()
    make(e, day1, NONE, day2)
    locked[e]!.fill(1)
    settle()
    locked[e]!.set(required)
    // Letting them move again can win back no more than their own day costs.
    if (totalCost() - roomIn(e) < score) {
      version[e] = ++clock
      retryMoves[e] = 1
      settle()
    }
    const now = totalCost()
    if (now < score && sameCoverage(before.count)) {
      score = now
      return true
    }
    before.row.forEach((r, i) => row[i]!.set(r))
    before.count.forEach((c, i) => count[i]!.set(c))
    for (let i = 0; i < E; i++) { day[i] = before.day[i]!; version[i] = before.version[i]! }
    retryMoves.fill(0)
    return false
  }
  if (options.untangle !== false) {
    for (const e of working) {
      const r = row[e]!
      for (let k = first[e]! + 1; k < last[e]!; k++) {
        const was = r[k - 1]!
        const then = r[k]!
        if (was === NONE || then === NONE || was === then) continue
        let from = k - 1
        while (from > first[e]! && r[from - 1] === was) from--
        let to = k + 1
        while (to < last[e]! && r[to] === then) to++
        // Stay on the job they had, or be on the next one from the start.
        if (!keepOn(e, k, to, was)) keepOn(e, from, k, then)
      }
    }
  }

  // ---- Back to assignments. A required block stays its own; phase G merges what touches.
  const out: EngineAssignment[] = []
  for (const e of working) {
    const r = row[e]!
    for (let k = first[e]!; k < last[e]!; ) {
      let to = k + 1
      while (to < last[e]! && r[to] === r[k] && locked[e]![to] === locked[e]![k]) to++
      if (r[k] !== NONE) {
        out.push({
          employeeId: employees[e]!.id,
          functionId: functions[r[k]!]!.id,
          startSlot: start[k]!,
          endSlot: start[to]!,
          reason: locked[e]![k] ? 'required-pin' : 'coverage',
        })
      }
      k = to
    }
  }
  return out
}
