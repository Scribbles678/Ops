/** Who is here, and what late means, against answers worked out by hand. docs/SCHEDULE-PAGE.md */
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from './load-ts.mjs'

const { dayHeadcount, asPeople, inBuilding, presenceAt, pauseAt, assignmentAt, absencesOf } = await loadTs('utils/dayHeadcount.ts')
const { readMark, dueAt } = await loadTs('utils/attendance.ts')
const eq = assert.equal

const day = { id: 'day', name: '8AM', start_time: '08:00:00', end_time: '16:30:00', lunch_start: '12:00:00', lunch_end: '12:30:00' }
const who = (id, shift = day) => ({ id, first_name: id, last_name: 'X', shift })
const count = (people, timeOff = {}, more = {}) => dayHeadcount({
  employees: people, shiftOf: (id) => people.find((p) => p.id === id).shift, timeOff, open: true, hasAssignment: () => false, ...more,
})
const sizes = (c) => [c.team, c.onLeave, c.offToday, c.here, c.noShift].map((l) => l.length)

test('team − on leave − off = headcount, whatever the day holds', () => {
  const people = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => who(id)).concat(who('none', null))
  const c = count(people, {
    a: [{ pto_type: 'leave' }],
    b: [{ pto_type: 'full_day' }],
    c: [{ pto_type: 'call_in' }],
    d: [{ pto_type: 'leave_early', start_time: '14:00:00', end_time: null }], // part of the day: here
    e: [{ pto_type: 'partial', start_time: '08:00:00', end_time: '16:30:00' }], // the whole shift: off
    f: [{ pto_type: 'arrive_late', start_time: '00:00:00', end_time: '10:00:00' }],
  })
  assert.deepEqual(sizes(c), [8, 1, 3, 4, 1])
  eq(c.team.length - c.onLeave.length - c.offToday.length, c.here.length)
  // Off: b, c and e 8 each, d 2.5, f 2. Here: d 5.5 (half), f 6 (one), g and the one with no shift 8.
  assert.deepEqual(c.totals, { team: 8, onLeave: 1, hoursOff: 28.5, headcount: 3.5, labor: 27.5 })
})

test("Michael's examples: a part-timer is 0.5, and so is someone who leaves at half day", () => {
  const four = { id: 'four', name: '4pm', start_time: '16:00:00', end_time: '20:30:00' }
  const forty = Array.from({ length: 40 }, (_, i) => who(`p${i}`, i ? day : four))
  const a = count(forty)
  assert.deepEqual([a.totals.team, a.totals.headcount, a.totals.labor, a.here.length], [39.5, 39.5, 39 * 8 + 4.5, 40])
  const full = Array.from({ length: 40 }, (_, i) => who(`p${i}`))
  const b = count(full, { p7: [{ pto_type: 'leave_early', start_time: '12:30:00', end_time: null }] })
  assert.deepEqual([b.totals.team, b.totals.hoursOff, b.totals.headcount, b.totals.labor, b.here.length], [40, 4, 39.5, 316, 40])
  // To the nearest half, and a 10-hour day is still one person.
  assert.deepEqual([0, 1.5, 2, 4.5, 5.5, 6, 7, 8, 10].map(asPeople), [0, 0, 0.5, 0.5, 0.5, 1, 1, 1, 1])
})

test("a day the site doesn't work: only people on the schedule are here", () => {
  const c = count([who('a'), who('b'), who('c')], {}, { open: false, hasAssignment: (id) => id === 'b' })
  assert.deepEqual(sizes(c), [3, 0, 2, 1, 0])
  assert.deepEqual(c.totals, { team: 3, onLeave: 0, hoursOff: 0, headcount: 1, labor: 8 })
})

const TZ = 'America/Chicago'
const at = (time) => new Date(`2026-12-28T${time}-06:00`).toISOString()
const eight = 8 * 60
test('late is Not here and then Here: minutes from the start, over 5 apart', () => {
  const mark = (not, here) => readMark({ not_here_at: not && at(not), here_at: here && at(here) }, eight, TZ)
  assert.deepEqual(mark(null, '08:12:00'), { kind: 'on_time' }) // the lead was late, not the person
  assert.deepEqual(mark('07:56:00', '07:59:30'), { kind: 'on_time' })
  assert.deepEqual(mark('08:01:00', '08:03:10'), { kind: 'late', minutes: 3, overGrace: false })
  assert.deepEqual(mark('08:01:00', '08:05:59'), { kind: 'late', minutes: 5, overGrace: false })
  assert.deepEqual(mark('08:01:00', '08:06:00'), { kind: 'late', minutes: 6, overGrace: true })
  assert.deepEqual(mark('08:01:00', null), { kind: 'not_here' })
})
test('an approved late arrival counts from the time that was approved', () => {
  const due = dueAt(eight, absencesOf([{ pto_type: 'arrive_late', start_time: '00:00:00', end_time: '10:00:00' }]))
  eq(due, 600)
  eq(readMark({ not_here_at: at('08:01:00'), here_at: at('09:58:00') }, due, TZ).kind, 'on_time')
  eq(readMark({ not_here_at: at('08:01:00'), here_at: at('10:07:00') }, due, TZ).minutes, 7)
  eq(dueAt(eight, absencesOf([{ pto_type: 'partial', start_time: '10:00:00', end_time: '12:00:00' }])), eight)
  eq(readMark({ not_here_at: at('23:01:00'), here_at: '2026-12-29T06:02:00Z' }, 23 * 60, TZ).minutes, 62) // past midnight
})

test('who is here right now: inside the shift and not off right now', () => {
  const off = absencesOf([{ pto_type: 'leave_early', start_time: '14:00:00', end_time: null }])
  assert.deepEqual([479, 480, 989, 990].map((m) => inBuilding(day, [], m)), [false, true, true, false])
  assert.deepEqual([839, 840].map((m) => inBuilding(day, off, m)), [true, false])
  const night = { start_time: '22:00:00', end_time: '06:30:00' }
  assert.deepEqual([1330, 60, 389, 390, 700].map((m) => inBuilding(night, [], m)), [true, true, true, false, false])
})
test('where someone should be: not in yet, out for a while, or gone for the day', () => {
  const at = (rows, ...mins) => mins.map((m) => presenceAt(day, absencesOf(rows), m)).join()
  eq(at([], 479, 480, 989, 990), 'before,in,in,gone')
  eq(at([{ pto_type: 'leave_early', start_time: '12:00:00', end_time: null }], 719, 720, 1000), 'in,gone,gone')
  eq(at([{ pto_type: 'arrive_late', start_time: '00:00:00', end_time: '10:00:00' }], 470, 480, 599, 600), 'before,out,out,in')
  eq(at([{ pto_type: 'partial', start_time: '10:00:00', end_time: '12:00:00' }], 599, 600, 720), 'in,out,in')
  // Off from 2 to the end of the shift: not coming back. Two absences in a row are one.
  eq(at([{ pto_type: 'partial', start_time: '14:00:00', end_time: '16:30:00' }], 839, 840), 'in,gone')
  eq(at([{ pto_type: 'partial', start_time: '10:00:00', end_time: '12:00:00' }, { pto_type: 'leave_early', start_time: '12:00:00', end_time: null }], 600), 'gone')
  eq(at([{ pto_type: 'call_in' }], 600), 'gone')
  const night = { start_time: '22:00:00', end_time: '06:30:00' }
  eq([60, 390, 1319, 1320].map((m) => presenceAt(night, [], m)).join(), 'in,before,before,in')
  eq(presenceAt(null, [], 600), 'gone')
})
test('at lunch or on a break, and until when', () => {
  assert.deepEqual([719, 720, 749, 750].map((m) => pauseAt(day, m)?.until ?? null), [null, 750, 750, null])
  eq(pauseAt(day, 730).name, 'Lunch')
})
test('where they are now, and until when', () => {
  const slots = { '08:00': { assignment: 'Pick' }, '08:15': { assignment: 'Pick' }, '08:30': { assignment: '' }, '08:45': { assignment: 'X4' } }
  assert.deepEqual(assignmentAt(slots, 487), { job: 'Pick', until: 510 })
  eq(assignmentAt(slots, 515), null)
})

test('what the printed PTO calendar says beside a name: the request, never the reason', async () => {
  const { printedRequest, printedTimeOff } = await loadTs('utils/requestDisplay.ts')
  assert.deepEqual([
    printedRequest({ request_type: 'shift_swap', requested_shift_name: '12pm' }), printedRequest({ request_type: 'leave_on_time' }),
    printedRequest({ request_type: 'leave_early', start_time: '14:30:00' }), printedRequest({ request_type: 'pto_full_day' }),
  ], ['Shift swap to 12pm', 'Leaves on time', 'Leaves early 2:30 PM', 'Off'])
  assert.deepEqual([
    { pto_type: 'call_in' }, { pto_type: 'leave' }, { pto_type: 'full_day', is_protected_sick: true },
    { pto_type: 'arrive_late', start_time: '00:00:00', end_time: '09:00:00' }, { pto_type: 'partial', start_time: '09:00:00', end_time: '14:00:00' },
  ].map(printedTimeOff), ['Off', 'Off', 'Off', 'Arrives late 9 AM', 'Off 9 AM – 2 PM'])
})
