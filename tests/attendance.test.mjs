/** Taking attendance, late history and two leads saving one day, through the real API. `npm run check` */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { ready, db, sql, one, as, makeSite } from './helpers.mjs'

const eq = assert.equal
const ok = (r, status = 200) => { eq(r.status, status, JSON.stringify(r.body)); return r.body }
const skip = ready ? false : 'needs a running app: npm run check'
/** Today where the test's team is (teams.timezone, Central by default). */
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date())

let a, b, boss, lead, other, shift, job
const people = {}
const add = async (table, row) => (await one(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, Object.values(row))).id
before(async () => {
  if (!ready) return
  await db.connect()
  ;[a, b] = [await makeSite('Standup DC', ['supervisor', 'lead', 'kiosk', 'viewer']), await makeSite('Elsewhere Standup', ['lead'])]
  ;[boss, lead, other] = await Promise.all([as(a.supervisor), as(a.lead), as(b.lead)])
  shift = await add('shifts', { name: '8AM', start_time: '08:00', end_time: '16:30', team_id: a.teamId })
  job = await add('job_functions', { name: 'Pick', team_id: a.teamId })
  for (const n of ['Ann', 'Ben', 'Cal']) {
    people[n] = await add('employees', { first_name: n, last_name: 'Test', shift_id: shift, team_id: a.teamId })
    await db.query('INSERT INTO employee_training (employee_id, job_function_id, team_id) VALUES ($1, $2, $3)', [people[n], job, a.teamId])
  }
})
after(() => db?.end())

const mark = (who, state, seconds_ago = 0, more = {}) => ({ kind: 'shift', shift_id: shift, marks: [{ employee_id: people[who], state, seconds_ago }], ...more })
const of = (check, who) => check.marks.find((m) => m.employee_id === people[who])

test('a stand-up: Not here, then Here keeps both times; undo steps back; twice changes nothing', { skip }, async () => {
  let c = ok(await lead('POST', '/api/attendance/mark', mark('Ann', 'not_here', 600)))
  eq(c.shift_name, '8AM')
  assert.ok(Math.abs(Date.now() - 600_000 - Date.parse(of(c, 'Ann').not_here_at)) < 5000, 'the time it was pressed, not sent')
  c = ok(await lead('POST', '/api/attendance/mark', mark('Ann', 'here', 60)))
  const { here_at, not_here_at } = of(c, 'Ann')
  assert.ok(here_at && not_here_at)
  c = ok(await boss('POST', '/api/attendance/mark', mark('Ann', 'here')))
  eq(of(c, 'Ann').here_at, here_at)
  c = ok(await boss('POST', '/api/attendance/mark', mark('Ann', 'not_here')))
  eq(of(c, 'Ann').here_at, here_at, 'a second lead cannot turn Here into Not here')
  for (let i = 0; i < 2; i++) c = ok(await lead('POST', '/api/attendance/mark', mark('Ann', 'undo_here'))) // sent twice: one step back
  assert.deepEqual([of(c, 'Ann').here_at, of(c, 'Ann').not_here_at], [null, not_here_at])
  c = ok(await lead('POST', '/api/attendance/mark', mark('Ann', 'undo_not_here')))
  eq(of(c, 'Ann'), undefined)
  eq((await one("SELECT count(*)::int AS n FROM attendance_checks WHERE team_id = $1 AND kind = 'shift'", [a.teamId])).n, 1)
})

test('roll calls: an id from the phone, as many as needed, never another team’s', { skip }, async () => {
  const id = randomUUID()
  const roll = (check_id, employee_id = people.Ben) => ({ kind: 'roll_call', check_id, marks: [{ employee_id, state: 'here', seconds_ago: 0 }] })
  ok(await lead('POST', '/api/attendance/mark', roll(id)))
  eq(ok(await lead('POST', '/api/attendance/mark', roll(id, people.Cal))).marks.length, 2)
  ok(await lead('POST', '/api/attendance/mark', roll(randomUUID())))
  eq(ok(await lead('GET', `/api/attendance/${TODAY}`)).filter((c) => c.kind === 'roll_call').length, 2)
  const theirs = await add('employees', { first_name: 'Dee', last_name: 'Else', team_id: b.teamId })
  eq((await other('POST', '/api/attendance/mark', roll(id, theirs))).status, 404)
  eq((await other('POST', '/api/attendance/mark', roll(randomUUID()))).status, 400)
  eq((await other('POST', '/api/attendance/mark', { ...mark('Ben', 'here'), marks: [{ employee_id: theirs, state: 'here', seconds_ago: 0 }] })).status, 400)
  assert.deepEqual(ok(await other('GET', `/api/attendance/${TODAY}`)), [])
})

test('refused: too long ago, nonsense, the kiosk and View only', { skip }, async () => {
  eq((await lead('POST', '/api/attendance/mark', mark('Ben', 'here', 13 * 3600))).status, 400)
  eq((await lead('POST', '/api/attendance/mark', mark('Ben', 'here', -5))).status, 400)
  eq((await lead('POST', '/api/attendance/mark', mark('Ben', 'gone'))).status, 400)
  eq((await lead('POST', '/api/attendance/mark', { kind: 'shift', shift_id: shift, marks: [] })).status, 400)
  for (const who of [a.kiosk, a.viewer]) {
    const them = await as(who)
    eq((await them('POST', '/api/attendance/mark', mark('Ben', 'here'))).status, 403)
    eq((await them('GET', `/api/attendance/${TODAY}`)).status, 403)
  }
})

test('late history: supervisors only, a call-in is no lateness, a wrong mark can be removed and is logged', { skip }, async () => {
  const past = async (date, not, here) => {
    const check_id = await add('attendance_checks', { team_id: a.teamId, kind: 'shift', check_date: date, shift_id: shift, shift_name: '8AM', shift_start: '08:00' })
    return add('attendance_marks', { check_id, team_id: a.teamId, employee_id: people.Cal, not_here_at: not && `${date} ${not}-06`, here_at: here && `${date} ${here}-06` })
  }
  await past('2026-12-01', null, '08:20') // the lead started late
  await past('2026-12-02', '08:01', '08:04')
  const wrong = await past('2026-12-03', '08:01', '08:30')
  await past('2026-12-04', '08:01', null)
  await past('2026-12-07', '08:01', null)
  await db.query("INSERT INTO pto_days (employee_id, team_id, pto_date, pto_type) VALUES ($1, $2, '2026-12-07', 'call_in')", [people.Cal, a.teamId])
  const seen = async (who) => ok(await who('GET', `/api/employees/${people.Cal}/overview?from=2026-12-01&to=2026-12-10`)).standUps
  eq(await seen(lead), null)
  const h = await seen(boss)
  assert.deepEqual([h.onTime, h.late, h.overGrace, h.notHere], [1, 2, 1, 1])
  assert.deepEqual(h.entries.map((e) => [e.date, e.meaning.minutes ?? null]), [['2026-12-04', null], ['2026-12-03', 30], ['2026-12-02', 4]])
  eq((await lead('GET', '/api/attendance/2026-12-03')).status, 403)
  eq(ok(await boss('GET', '/api/attendance/2026-12-03')).length, 1)
  eq((await lead('DELETE', `/api/attendance/marks/${wrong}`)).status, 403)
  eq((await other('DELETE', `/api/attendance/marks/${wrong}`)).status, 403)
  ok(await boss('DELETE', `/api/attendance/marks/${wrong}`))
  eq((await seen(boss)).late, 1)
  assert.match((await one("SELECT summary FROM audit_log WHERE entity_type = 'attendance_mark' AND entity_id = $1", [wrong])).summary, /late arrival at the 8AM stand-up/)
})

test('two leads, one day: the second Save is stopped, named, and changes nothing', { skip }, async () => {
  const DAY = '2027-03-03'
  const row = (who, start, end) => ({ employee_id: people[who], job_function_id: job, shift_id: shift, schedule_date: DAY, start_time: start, end_time: end })
  const save = (who, assignments, seen_ids) => who('POST', '/api/schedule/replace', { date: DAY, assignments, seen_ids })
  const first = ok(await save(lead, [row('Ann', '08:00', '10:00')], [])).inserted.map((r) => r.id)
  const late = await save(boss, [row('Ben', '08:00', '10:00')], [])
  eq(late.status, 409)
  eq(late.body.data.saved_by, 'Standup DC lead')
  assert.deepEqual((await sql('SELECT employee_id FROM schedule_assignments WHERE schedule_date = $1 AND team_id = $2', [DAY, a.teamId])).map((r) => r.employee_id), [people.Ann])
  ok(await save(boss, [row('Ann', '08:00', '10:00'), row('Ben', '08:00', '10:00')], first))
  // The builder asks before it replaces a day, and says nothing about what it saw.
  ok(await save(lead, [row('Cal', '08:00', '10:00')], undefined))
})

test('the PTO calendar shows a swap once, whoever made it, with the shift it is to', { skip }, async () => {
  const late = await add('shifts', { name: '12pm', start_time: '12:00', end_time: '20:30', team_id: a.teamId })
  const swap = (who, extra) => lead('POST', '/api/shift-swaps', { employee_id: people[who], swap_date: '2027-03-17', original_shift_id: shift, swapped_shift_id: late, notes: 'private-note', ...extra })
  ok(await swap('Cal'))
  const bySs = ok(await swap('Ann'))
  await add('schedule_requests', { employee_id: people.Ann, team_id: a.teamId, request_type: 'shift_swap', request_date: '2027-03-17', status: 'approved', original_shift_id: shift, requested_shift_id: late, created_swap_id: bySs.id })
  const c = ok(await lead('GET', '/api/pto-calendar?date_from=2027-03-15&date_to=2027-03-21'))
  assert.deepEqual(c.shift_swaps.map((s) => [s.employee_name, s.swap_date, s.shift_name]), [['Test, Cal', '2027-03-17', '12pm']])
  assert.deepEqual(c.requests.map((r) => [r.employee_name, r.requested_shift_name]), [['Test, Ann', '12pm']])
  assert.ok(!JSON.stringify(c.shift_swaps).includes('private-note'))
})

test('who was on the team that day: not before they start, still there until they left', { skip }, async () => {
  await db.query("UPDATE employees SET start_date = '2027-03-10' WHERE id = $1", [people.Ann])
  await db.query('UPDATE employees SET is_active = false WHERE id = $1', [people.Ben])
  await db.query("INSERT INTO employee_separations (employee_id, team_id, last_day, reason) VALUES ($1, $2, '2027-03-05', 'other')", [people.Ben, a.teamId])
  const on = async (d) => ok(await lead('GET', `/api/employees?on=${d}`)).map((e) => e.first_name).sort().join()
  eq(await on('2027-03-05'), 'Ben,Cal')
  eq(await on('2027-03-08'), 'Cal')
  eq(await on('2027-03-10'), 'Ann,Cal')
  eq((await lead('GET', '/api/employees?on=soon')).status, 400)
})
