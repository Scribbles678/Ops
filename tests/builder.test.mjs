/**
 * The Automated Schedule Builder (utils/scheduleEngineV2): the promises it makes on any day,
 * and the mistakes it used to make. Pure: no database, no server.   npm run test
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from './load-ts.mjs'

const { prepare } = await loadTs('utils/scheduleEngineV2/prepare.ts')
const { runEngine } = await loadTs('utils/scheduleEngineV2/engine.ts')
const { smoothAssignments } = await loadTs('utils/scheduleEngineV2/smooth.ts')

const { shuffledRecent } = await loadTs('utils/scheduleEngineV2/shuffle.ts')

const SLOTS = 96
const slot = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 4 + m / 15 }
const time = (s) => `${String(s >> 2).padStart(2, '0')}:${String((s % 4) * 15).padStart(2, '0')}`

const SHIFTS = [
  { id: 'day', name: 'Day', start_time: '08:00', end_time: '16:30', break_1_start: '09:45', break_1_end: '10:00', lunch_start: '12:30', lunch_end: '13:00', break_2_start: '14:45', break_2_end: '15:00', is_active: true },
  { id: 'late', name: 'Late', start_time: '12:00', end_time: '20:30', break_1_start: '13:45', break_1_end: '14:00', lunch_start: '16:00', lunch_end: '16:30', break_2_start: '19:00', break_2_end: '19:15', is_active: true },
]
/** targets: { Pick: { 8: 2, 9: 2 } }; people: [name, shift, [jobs], required?] */
const team = ({ jobs, targets, people, pto = {} }) => ({
  jobFunctions: jobs.map((j, i) => ({ id: j.name, sort_order: i, is_active: true, ...j })),
  staffingTargets: Object.entries(targets).flatMap(([job, hours]) => Object.entries(hours).map(([h, headcount]) => ({ job_function_id: job, hour_start: `${String(h).padStart(2, '0')}:00:00`, headcount }))),
  employees: people.map(([name, shift_id]) => ({ id: name, first_name: name, last_name: '', shift_id, is_active: true })),
  training: Object.fromEntries(people.map(([name, , skills]) => [name, skills])),
  preferredAssignments: Object.fromEntries(people.filter((p) => p[3]).map(([name, , , [job, start_time, end_time]]) => [name, { [job]: { is_required: true, blocks: [{ job_function_id: job, start_time, end_time }] } }])),
  ptoByEmployee: pto,
  shifts: SHIFTS,
})
const build = (input, options = {}) => {
  const p = prepare(input)
  return { ...runEngine({ employees: p.employees, functions: p.functions, preferred: p.preferred, recent: p.recent, requiredPins: p.requiredPins, ...options }), day: prepare(input) }
}
/** "Pick 08:00-11:00, X4 11:00-16:30", breaks read through. */
const dayOf = (result, who) => {
  const out = []
  for (const a of result.assignments.filter((x) => x.employeeId === who).sort((x, y) => x.startSlot - y.startSlot)) {
    const last = out[out.length - 1]
    if (last?.job === a.functionId) last.to = a.endSlot
    else out.push({ job: a.functionId, from: a.startSlot, to: a.endSlot })
  }
  return out.map((v) => `${v.job} ${time(v.from)}-${time(v.to)}`).join(', ')
}
const hours = (from, to, n) => Object.fromEntries(Array.from({ length: to - from }, (_, i) => [from + i, n]))
const shortHours = (result) => result.gaps.reduce((sum, g) => sum + g.hours, 0)

test('a job is not left short while somebody trained for it is spare on a full one', () => {
  // Pick could use Ana or Ben. It used to take Ana, first on the list:
  // Desk, which only she knows, stood empty all day while Ben was one too many on X4.
  const r = build(team({
    jobs: [{ name: 'X4' }, { name: 'Pick' }, { name: 'Desk' }],
    targets: { X4: hours(8, 16, 1), Pick: hours(8, 16, 1), Desk: hours(8, 16, 1) },
    people: [['Ana', 'day', ['Desk', 'Pick']], ['Ben', 'day', ['Pick', 'X4']], ['Cam', 'day', ['X4']]],
  }))
  assert.equal(shortHours(r), 0)
  assert.equal(dayOf(r, 'Ana'), 'Desk 08:00-16:30')
})

test('a full day is split between two jobs, changing at lunch, by trading with somebody', () => {
  const r = build(team({
    jobs: [{ name: 'Pick' }, { name: 'X4' }],
    targets: { Pick: hours(8, 16, 1), X4: hours(8, 16, 1) },
    people: [['Ana', 'day', ['Pick', 'X4']], ['Ben', 'day', ['Pick', 'X4']]],
  }))
  assert.deepEqual([dayOf(r, 'Ana'), dayOf(r, 'Ben')].sort(), ['Pick 08:00-12:30, X4 13:00-16:30', 'X4 08:00-12:30, Pick 13:00-16:30'])
  assert.equal(shortHours(r), 0)
})

test('a change in the middle of a stretch moves to a break when a trade allows it', () => {
  const p = prepare(team({
    jobs: [{ name: 'Pick' }, { name: 'X4' }],
    targets: { Pick: hours(8, 16, 1), X4: hours(8, 16, 1) },
    people: [['Ana', 'day', ['Pick', 'X4']], ['Ben', 'day', ['Pick', 'X4']]],
  }))
  // Handed over with both changing at 11:00.
  const parts = [['08:00', '09:45'], ['10:00', '11:00'], ['11:00', '12:30'], ['13:00', '14:45'], ['15:00', '16:30']]
  const given = ['Ana', 'Ben'].flatMap((who, i) => parts.map(([a, b]) => ({ employeeId: who, functionId: (i === 0) === (slot(a) < slot('11:00')) ? 'Pick' : 'X4', startSlot: slot(a), endSlot: slot(b), reason: 'coverage' })))
  const out = smoothAssignments(p.employees, p.functions, given, new Map())
  for (const a of out) for (const b of out) assert.ok(a.employeeId !== b.employeeId || a.endSlot !== b.startSlot || a.functionId === b.functionId, `${a.employeeId} changes job at ${time(a.endSlot)}, between breaks`)
})

test('when somebody has to go short, no job is left with nobody on it', () => {
  // Eli, the runner, goes home at 11:00. Pick is short already, so the total is the same
  // whether somebody steps in or not, and staying put would be smoother. Somebody steps in.
  const r = build(team({
    jobs: [{ name: 'Pick' }, { name: 'Runner' }],
    targets: { Pick: hours(8, 16, 3), Runner: hours(8, 16, 1) },
    people: [['Ana', 'day', ['Pick', 'Runner']], ['Ben', 'day', ['Pick', 'Runner']], ['Eli', 'day', ['Runner']]],
    pto: { Eli: [{ pto_type: 'leave_early', start_time: '11:00:00' }] },
  }))
  assert.equal(r.gaps.filter((g) => g.functionId === 'Runner').length, 0)
})

test('work that arrives at 11:00 is staffed at 11:00, even between breaks', () => {
  // X4's target goes from 1 to 2 at 11:00 with nobody new in. Short either way, so it would be
  // smoother to leave the new spot empty; but that is when the work is there.
  const r = build(team({
    jobs: [{ name: 'Pick' }, { name: 'X4' }],
    targets: { Pick: hours(8, 16, 3), X4: { 8: 1, 9: 1, 10: 1, 11: 2 } },
    people: [['Ana', 'day', ['Pick', 'X4']], ['Ben', 'day', ['Pick', 'X4']], ['Cam', 'day', ['Pick', 'X4']], ['Dee', 'day', ['Pick']]],
  }))
  const onX4 = (hhmm) => r.assignments.filter((a) => a.functionId === 'X4' && a.startSlot <= slot(hhmm) && a.endSlot > slot(hhmm)).length
  assert.equal(onX4('11:00'), 2)
})

test('people get other jobs than the day before, and the same history builds the same day', () => {
  const jobs = ['Pick', 'X4', 'Locus', 'EM9']
  const day = (recentJobs) => build({ ...team({
    jobs: jobs.map((name) => ({ name })),
    targets: Object.fromEntries(jobs.map((j) => [j, hours(8, 16, 1)])),
    people: ['Ana', 'Ben', 'Cam', 'Dee'].map((who) => [who, 'day', jobs]),
  }), recentJobs })
  const jobsOf = (r, who) => new Set(r.assignments.filter((a) => a.employeeId === who).map((a) => a.functionId))
  const monday = day([])
  const history = monday.assignments.map((a) => ({ employee_id: a.employeeId, job_function_id: a.functionId, days_ago: 0, minutes: (a.endSlot - a.startSlot) * 15 }))
  const tuesday = day(history)
  for (const who of ['Ana', 'Ben', 'Cam', 'Dee']) assert.equal([...jobsOf(tuesday, who)].filter((j) => jobsOf(monday, who).has(j)).length, 0, `${who} repeats a job`)
  assert.equal(shortHours(tuesday), shortHours(monday))
  assert.deepEqual(day(history).assignments, tuesday.assignments)
})

test('nobody is moved for the last half hour because their job closed', () => {
  // Pack's target ends at 20:00, the shift at 20:30. Pick is running and could take a spare pair of hands.
  const r = build(team({
    jobs: [{ name: 'Pack' }, { name: 'Pick' }],
    targets: { Pack: hours(12, 20, 1), Pick: hours(12, 21, 1) },
    people: [['Ana', 'late', ['Pack', 'Pick']], ['Ben', 'late', ['Pick']]],
  }))
  assert.equal(dayOf(r, 'Ana'), 'Pack 12:00-20:30')
})

test('spare people go to a job that is running, not one whose target is zero by then', () => {
  // Locus closes at 19:00, on the Late shift's break. Until Dec 2026 they stayed on it.
  const r = build(team({
    jobs: [{ name: 'Locus' }, { name: 'Pick' }],
    targets: { Locus: hours(12, 19, 1), Pick: hours(12, 21, 1) },
    people: [['Ana', 'late', ['Locus', 'Pick']], ['Ben', 'late', ['Pick']]],
  }))
  assert.equal(dayOf(r, 'Ana'), 'Locus 12:00-19:00, Pick 19:15-20:30')
})

test('a required assignment is never moved', () => {
  const r = build(team({
    jobs: [{ name: 'Desk' }, { name: 'Dock' }],
    targets: { Desk: hours(8, 16, 1), Dock: hours(8, 16, 1) },
    people: [['Ana', 'day', ['Desk', 'Dock']], ['Ben', 'day', ['Desk', 'Dock'], ['Desk', '08:00', '14:45']]],
  }))
  assert.match(dayOf(r, 'Ben'), /^Desk 08:00-14:45/)
})

// ---- The promises, on 60 made-up days ----------------------------------------------------
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const madeUpDay = (seed) => {
  const r = random(seed)
  const upTo = (n) => Math.floor(r() * (n + 1))
  const jobs = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ name, max_headcount: r() < 0.15 ? 2 + upTo(2) : null, surplus_overflow: r() < 0.1 }))
  const targets = Object.fromEntries(jobs.map((j) => { let n = upTo(3); return [j.name, Object.fromEntries(Array.from({ length: 13 }, (_, i) => { if (r() < 0.25) n = upTo(3); return [8 + i, n] }))] }))
  const people = Array.from({ length: 14 }, (_, i) => {
    const skills = jobs.map((j) => j.name).filter(() => r() < 0.5)
    if (!skills.length) skills.push('A')
    return [`P${String(i).padStart(2, '0')}`, r() < 0.5 ? 'day' : 'late', skills, r() < 0.15 ? [skills[0], '13:00', '15:30'] : undefined]
  })
  const pto = {}
  for (const [name] of people) if (r() < 0.2) pto[name] = [r() < 0.5 ? { pto_type: 'full_day' } : { pto_type: 'leave_early', start_time: `1${3 + upTo(4)}:${['00', '15', '40'][upTo(2)]}:00` }]
  return team({ jobs, targets, people, pto })
}

test('on any day: trained people, on shift, once at a time, half an hour or more, under the cap', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const r = build(madeUpDay(seed))
    const people = new Map(r.day.employees.map((e) => [e.id, e]))
    const busy = new Set()
    const on = new Map(r.day.functions.map((f) => [f.id, new Array(SLOTS).fill(0)]))
    for (const a of r.assignments) {
      const e = people.get(a.employeeId)
      assert.ok(e.trained.has(a.functionId), `day ${seed}: untrained`)
      assert.ok(a.endSlot - a.startSlot >= 2, `day ${seed}: under half an hour`)
      for (let s = a.startSlot; s < a.endSlot; s++) {
        assert.equal(e.free[s], 1, `day ${seed}: working while off`)
        assert.ok(!busy.has(e.id + s), `day ${seed}: two jobs at once`)
        busy.add(e.id + s)
        on.get(a.functionId)[s]++
      }
    }
    for (const pin of r.day.requiredPins) {
      for (let s = pin.startSlot; s < pin.endSlot; s++) {
        if (people.get(pin.employeeId).free[s] !== 1) continue
        const a = r.assignments.find((x) => x.employeeId === pin.employeeId && x.startSlot <= s && x.endSlot > s)
        // A remainder under half an hour is the one thing a required block may lose.
        if (a) assert.equal(a.functionId, pin.functionId, `day ${seed}: required assignment moved`)
      }
    }
    for (const f of r.day.functions) {
      const pinned = (s) => r.day.requiredPins.filter((p) => p.functionId === f.id && p.startSlot <= s && p.endSlot > s).length
      for (let s = 0; s < SLOTS; s++) if (f.maxHeadcount != null) assert.ok(on.get(f.id)[s] <= Math.max(f.maxHeadcount, pinned(s)), `day ${seed}: over the cap`)
      // The gaps reported are the gaps there are.
      let short = 0
      for (let s = 0; s < SLOTS; s++) if (f.mustCover[s] === 1) short += Math.max(0, f.demand[s] - on.get(f.id)[s])
      assert.equal(r.gaps.filter((g) => g.functionId === f.id).reduce((x, g) => x + g.hours * 4, 0), short, `day ${seed}: gaps don't match`)
    }
  }
})

test('the same day builds the same schedule, whatever order the rows came in', () => {
  const key = (r) => JSON.stringify(r.assignments.map((a) => [a.employeeId, a.functionId, a.startSlot, a.endSlot]).sort())
  for (let seed = 1; seed <= 20; seed++) {
    const d = madeUpDay(seed)
    const shuffled = { ...d, employees: [...d.employees].reverse(), jobFunctions: [...d.jobFunctions].reverse(), staffingTargets: [...d.staffingTargets].reverse() }
    assert.equal(key(build(shuffled)), key(build(d)), `day ${seed}`)
  }
})

/** The day as Shuffle would fill it. */
const shuffle = (input, seed) => {
  const p = prepare(input)
  return build(input, { recent: shuffledRecent(p.recent, p.employees, p.functions, seed) })
}

test('shuffled: as few people short, the same people where they are required, and another day each time', () => {
  const key = (r) => JSON.stringify(r.assignments.map((a) => [a.employeeId, a.functionId, a.startSlot, a.endSlot]).sort())
  let days = 0, different = 0
  const worse = []
  for (let seed = 1; seed <= 40; seed++) {
    const d = madeUpDay(seed), plain = build(d)
    for (let n = 1; n <= 3; n++) {
      const r = shuffle(d, n)
      days++
      if (key(r) !== key(plain)) different++
      if (shortHours(r) > shortHours(plain)) worse.push(`day ${seed}, shuffle ${n}: ${shortHours(plain)} to ${shortHours(r)}`)
      for (const a of r.assignments) assert.ok(d.training[a.employeeId].includes(a.functionId), `day ${seed}: ${a.employeeId} isn't trained for ${a.functionId}`)
      assert.deepEqual(r.actions, plain.actions, `day ${seed}: other things to fix`)
    }
    assert.equal(key(shuffle(d, 7)), key(shuffle({ ...d, employees: [...d.employees].reverse(), jobFunctions: [...d.jobFunctions].reverse() }, 7)), `day ${seed}: the same shuffle, twice`)
  }
  assert.deepEqual(worse, [])
  // Some of these small teams have one best day and no other.
  assert.ok(different > days * 0.6, `${different} of ${days} were another day`)
})

test('without untangling, the same gaps', () => {
  for (let seed = 1; seed <= 60; seed++) assert.deepEqual(build(madeUpDay(seed), { untangle: false }).gaps, build(madeUpDay(seed)).gaps, `day ${seed}`)
})
