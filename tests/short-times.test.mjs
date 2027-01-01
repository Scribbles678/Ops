/** The one line on Create Schedule's preview: by hand, and against the builder's own gaps. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from './load-ts.mjs'

const { shortTimes, shortLine } = await loadTs('utils/shortTimes.ts')
const { clockRange, clockText } = await loadTs('utils/clockText.ts')
const { shiftParts, requiredBlocksOf } = await loadTs('utils/requiredAssignments.ts')
const { prepare } = await loadTs('utils/scheduleEngineV2/prepare.ts')
const { runEngine } = await loadTs('utils/scheduleEngineV2/engine.ts')

const time = (s) => (s >= 96 ? '23:59' : `${String(s >> 2).padStart(2, '0')}:${String((s % 4) * 15).padStart(2, '0')}`)
/** want: [[fromHour, toHour, people]]; nothing is expected from 12:00 to 12:30, lunch. */
const job = (name, want) => {
  const demand = new Int16Array(96)
  for (const [a, b, n] of want) demand.fill(n, a * 4, b * 4)
  const mustCover = new Uint8Array(96).fill(1).fill(0, 48, 50)
  return { id: name, name, demand, mustCover }
}
const on = (job_function_id, start_time, end_time) => ({ job_function_id, start_time, end_time })

test('who is missing, when, and of which job; lunch is not a hole', () => {
  const jobs = [job('Pick', [[8, 14, 2]]), job('Pack', [[10, 14, 1]])]
  const t = shortTimes(jobs, [on('Pick', '08:00', '14:00'), on('Pick', '08:00', '11:00'), on('Pack', '10:30', '14:00')])
  assert.deepEqual(t.map((x) => [clockRange(x.from, x.to), x.people, x.jobs.map((j) => j.name).join()]), [
    ['10 to 10:30 AM', 1, 'Pack'], ['11 AM to 12 PM', 1, 'Pick'], ['12:30 to 2 PM', 1, 'Pick'],
  ])
  assert.deepEqual(shortTimes(jobs, [on('Pick', '08:00', '14:00'), on('Pick', '08:00', '14:00'), on('Pack', '10:00', '23:59')]), [])
})

test('Meter 1 and Meter 2 are said as Meter, where their target is set', () => {
  assert.deepEqual(shortTimes([job('Meter 1', [[8, 9, 1]]), job('Meter 2', [[8, 9, 1]])], [])[0].jobs, [{ name: 'Meter', people: 2 }])
})

test('the line names the two worst moments, once per stretch', () => {
  const t = (from, to, people) => ({ from: from * 60, to: to * 60, people, jobs: [] })
  assert.equal(shortLine([]), '')
  assert.equal(shortLine([t(8, 9, 1)]), 'Up to 1 person short at 8 AM')
  assert.equal(shortLine([t(8, 9, 2), t(10, 11, 6), t(11, 11.5, 9), t(16.5, 17, 7), t(17, 18, 4)]), 'Up to 9 people short at 11 AM, and 7 at 4:30 PM')
})

test('times are said once with AM or PM, midnight and noon included', () => {
  assert.deepEqual([clockText(0), clockText(720), clockText(810)], ['12 AM', '12 PM', '1:30 PM'])
  assert.deepEqual([clockRange(420, 480), clockRange(690, 780), clockRange(1380, 1440)], ['7 to 8 AM', '11:30 AM to 1 PM', '11 PM to 12 AM'])
})

test('on a built day it adds up to the hours the builder says are short', () => {
  const shifts = [
    { id: 'day', start_time: '08:00', end_time: '16:30', break_1_start: '09:45', break_1_end: '10:00', lunch_start: '12:30', lunch_end: '13:00', is_active: true },
    { id: 'late', start_time: '12:00', end_time: '20:30', lunch_start: '16:00', lunch_end: '16:30', is_active: true },
  ]
  const names = ['Pick', 'Pack', 'Dock']
  const people = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, first_name: `P${i}`, last_name: '', shift_id: i % 2 ? 'day' : 'late', is_active: true }))
  const p = prepare({
    employees: people, shifts, jobFunctions: names.map((name, i) => ({ id: name, name, sort_order: i, is_active: true })),
    training: Object.fromEntries(people.map((e, i) => [e.id, [names[i % 3], names[(i + 1) % 3]]])),
    staffingTargets: names.flatMap((n, j) => Array.from({ length: 13 }, (_, h) => ({ job_function_id: n, hour_start: `${String(h + 8).padStart(2, '0')}:00:00`, headcount: ((h + j) % 4) + 1 }))),
    preferredAssignments: {}, ptoByEmployee: { p2: [{ pto_type: 'full_day' }], p3: [{ pto_type: 'leave_early', start_time: '14:00:00' }] },
  })
  const r = runEngine({ employees: p.employees, functions: p.functions, preferred: p.preferred, recent: p.recent, requiredPins: p.requiredPins })
  const mine = shortTimes(p.functions, r.assignments.map((a) => on(a.functionId, time(a.startSlot), time(a.endSlot))))
  const theirs = r.gaps.reduce((n, g) => n + g.hours, 0)
  assert.ok(theirs > 5, `${theirs} h short: enough to compare`)
  assert.equal(mine.reduce((n, t) => n + (t.people * (t.to - t.from)) / 60, 0), theirs)
})

test('a shift in its halves, and a row from before time blocks', () => {
  const day = { start_time: '08:00:00', end_time: '16:30:00', lunch_start: '12:30:00', lunch_end: '13:00:00' }
  assert.deepEqual(shiftParts(day).map((p) => `${p.name} ${p.start}-${p.end}`), ['Before lunch 08:00-12:30', 'After lunch 13:00-16:30'])
  assert.deepEqual(shiftParts({ start_time: '16:00', end_time: '20:30' }).map((p) => p.name), ['All shift'])
  assert.deepEqual([shiftParts(null), shiftParts({ start_time: '22:00', end_time: '06:00' })], [[], []])
  const jobs = (row) => requiredBlocksOf(row, day).map((b) => `${b.job_function_id} ${b.start_time}`)
  assert.deepEqual(jobs({ job_function_id: 'X4' }), ['X4 08:00', 'X4 13:00'])
  assert.deepEqual(jobs({ job_function_id: 'X4', pm_job_function_id: 'EM9' }), ['EM9 13:00'])
})
