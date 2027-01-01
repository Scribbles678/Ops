/** The Employee Overview through the real API: who sees which note, and attendance day by day. `npm run check` */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { ready, db, one, as, makeSite } from './helpers.mjs'
import { loadTs } from './load-ts.mjs'

const eq = assert.equal
const ok = (r, status = 200) => { eq(r.status, status, JSON.stringify(r.body)); return r.body }
const skip = ready ? false : 'needs a running app: npm run check'
const add = async (table, row) => (await one(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, Object.values(row))).id
/** The day `n` days before today where the test's team is (Central by default). */
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date())
const ago = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)

let a, boss, lead, shift, ann, ben
before(async () => {
  if (!ready) return
  await db.connect()
  a = await makeSite('Overview DC', ['supervisor', 'lead'])
  ;[boss, lead] = await Promise.all([as(a.supervisor), as(a.lead)])
  shift = await add('shifts', { name: '8AM', start_time: '08:00', end_time: '16:30', team_id: a.teamId })
  ann = await add('employees', { first_name: 'Ann', last_name: 'Test', shift_id: shift, team_id: a.teamId, start_date: '2026-11-03' })
  ben = await add('employees', { first_name: 'Ben', last_name: 'Test', shift_id: shift, team_id: a.teamId, start_date: '2026-01-05' })
})
after(() => db?.end())

const overview = async (who, from = '2026-11-01', to = '2026-12-31', id = ann) => ok(await who('GET', `/api/employees/${id}/overview?from=${from}&to=${to}`))

test("supervisors' notes: a lead is told how many, and can't read, change or delete one", { skip }, async () => {
  const write = async (who, body) => ok(await who('POST', '/api/performance/notes', { employee_id: ann, note_date: '2026-12-01', category: 'concern', body })).id
  const theirs = await write(boss, 'secret from the boss')
  const mine = await write(lead, 'seen by everyone')
  const idOf = async (email) => (await one('SELECT id FROM user_profiles WHERE email = $1', [email])).id
  // From before the column: by the writer's role now, and nobody to ask means hidden.
  const old = (body, created_by) => add('performance_notes', { employee_id: ann, team_id: a.teamId, note_date: '2026-12-02', body, created_by })
  await old('old lead note', await idOf(a.lead))
  await old('old secret', await idOf(a.supervisor))
  await old('old secret, writer gone', null)

  const seen = await overview(lead)
  assert.deepEqual(seen.performance.notes.map((n) => n.body).sort(), ['old lead note', 'seen by everyone'])
  eq(seen.performance.hiddenNotes, 3)
  assert.ok(!JSON.stringify(seen).includes('secret'))
  const list = ok(await lead('GET', `/api/performance/notes?employee_id=${ann}`))
  assert.ok(list.length === 2 && !JSON.stringify(list).includes('secret'))
  eq((await lead('PUT', `/api/performance/notes/${theirs}`, { body: 'changed' })).status, 404)
  eq((await lead('DELETE', `/api/performance/notes/${theirs}`)).status, 404)
  eq((await one('SELECT body FROM performance_notes WHERE id = $1', [theirs])).body, 'secret from the boss')

  const all = (await overview(boss)).performance
  assert.deepEqual([all.notes.length, all.notes.filter((n) => n.supervisors_only).length, all.hiddenNotes], [5, 3, 0])
  // Promoted: what they wrote as a lead stays visible. A supervisor correcting it doesn't hide it either.
  ok(await boss('PUT', `/api/performance/notes/${mine}`, { category: 'general' }))
  await db.query('UPDATE user_profiles SET is_team_lead = false, is_admin = true WHERE email = $1', [a.lead])
  eq((await overview(boss)).performance.notes.find((n) => n.id === mine).supervisors_only, false)
  await db.query('UPDATE user_profiles SET is_team_lead = true, is_admin = false WHERE email = $1', [a.lead])
  ok(await lead('DELETE', `/api/performance/notes/${mine}`))
})

// ---- attendance day by day -----------------------------------------------------------------
/** A stand-up with these people on it: { Ann: ['08:01', '08:09'] } is Not here, then Here. */
const standUp = async (date, marks) => {
  const check_id = await add('attendance_checks', { team_id: a.teamId, kind: 'shift', check_date: date, shift_id: shift, shift_name: '8AM', shift_start: '08:00' })
  const at = (t) => t && one(`SELECT ($1 || ' ' || $2)::timestamp AT TIME ZONE 'America/Chicago' AS at`, [date, t]).then((r) => r.at)
  for (const [who, [not, here]] of Object.entries(marks)) {
    await add('attendance_marks', { check_id, team_id: a.teamId, employee_id: { ann, ben }[who], not_here_at: await at(not), here_at: await at(here) })
  }
}
const off = (employee_id, pto_date, pto_type, start_time = null, end_time = null) => add('pto_days', { employee_id, team_id: a.teamId, pto_date, pto_type, start_time, end_time })

test('every working day has one answer, and the team is beside it', { skip }, async () => {
  const ON_TIME = [null, '07:58']
  await standUp('2026-11-09', { ann: ON_TIME, ben: ON_TIME }) // Monday: the team's first
  await standUp('2026-11-10', { ann: ['08:00', '08:09'], ben: ON_TIME })
  await standUp('2026-11-11', { ann: ['08:00', null], ben: ON_TIME })
  await standUp('2026-11-12', { ann: ['08:00', null], ben: ON_TIME })
  await off(ann, '2026-11-12', 'call_in')
  await off(ann, '2026-11-13', 'full_day')
  await db.query("INSERT INTO supply_closed_days (site_id, day, name) SELECT site_id, '2026-11-17', 'Founders Day' FROM teams WHERE id = $1", [a.teamId])
  await add('employee_leaves', { employee_id: ann, team_id: a.teamId, start_date: '2026-11-18', end_date: '2026-11-19' })

  eq((await overview(lead, '2026-11-01', '2026-11-20')).standUps, null)
  const { standUps: s } = await overview(boss, '2026-11-01', '2026-11-20')
  assert.deepEqual(s.days.map((d) => `${d.date.slice(8)} ${d.state}${d.minutes ? ` ${d.minutes}` : ''}`),
    ['20 not_taken', '19 leave', '18 leave', '17 closed', '16 not_taken', '13 off', '12 call_in', '11 not_here', '10 late 9', '09 on_time'])
  assert.deepEqual([s.onTime, s.late, s.overGrace, s.notHere], [1, 1, 1, 1])
  assert.deepEqual([s.team.onTime, s.team.late, s.team.notHere], [5, 1, 1])
  // Nothing before they started, and nothing after today.
  eq((await overview(boss, '2000-01-01', '2100-01-01')).standUps.days.at(-1).date, '2026-11-09')
  assert.ok((await overview(boss, '2000-01-01', '2100-01-01')).standUps.days[0].date <= TODAY)
})

test('to look at: late with no point, and not here with nothing recorded, in the last two weeks', { skip }, async () => {
  const now = async () => (await overview(boss, '2026-11-01', '2026-11-02')).standUps.toLookAt.map((s) => s.date) // whatever period is picked
  await standUp(ago(2), { ben: [null, '07:58'], ann: ['08:00', '08:12'] })
  await standUp(ago(3), { ann: ['08:00', '08:04'] }) // small
  await standUp(ago(4), { ann: ['08:00', null] })
  await standUp(ago(5), { ann: ['08:00', null] })
  await off(ann, ago(5), 'leave_early', '12:00') // part of the day was recorded
  await standUp(ago(20), { ann: ['08:00', '08:30'] })
  assert.deepEqual(await now(), [ago(2), ago(4)])
  ok(await boss('POST', '/api/attendance-points', { employee_id: ann, point_date: ago(2), points: 0.5 }))
  ok(await boss('POST', '/api/pto', { employee_id: ann, pto_date: ago(4), pto_type: 'call_in' }))
  assert.deepEqual(await now(), [])
})

// ---- what the page works out, no app needed ---------------------------------------------------
const late = (date, minutes) => ({ id: date, date, shift: '8AM', partOff: false, meaning: { kind: 'late', minutes, overGrace: minutes > 5 } })
const missing = (date, partOff = false) => ({ id: date, date, shift: '8AM', partOff, meaning: { kind: 'not_here' } })

test('one list: a point sits on the day it is for, and only what needs something is offered', async () => {
  const { attendanceRows, pointForStandUp } = await loadTs('utils/employeeOverview.ts')
  const point = (id, point_date, points = 0.5) => ({ id, point_date, points, notes: null, logged_by: null })
  const rows = attendanceRows(
    [late('2026-12-28', 9), missing('2026-12-18'), late('2026-12-14', 22), late('2026-12-07', 3), missing('2026-12-03', true)],
    [{ date: '2026-12-21', notes: 'called at 7:40', sick: false }, { date: '2026-12-22', notes: null, sick: true }],
    [point('a', '2026-12-14'), point('b', '2026-12-10'), point('c', '2026-12-10', 1)])
  assert.deepEqual(rows.map((r) => [r.date.slice(8), r.text, r.points.map((p) => p.id).join(''), r.next]), [
    ['28', '9 min late', '', 'point'], ['22', 'Call-in', '', null], ['21', 'Call-in', '', 'point'], ['18', 'Not here', '', 'call_in'],
    ['14', '22 min late', 'a', null], ['10', '', 'bc', null], ['07', '3 min late', '', null], ['03', 'Not here', '', 'point']])
  assert.deepEqual(pointForStandUp(late('2026-12-28', 9)), { date: '2026-12-28', about: '9 min late', points: 0.5 })
  eq(pointForStandUp(missing('2026-12-18')).points, 1)
})

test('periods are as long as they say, a weekday is only named when it means something, and weeks line up', async () => {
  const { periodRange, mostlyOneDay, calendarWeeks, fmtPoints, onTimePct } = await loadTs('utils/employeeOverview.ts')
  const today = new Date(2027, 0, 1)
  assert.deepEqual(periodRange('7d', today), { from: '2026-12-26', to: '2027-01-01' })
  assert.deepEqual(periodRange('12mo', today), { from: '2026-01-02', to: '2027-01-01' })
  eq(mostlyOneDay(['2026-12-28'], 'late days'), '') // once said "Pattern: 100%"
  eq(mostlyOneDay(['2026-12-28', '2026-12-21', '2026-12-15', '2026-12-16'], 'late days'), '')
  eq(mostlyOneDay(['2026-12-28', '2026-12-21', '2026-12-14', '2026-12-16'], 'late days'), '3 of the 4 late days were Mondays.')
  eq(mostlyOneDay(['2026-12-28', '2026-12-21', '2026-12-14', '2026-12-07'], 'late days'), 'All 4 late days were Mondays.')
  const day = (date) => ({ date, state: 'on_time' })
  const c = calendarWeeks([day('2026-12-29'), day('2026-12-25'), day('2026-12-21')])
  assert.deepEqual([c.columns, c.weeks.map((w) => [w.start, w.days.map((d) => d?.date.slice(8) ?? '')])], [[1, 2, 3, 4, 5], [['2026-12-28', ['', '29', '', '', '']], ['2026-12-21', ['21', '', '', '', '25']]]])
  assert.deepEqual(calendarWeeks([day('2026-12-26')]).columns, [1, 2, 3, 4, 5, 6])
  assert.deepEqual([0, 0.5, 1, 1.5].map(fmtPoints), ['0', '½', '1', '1½'])
  assert.deepEqual([onTimePct({ onTime: 3, late: 1, notHere: 0 }), onTimePct({ onTime: 0, late: 0, notHere: 0 })], [75, null])
})
