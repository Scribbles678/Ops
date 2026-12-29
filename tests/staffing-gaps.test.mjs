/** The Staffing Outlook's counting (utils/staffingGaps.ts), against days small enough to work out by hand. */
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadTs } from './load-ts.mjs'

const { daySlots, gapsOf } = await loadTs('utils/staffingGaps.ts')

const SHIFTS = [
  { id: 'am', name: '8AM', start_time: '08:00', end_time: '16:30', lunch_start: '12:30', lunch_end: '13:00', break_1_start: '09:45', break_1_end: '10:00' },
  { id: 'pm', name: '12pm', start_time: '12:00', end_time: '20:30', lunch_start: '16:00', lunch_end: '16:30', break_1_start: '13:45', break_1_end: '14:00' },
]
const JOBS = ['Pick', 'Pack', 'TL'].map((name) => ({ id: name, name }))
/** Targets as { Pick: { 8: 2 } }: job, hour, people. */
const targets = (want) => Object.entries(want).flatMap(([job, hours]) => Object.entries(hours).map(([h, headcount]) => ({ job_function_id: job, hour_start: `${String(h).padStart(2, '0')}:00:00`, headcount })))
const hours = (from, to, n) => Object.fromEntries(Array.from({ length: to - from }, (_, i) => [from + i, n]))
/** People as { Ann: ['am', 'Pick'] }: shift, then the jobs they're trained on. */
const day = (people, want, more = {}) => daySlots({
  employees: Object.entries(people).map(([id, [shift_id]]) => ({ id, first_name: id, last_name: id, shift_id, is_active: true })),
  training: Object.fromEntries(Object.entries(people).map(([id, [, ...jobs]]) => [id, jobs])),
  jobFunctions: JOBS, shifts: SHIFTS, staffingTargets: targets(want), preferredAssignments: {}, ptoByEmployee: {}, ...more,
})
const clock = (slot) => `${Math.floor(slot / 4)}:${String((slot % 4) * 15).padStart(2, '0')}`
/** ["12:00-16:30 short 1 (3 needed, 2 in)"] */
const said = (slots) => gapsOf(slots).map((g) => `${clock(g.from)}-${clock(g.to)} short ${g.short} (${g.need} needed, ${g.in} in)`)

test('enough people all day: nothing is short', () => {
  assert.deepEqual(said(day({ Ann: ['am', 'Pick'], Bob: ['am', 'Pick'] }, { Pick: hours(8, 16, 2) })), [])
})

test('a gap between two shifts is short on every day, to the quarter hour', () => {
  // Two on 8AM until 4:30 PM, one on 12pm: from 4:30 to 6 PM two are needed and one is in.
  const staff = { Ann: ['am', 'Pick'], Bob: ['am', 'Pick'], Cy: ['pm', 'Pick'] }
  assert.deepEqual(said(day(staff, { Pick: hours(8, 18, 2) })), ['16:30-18:00 short 1 (2 needed, 1 in)'])
})

test("breaks and lunch don't count as a gap, and don't hide one", () => {
  const staff = { Ann: ['am', 'Pick'], Cy: ['pm', 'Pick'] }
  // Ann's break is 9:45 and her lunch 12:30; Cy's lunch is 4 PM.
  assert.deepEqual(said(day(staff, { Pick: hours(8, 20, 1) })), [])
  // Two are needed from 4 PM. Cy is at lunch until 4:30, when Ann leaves: short from 4:30, no later.
  assert.deepEqual(said(day(staff, { Pick: { 16: 2 } })), ['16:30-17:00 short 1 (2 needed, 1 in)'])
})

test('time off counts for the hours it covers', () => {
  const staff = { Ann: ['am', 'Pick'], Bob: ['am', 'Pick'] }
  const want = { Pick: hours(8, 16, 2) }
  assert.deepEqual(said(day(staff, want, { ptoByEmployee: { Ann: [{ pto_type: 'full_day' }] } })), ['8:00-16:00 short 1 (2 needed, 1 in)'])
  assert.deepEqual(said(day(staff, want, { ptoByEmployee: { Ann: [{ pto_type: 'leave_early', start_time: '14:00:00' }] } })), ['14:00-16:00 short 1 (2 needed, 1 in)'])
})

test('several people changing shift leave a gap on the shift they left', () => {
  const staff = { Ann: ['am', 'Pick'], Bob: ['am', 'Pick'], Cy: ['am', 'Pick'] }
  assert.deepEqual(said(day(staff, { Pick: hours(8, 16, 3) }, { swappedShiftByEmployee: { Ann: 'pm', Bob: 'pm' } })), ['8:00-12:00 short 2 (3 needed, 1 in)'])
})

test('people fill only what they are trained on, and are moved around to fit', () => {
  // Bob is the only one for Pack, so Ann must be the one on Pick, whoever comes first.
  assert.deepEqual(said(day({ Bob: ['am', 'Pick', 'Pack'], Ann: ['am', 'Pick'] }, { Pick: { 8: 1 }, Pack: { 8: 1 } })), [])
  // Three in for two places, and nobody for Pack.
  const [gap] = gapsOf(day({ Ann: ['am', 'Pick'], Bob: ['am', 'Pick'], Cy: ['am', 'Pick'] }, { Pick: { 8: 1 }, Pack: { 8: 1 } }))
  assert.equal(gap.short, 1)
  assert.deepEqual(gap.trained, [{ jobs: ['Pack'], need: 1, trained: 0 }])
})

test('two jobs that rely on the same one person: short, though each has someone', () => {
  const [gap] = gapsOf(day({ Ann: ['am', 'Pick', 'Pack'], Bob: ['am', 'TL'], Cy: ['am', 'TL'] }, { Pick: { 8: 1 }, Pack: { 8: 1 }, TL: { 8: 1 } }))
  assert.equal(gap.short, 1)
  assert.deepEqual(gap.trained.map((t) => t.jobs), [[]])
})

test('someone required on one job fills no other place', () => {
  const required = { preferredAssignments: { Ann: { TL: { is_required: true, blocks: [{ start_time: '08:00', end_time: '12:00', job_function_id: 'TL' }] } } } }
  const staff = { Ann: ['am', 'Pick', 'TL'], Bob: ['am', 'Pick'] }
  assert.deepEqual(said(day(staff, { Pick: hours(8, 14, 2) }, required)), ['8:00-12:00 short 1 (2 needed, 1 in)'])
})

test('numbered jobs are said as the one job they are', () => {
  const jobFunctions = ['Meter', 'Meter 1', 'Meter 2', 'Meter 3'].map((name) => ({ id: name, name }))
  const [gap] = gapsOf(day({ Ann: ['am', 'Meter'], Bob: ['am', 'Meter'] }, { Meter: { 8: 3 } }, { jobFunctions }))
  assert.equal(gap.short, 1)
  assert.deepEqual(gap.trained, [{ jobs: ['Meter'], need: 3, trained: 2 }])
})

test('300 random teams: the same answer as trying every group of jobs', () => {
  // The places nobody can fill are the most any group of jobs needs beyond the people who can do any of them.
  let s = 7
  const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n }
  for (let run = 0; run < 300; run++) {
    const names = ['Pick', 'Pack', 'TL']
    const people = Object.fromEntries(Array.from({ length: 1 + rnd(7) }, (_, i) => [`P${i}`, ['am', ...names.filter(() => rnd(2))]]))
    const need = names.map(() => rnd(4))
    const slot = day(people, Object.fromEntries(names.map((n, i) => [n, { 8: need[i] }])))[32]
    let short = 0
    for (let group = 1; group < 8; group++) {
      const jobs = names.filter((_, i) => group & (1 << i))
      const able = Object.values(people).filter((p) => p.slice(1).some((j) => jobs.includes(j))).length
      short = Math.max(short, jobs.reduce((sum, j) => sum + need[names.indexOf(j)], 0) - able)
    }
    assert.equal(slot.short, short, JSON.stringify({ people, need }))
  }
})
