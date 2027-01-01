/** How many people are on each job, hour by hour, against answers worked out by hand. docs/SCHEDULE-PAGE.md */
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from './load-ts.mjs'

const { jobCoverage } = await loadTs('utils/jobCoverage.ts')

const day = { id: 'day', name: '8AM', start_time: '08:00:00', end_time: '12:00:00', break_1_start: '10:00:00', break_1_end: '10:15:00', is_active: true }
const job = (id, name) => ({ id, name, color_code: '#FFFF00', is_active: true })
const person = (id) => ({ id, first_name: id, last_name: 'X', shift_id: 'day' })
const target = (job_function_id, hour, headcount) => ({ job_function_id, hour_start: `${String(hour).padStart(2, '0')}:00:00`, headcount, is_active: true })
/** Someone's grid: [job, from, to) in "HH:MM". */
const grid = (...stretches) => {
  const out = {}, min = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  for (const [assignment, from, to] of stretches) for (let m = min(from); m < min(to); m += 15) out[`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`] = { assignment }
  return out
}
const look = (slots, { jobs = [job('pick', 'Pick')], targets = [], timeOff = {}, shifts = [day], targetHours, pausesOf } = {}) => jobCoverage({
  employees: Object.keys(slots).map(person), jobFunctions: jobs, shifts, staffingTargets: targets, slots, timeOff, targetHours, pausesOf,
})
const row = (c, id) => c.rows.find((r) => r.id === id)
const on = (r) => r.hours.map((h) => h.on)

test('each hour counts at its thinnest moment, and says when it is short', () => {
  const c = look({ a: grid(['Pick', '08:00', '12:00']), b: grid(['Pick', '08:00', '09:45']) }, { targets: [8, 9, 11].map((h) => target('pick', h, 2)) })
  assert.deepEqual(c.hours, ['8 AM', '9 AM', '10 AM', '11 AM'])
  const r = row(c, 'pick')
  assert.deepEqual(on(r), [2, 1, 1, 1])
  assert.deepEqual(r.hours.map((h) => h.short), [false, true, false, true]) // nobody asked for anyone at 10
  assert.deepEqual(r.shortAt, ['9:45 to 10 AM', '11 AM to 12 PM']) // to the quarter hour
  assert.deepEqual(r.gaps, [{ from: 39, to: 40, on: 1, need: 2 }, { from: 44, to: 48, on: 1, need: 2 }])
  assert.deepEqual([r.slots[38], r.slots[39], r.slots[42]], [{ on: 2, need: 2, judged: true }, { on: 1, need: 2, judged: true }, { on: 1, need: 0, judged: true }])
})

test('short on both sides of a break is one stretch, and a block drawn over a break is not work', () => {
  const slots = { a: grid(['Pick', '08:00', '12:00']) }, targets = [9, 10].map((h) => target('pick', h, 2))
  const r = row(look(slots, { targets, pausesOf: () => [{ from: 40, to: 41 }] }), 'pick')
  assert.deepEqual(r.shortAt, ['9 to 11 AM'])
  assert.deepEqual(r.gaps, [{ from: 36, to: 44, on: 1, need: 2 }])
  assert.deepEqual(r.slots[40], { on: 0, need: 2, judged: false })
})

test('a break nobody works through is not short', () => {
  const r = row(look({ a: grid(['Pick', '08:00', '10:00'], ['Pick', '10:15', '12:00']) }, { targets: [target('pick', 10, 1)] }), 'pick')
  assert.deepEqual(r.shortAt, [])
  assert.equal(r.hours[2].on, 1)
})

test('someone off is not on the job, and only while they are off', () => {
  const slots = { a: grid(['Pick', '08:00', '12:00']) }, targets = [8, 11].map((h) => target('pick', h, 1))
  assert.deepEqual(row(look(slots, { targets, timeOff: { a: [{ pto_type: 'call_in' }] } }), 'pick').shortAt, ['8 to 9 AM', '11 AM to 12 PM'])
  assert.deepEqual(row(look(slots, { targets, timeOff: { a: [{ pto_type: 'leave_early', start_time: '11:00:00', end_time: null }] } }), 'pick').shortAt, ['11 AM to 12 PM'])
})

test('Meter 1, Meter 2… are one Meter job, and two people on one meter is said', () => {
  const jobs = [job('m', 'Meter'), job('m1', 'Meter 1'), job('m2', 'Meter 2')]
  const c = look({ a: grid(['Meter 1', '08:00', '12:00']), b: grid(['Meter 2', '08:00', '09:00'], ['Meter 1', '09:00', '10:00']) }, { jobs, targets: [target('m', 8, 2)] })
  assert.deepEqual(c.rows.map((r) => r.id), ['m'])
  assert.deepEqual(on(row(c, 'm')), [2, 2, 1, 1])
  assert.deepEqual(row(c, 'm').doubled, ['Meter 1, 9 to 10 AM'])
  // Each meter's day, in 15-minute slots: 32 is 8 AM.
  assert.deepEqual(row(c, 'm').stations, [
    { name: 'Meter 1', blocks: [{ from: 32, to: 36, names: ['X, a'] }, { from: 36, to: 40, names: ['X, a', 'X, b'] }, { from: 40, to: 48, names: ['X, a'] }] },
    { name: 'Meter 2', blocks: [{ from: 32, to: 36, names: ['X, b'] }] },
  ])
})

test('a job nobody is on and nobody asks for is left out; no shifts, no table', () => {
  assert.deepEqual(look({ a: {} }).rows, [])
  assert.deepEqual(look({ a: {} }).jobs.map((j) => j.name), ['Pick']) // it can still be picked
  assert.deepEqual(look({ a: {} }, { targetHours: { pick: 40 } }).rows.map((r) => r.id), ['pick'])
  assert.deepEqual(look({ a: grid(['Pick', '08:00', '12:00']) }, { shifts: [] }), { hours: [], start: 0, rows: [], jobs: [] })
})
