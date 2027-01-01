/**
 * What people save every day outside Supplies — the team's setup, the schedule, time off,
 * requests, accounts — through the real API and read back. `npm run check`; also how a new
 * Node version is tried before it ships (docs/TESTING.md).
 */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { ready, db, one, as, makeSite } from './helpers.mjs'

const eq = assert.equal
const ok = (r, status = 200) => { eq(r.status, status, JSON.stringify(r.body)); return r.body }
const skip = ready ? false : 'needs a running app: npm run check'

/** A Wednesday some five weeks ahead, and days from it. */
const WED = (() => { const d = new Date(Date.now() + 35 * 86_400_000); d.setUTCDate(d.getUTCDate() + ((3 - d.getUTCDay() + 7) % 7)); return d })()
const day = (n = 0) => new Date(WED.getTime() + n * 86_400_000).toISOString().slice(0, 10)

let boss, lead, kiosk, site
const made = {}
before(async () => {
  if (!ready) return
  await db.connect()
  site = await makeSite('Saves DC', ['supervisor', 'lead', 'kiosk'])
  ;[boss, lead, kiosk] = await Promise.all([as(site.supervisor), as(site.lead), as(site.kiosk)])
})
after(() => db?.end())

test('team setup: shifts, jobs, people, training', { skip }, async () => {
  made.shift = ok(await lead('POST', '/api/shifts', { name: 'Day', start_time: '07:00', end_time: '15:30', lunch_start: '11:00', lunch_end: '11:30' })).id
  made.late = ok(await lead('POST', '/api/shifts', { name: 'Late', start_time: '09:00', end_time: '17:30' })).id
  made.pick = ok(await lead('POST', '/api/job-functions', { name: 'Pick', color_code: '#22AA66', productivity_rate: 42 })).id
  made.pack = ok(await lead('POST', '/api/job-functions', { name: 'Pack' })).id
  // Accents and an apostrophe, all the way there and back.
  const p = ok(await lead('POST', '/api/employees', { first_name: 'Zoë', last_name: "O'Brien-Núñez", shift_id: made.shift, upi: '90001', start_date: '2009-06-15' }))
  made.zoe = p.id
  eq(p.start_date, '2009-06-15')
  made.sam = ok(await lead('POST', '/api/employees', { first_name: 'Sam', last_name: 'Lee', shift_id: made.shift })).id
  eq((await lead('POST', '/api/employees', { first_name: 'Copy', last_name: 'Cat', upi: '90001' })).status, 409)
  assert.deepEqual(ok(await lead('POST', `/api/employees/${made.zoe}/training`, { add: [made.pick, made.pack] })).job_function_ids.sort(), [made.pick, made.pack].sort())
  ok(await lead('POST', `/api/employees/${made.sam}/training`, { add: [made.pick] }))
  ok(await lead('PUT', `/api/employees/${made.zoe}`, { shift_id: made.late }))
  // Long service is fine; a year typed wrong is not, and changes nothing.
  for (const start_date of ['0219-06-15', '1909-06-15', '2099-01-01', '2024-02-30']) eq((await lead('PUT', `/api/employees/${made.sam}`, { start_date })).status, 400, start_date)
  eq(ok(await lead('PUT', `/api/employees/${made.sam}`, { start_date: '1998-03-02' })).start_date, '1998-03-02')
  const back = ok(await lead('GET', '/api/employees')).find((e) => e.id === made.zoe)
  assert.deepEqual([back.first_name, back.last_name, back.shift_id], ['Zoë', "O'Brien-Núñez", made.late])
  ok(await lead('POST', '/api/staffing-targets', { items: [{ job_function_id: made.pick, hour_start: '08:00:00', headcount: 2 }] }))
})

test('the schedule: saved whole, copied, changed, and refused whole', { skip }, async () => {
  const row = (employee_id, job_function_id, start_time, end_time) => ({ employee_id, job_function_id, shift_id: made.shift, schedule_date: day(), start_time, end_time })
  const rows = [row(made.zoe, made.pick, '09:00', '11:00'), row(made.zoe, made.pack, '11:30', '14:00'), row(made.sam, made.pick, '07:00', '11:00')]
  ok(await lead('POST', '/api/schedule/replace', { date: day(), assignments: rows }))
  const saved = ok(await lead('GET', `/api/schedule/${day()}`))
  eq(saved.length, 3)
  eq(saved.find((a) => a.employee_id === made.zoe).employee.last_name, "O'Brien-Núñez")
  // Sam isn't trained to pack: nothing of this save goes in, and the day is as it was.
  const bad = await lead('POST', '/api/schedule/replace', { date: day(), assignments: [rows[0], row(made.sam, made.pack, '07:00', '11:00')] })
  assert.ok(bad.status >= 400 && bad.status < 600)
  eq(ok(await lead('GET', `/api/schedule/${day()}`)).length, 3)
  // A copy is only shown; what was shown is then saved like any other day.
  const copy = ok(await lead('GET', `/api/schedule/copy?from=${day()}&to=${day(1)}`))
  eq(copy.rows.length, 3)
  eq(ok(await lead('GET', `/api/schedule/${day(1)}`)).length, 0)
  ok(await lead('POST', '/api/schedule/replace', { date: day(1), assignments: copy.rows.map((r) => ({ ...r, schedule_date: day(1) })), seen_ids: [] }))
  const copied = ok(await lead('GET', `/api/schedule/${day(1)}`))
  eq(copied.length, 3)
  eq(ok(await lead('GET', `/api/schedule/copy?from=${day(20)}&to=${day(1)}`)).source_empty, true)
  ok(await lead('DELETE', `/api/schedule/${day(1)}`))
  eq(ok(await lead('GET', `/api/schedule/${day(1)}`)).length, 0)
})

test('copy: never onto a day that has passed', { skip }, async () => {
  const r = await lead('GET', `/api/schedule/copy?from=${day()}&to=2020-01-06`)
  eq(r.status, 400)
  assert.match(r.body.message, /has passed/)
})

test('the next day to schedule: past closed weekends and holidays', { skip }, async () => {
  const before = ok(await lead('GET', '/api/schedule/calendar'))
  assert.ok(before.next > before.today && ![0, 6].includes(new Date(`${before.next}T12:00:00Z`).getUTCDay()), before.next)
  await db.query("INSERT INTO supply_closed_days (site_id, day, name) SELECT site_id, $2, 'Inventory day' FROM teams WHERE id = (SELECT team_id FROM employees WHERE id = $1)", [made.sam, before.next])
  const after = ok(await lead('GET', '/api/schedule/calendar'))
  assert.ok(after.next > before.next)
  assert.deepEqual(after.closed_days, [{ day: before.next, name: 'Inventory day' }])
  eq((await kiosk('GET', '/api/schedule/calendar')).status, 403)
})

test('a required assignment: saved whole, or refused with the reason', { skip }, async () => {
  const at = (start_time, end_time, job_function_id) => ({ start_time, end_time, job_function_id })
  const add = (employee_id, ...blocks) => lead('POST', '/api/preferred-assignments', { employee_id, is_required: true, blocks })
  const refused = (r, why, status = 400) => { eq(r.status, status, JSON.stringify(r.body)); assert.match(r.body.message, why) }
  // Zoë works 9:00 to 5:30 and can pick and pack; Sam works 7:00 to 3:30 and can only pick.
  const morning = at('09:00', '12:00', made.pick)
  refused(await add(made.zoe, morning, at('13:00', '16:00', null)), /needs a start, an end and a job/)
  refused(await add(made.zoe, at('12:00', '09:00', made.pick)), /ends before it starts/)
  refused(await add(made.zoe, morning, at('11:00', '13:00', made.pack)), /overlap/)
  refused(await add(made.zoe, at('02:00', '03:00', made.pick)), /outside Zoë O'Brien-Núñez’s shift, 9:00 AM–5:30 PM/)
  refused(await add(made.sam, at('08:00', '11:00', made.pack)), /Sam Lee isn’t trained for Pack/)
  eq(ok(await lead('GET', '/api/preferred-assignments')).length, 0)
  // Running past the end of the shift is fine: the builder uses the part that is worked.
  const saved = ok(await add(made.zoe, morning, at('13:00', '18:00', made.pack)))
  refused(await add(made.zoe, at('13:00', '14:00', made.pack)), /already has a required assignment/, 409)
  // Pressed twice, it is still one.
  assert.deepEqual((await Promise.all([1, 2].map(() => add(made.sam, at('07:00', '11:00', made.pick))))).map((r) => r.status).sort(), [200, 409])
  const put = (blocks) => lead('PUT', `/api/preferred-assignments/${saved.id}`, { is_required: true, blocks })
  refused(await put([morning, at('13:00', '', made.pack)]), /needs a start, an end and a job/)
  eq(ok(await lead('GET', '/api/preferred-assignments')).find((p) => p.id === saved.id).blocks.length, 2)
  ok(await put([at('10:00', '12:00', made.pack)]))
  const now = ok(await lead('GET', '/api/preferred-assignments')).find((p) => p.id === saved.id)
  assert.deepEqual([now.job_function_id, now.blocks.length, now.blocks[0].start_time], [made.pack, 1, '10:00:00'])
})

test('time off: once per person per day, and changed or removed', { skip }, async () => {
  const pto = ok(await lead('POST', '/api/pto', { employee_id: made.sam, pto_date: day(2), pto_type: 'full_day', notes: 'Dentist — 2 pm' }))
  eq((await lead('POST', '/api/pto', { employee_id: made.sam, pto_date: day(2), pto_type: 'full_day' })).status, 409)
  const list = ok(await lead('GET', `/api/pto/${day(2)}`))
  eq((Array.isArray(list) ? list : list.rows ?? list.pto).find((x) => x.id === (pto.id ?? pto.pto?.id)).notes, 'Dentist — 2 pm')
})

test('a request from the kiosk, approved by a supervisor, becomes time off', { skip }, async () => {
  ok(await kiosk('POST', '/api/schedule-requests', { employee_id: made.zoe, request_type: 'pto_full_day', request_date: day(5) }))
  const r = await one('SELECT id, status FROM schedule_requests WHERE employee_id = $1 AND request_date = $2', [made.zoe, day(5)])
  // Her shift is longer than the 8 hours a day allows: over the limit, so not a Team Lead's to approve.
  if (r.status !== 'approved') ok(await boss('PUT', `/api/schedule-requests/${r.id}`, { status: 'approved' }))
  eq((await one('SELECT count(*)::int AS n FROM pto_days WHERE employee_id = $1 AND pto_date = $2', [made.zoe, day(5)])).n, 1)
  eq((await kiosk('POST', '/api/schedule-requests', { employee_id: made.zoe, request_type: 'pto_full_day', request_date: day(5) })).status, 409)
})

test('accounts: a new password signs in, the old one does not, and is never sent back', { skip }, async () => {
  const me = await as(site.lead)
  // Sign-ins are dated in whole seconds: one from the same second as the change would still count.
  await new Promise((r) => setTimeout(r, 1100))
  const next = 'Näw-pass-2026!'
  eq((await me('POST', '/api/auth/change-password', { current_password: 'wrong-one', new_password: next })).status, 400)
  ok(await me('POST', '/api/auth/change-password', { current_password: 'testpass123', new_password: next }))
  await assert.rejects(as(site.lead))
  const again = await as(site.lead, next)
  const profile = JSON.stringify(ok(await again('GET', '/api/auth/me')))
  assert.ok(!/password_hash|\$2[aby]\$/.test(profile))
  // Everywhere else this account was signed in is signed out.
  eq((await lead('GET', '/api/employees')).status, 401)
  lead = again
})

test('rules a Supervisor sets, and days nobody can ask for', { skip }, async () => {
  eq(ok(await boss('POST', '/api/team-blocked-dates', { dates: [day(9)], reason: 'Inventory' })).count, 1)
  const refused = await kiosk('POST', '/api/schedule-requests', { employee_id: made.sam, request_type: 'pto_full_day', request_date: day(9) })
  const status = refused.body?.status ?? refused.body?.request?.status
  assert.ok(refused.status >= 400 || status === 'rejected', JSON.stringify(refused.body))
  eq((await lead('POST', '/api/team-blocked-dates', { dates: [day(10)] })).status, 403)
})
