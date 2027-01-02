/** What the display board shows (utils/board.ts). */
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from './load-ts.mjs'

const { boardShifts, boxWhen } = await loadTs('utils/board.ts')

const shifts = [{ id: 'late', name: '12pm', start_time: '12:00:00' }, { id: 'early', name: '8am', start_time: '08:00:00' }]
const person = (id, shift_id = 'early') => ({ id, first_name: 'A', last_name: id, shift_id })
const work = (employee_id, job, start_time, end_time) => ({ employee_id, job_function_id: job, job_function: { name: job, color_code: '#FFFFFF' }, start_time, end_time })
const day = (more) => ({ shifts, employees: [], assignments: [], pto: [], swaps: [], ...more })
const line = (p) => p.boxes.map((b) => `${b.name} ${b.time}`)

test('shifts by their start, people by name, and no empty shifts', () => {
  const got = boardShifts(day({ employees: [person('Young', 'late'), person('Brown'), person('Adams')], assignments: [work('Brown', 'Pick', '08:00:00', '10:00:00'), work('Adams', 'Pick', '08:00:00', '10:00:00'), work('Young', 'Pick', '12:00:00', '13:00:00')] }))
  assert.deepEqual(got.map((s) => [s.name, s.people.map((p) => p.name)]), [['8am', ['Adams, A', 'Brown, A']], ['12pm', ['Young, A']]])
  assert.deepEqual(boardShifts(day({})), [])
})
test('a job that carries straight on is one box; a break splits it; the same row twice is one', () => {
  const [s] = boardShifts(day({ employees: [person('Brown')], assignments: [
    work('Brown', 'Pick', '10:00:00', '11:00:00'), work('Brown', 'Pick', '08:00:00', '09:00:00'), work('Brown', 'Pick', '09:00:00', '09:45:00'), work('Brown', 'Pick', '08:00:00', '09:00:00'),
    work('Brown', 'Pack', '11:00:00', '12:30:00'), work('Brown', 'Pick', '13:00:00', '14:00:00')] }))
  assert.deepEqual(line(s.people[0]), ['Pick 8:00 to 9:45', 'Pick 10:00 to 11:00', 'Pack 11:00 to 12:30', 'Pick 1:00 to 2:00'])
})
test('time away trims a job and says why; a whole day off takes them off the board', () => {
  const [s] = boardShifts(day({
    employees: [person('Brown'), person('Adams'), person('Cole'), person('Dunn')],
    assignments: ['Brown', 'Adams', 'Cole', 'Dunn'].map((e) => work(e, 'Pick', '08:00:00', '16:00:00')),
    pto: [{ employee_id: 'Brown', pto_type: 'leave_early', start_time: '14:30:00', end_time: null }, { employee_id: 'Cole', pto_type: 'arrive_late', start_time: '00:00:00', end_time: '09:30:00' },
      { employee_id: 'Dunn', pto_type: 'partial', start_time: '10:00:00', end_time: '12:00:00' }, { employee_id: 'Adams', pto_type: 'call_in', start_time: null, end_time: null }],
  }))
  assert.deepEqual(s.people.map(line), [['Pick 8:00 to 2:30', 'Leaves 2:30 PM'], ['Arrives 9:30 AM', 'Pick 9:30 to 4:00'], ['Pick 8:00 to 10:00', 'Off 10:00 to 12:00', 'Pick 12:00 to 4:00']])
  assert.deepEqual(s.waiting, [])
})
test('a swapped person is under the new shift, whatever shift their rows carry', () => {
  const got = boardShifts(day({ employees: [person('Brown')], assignments: [{ ...work('Brown', 'Pick', '12:00:00', '14:00:00'), shift_id: 'early' }], swaps: [{ employee_id: 'Brown', swapped_shift_id: 'late' }] }))
  assert.deepEqual(got.map((s) => [s.name, s.people.length]), [['12pm', 1]])
})
test('work is never hidden for want of a shift; people with nothing yet are named apart', () => {
  const got = boardShifts(day({ employees: [person('Brown', 'switched-off'), person('Cole', null), person('Dunn'), person('Evans', null)], assignments: [work('Brown', 'Pick', '08:00:00', '10:00:00'), work('Cole', 'Pick', '08:00:00', '10:00:00')] }))
  assert.deepEqual(got.map((s) => [s.name, s.people.map((p) => p.id), s.waiting]), [['8am', [], ['Dunn, A']], ['No shift', ['Brown', 'Cole'], []]])
})
test('a box is now from its first minute until its last', () => {
  const b = { start: 480, end: 600 }
  assert.deepEqual([479, 480, 599, 600].map((t) => boxWhen(b, t)), ['later', 'now', 'now', 'past'])
})
