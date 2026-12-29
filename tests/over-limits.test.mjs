/**
 * Going over the time-off limits (docs/PTO-AND-REQUESTS.md): Supervisors and above may, and
 * it's logged with what they went over; a Team Lead and the kiosk may not, by any way in.
 * What already happened (a call-in, someone gone home sick) is recorded whatever the limits.
 */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { ready, db, sql, one, as, makeSite } from './helpers.mjs'

const eq = assert.equal
const ok = (r, status = 200) => { eq(r.status, status, JSON.stringify(r.body)); return r.body }
const skip = ready ? false : 'needs a running app: npm run check'

/** A Monday some five weeks ahead, and days from it. */
const MON = (() => { const d = new Date(Date.now() + 35 * 86_400_000); d.setUTCDate(d.getUTCDate() + ((1 - d.getUTCDay() + 7) % 7)); return d })()
const day = (n = 0) => new Date(MON.getTime() + n * 86_400_000).toISOString().slice(0, 10)
const [BLOCKED, FULL, FREE, SATURDAY] = [day(0), day(1), day(2), day(5)]

let site, boss, lead, kiosk, shift
let made = 0
const person = async () => (await one(`INSERT INTO employees (first_name, last_name, shift_id, team_id, is_active) VALUES ('Pat', $1, $2, $3, true) RETURNING id`, [`Number ${++made}`, shift, site.teamId])).id
const ask = async (who, date, more = {}) => who('POST', '/api/schedule-requests', { employee_id: await person(), request_type: 'pto_full_day', request_date: date, ...more })
const add = async (who, date, more = {}) => who('POST', '/api/pto', { employee_id: await person(), pto_date: date, pto_type: 'full_day', is_unplanned: false, ...more })
const lastLog = async () => (await one('SELECT summary FROM audit_log WHERE team_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1', [site.teamId])).summary
const rows = async (date) => (await one('SELECT count(*)::int AS n FROM pto_days WHERE team_id = $1 AND pto_date = $2', [site.teamId, date])).n

before(async () => {
  if (!ready) return
  await db.connect()
  site = await makeSite('Limits DC', ['supervisor', 'lead', 'kiosk'])
  ;[boss, lead, kiosk] = await Promise.all([as(site.supervisor), as(site.lead), as(site.kiosk)])
  shift = (await one(`INSERT INTO shifts (name, start_time, end_time, lunch_start, lunch_end, team_id) VALUES ('Day', '07:00', '15:30', '11:00', '11:30', $1) RETURNING id`, [site.teamId])).id
  ok(await boss('POST', '/api/team-blocked-dates', { dates: [BLOCKED], reason: 'Inventory' }))
  eq(ok(await ask(kiosk, FULL)).status, 'approved') // the day's 8 hours
})
after(() => db?.end())

test('the form refuses everyone first, and says why', { skip }, async () => {
  for (const who of [boss, lead, kiosk]) {
    const b = ok(await ask(who, BLOCKED))
    assert.deepEqual([b.status, b.request.rejection_reason], ['rejected', 'Requests not allowed on this date: Inventory'])
    assert.match(ok(await ask(who, FULL)).request.rejection_reason, /8h of 8h used, this needs 8h/)
  }
})

test('Approve on a refused request: a Supervisor can, a Team Lead cannot', { skip }, async () => {
  for (const [date, why] of [[BLOCKED, /Inventory/], [FULL, /of 8h used/]]) {
    const { request } = ok(await ask(kiosk, date))
    const before = await rows(date)
    const no = await lead('PUT', `/api/schedule-requests/${request.id}`, { status: 'approved' })
    eq(no.status, 403)
    assert.match(no.body.message, why)
    assert.match(no.body.message, /Only a Supervisor or above/)
    eq(await rows(date), before)
    eq(ok(await boss('PUT', `/api/schedule-requests/${request.id}`, { status: 'approved' })).status, 'approved')
    eq(await rows(date), before + 1)
    assert.match(await lastLog(), /over the limits/)
    assert.match(await lastLog(), why)
  }
})

test('a Team Lead still approves what fits by now, and notice counts from when it was asked for', { skip }, async () => {
  const { request } = ok(await ask(kiosk, FREE, { override: undefined }))
  eq(request.status, 'approved')
  ok(await lead('PUT', `/api/schedule-requests/${request.id}`, { status: 'rejected' }))
  eq(ok(await lead('PUT', `/api/schedule-requests/${request.id}`, { status: 'approved' })).status, 'approved')
  // Asked for a month ahead; looked at on the day itself.
  const today = (await one(`SELECT (now() AT TIME ZONE timezone)::date::text AS d FROM teams WHERE id = $1`, [site.teamId])).d
  await db.query(`INSERT INTO team_settings (team_id, setting_key, setting_value) VALUES ($1, 'open_weekend_days', 'sat,sun')`, [site.teamId])
  const late = await one(`INSERT INTO schedule_requests (employee_id, team_id, request_type, status, request_date, created_at) VALUES ($1, $2, 'pto_full_day', 'rejected', $3, now() - interval '30 days') RETURNING id`, [await person(), site.teamId, today])
  ok(await lead('PUT', `/api/schedule-requests/${late.id}`, { status: 'approved' }))
  await db.query(`DELETE FROM team_settings WHERE team_id = $1`, [site.teamId])
})

test('approving several days at once goes over the limits in one step', { skip }, async () => {
  for (const who of [lead, kiosk]) eq((await ask(who, BLOCKED, { override: true })).status, 403)
  const b = ok(await ask(boss, BLOCKED, { override: true }))
  assert.deepEqual([b.status, b.request.admin_override, b.request.rejection_reason], ['approved', true, null])
  assert.ok(b.request.created_pto_id)
  assert.match(await lastLog(), /^Approved Pat Number \d+'s .* over the limits: .*Inventory/)
  // Nothing to go over: an ordinary approval.
  const free = ok(await ask(boss, day(3), { override: true }))
  assert.deepEqual([free.status, free.request.admin_override], ['approved', false])
})

test('nobody gets past a duplicate, a leave or a day the site is closed', { skip }, async () => {
  const id = await person()
  ok(await boss('POST', '/api/schedule-requests', { employee_id: id, request_type: 'pto_full_day', request_date: BLOCKED, override: true }))
  eq((await boss('POST', '/api/schedule-requests', { employee_id: id, request_type: 'pto_full_day', request_date: BLOCKED, override: true })).status, 409)
  eq((await ask(boss, SATURDAY, { override: true })).status, 400)
  await db.query('INSERT INTO employee_leaves (employee_id, team_id, start_date, end_date) VALUES ($1, $2, $3, $3)', [id, site.teamId, FULL])
  eq((await boss('POST', '/api/schedule-requests', { employee_id: id, request_type: 'pto_full_day', request_date: FULL, override: true })).status, 409)
  const preview = ok(await boss('POST', '/api/schedule-requests/preview', { employee_id: id, request_type: 'pto_full_day', dates: [BLOCKED, FULL, SATURDAY] }))
  assert.deepEqual(preview.results.map((r) => r.overridable), [false, false, false])
  const other = ok(await boss('POST', '/api/schedule-requests/preview', { employee_id: await person(), request_type: 'pto_full_day', dates: [BLOCKED, FULL, SATURDAY] }))
  assert.deepEqual(other.results.map((r) => r.overridable), [true, true, false])
})

test('the PTO button on the schedule page keeps to the same limits', { skip }, async () => {
  for (const [date, why] of [[BLOCKED, /Inventory/], [FULL, /of 8h used/]]) {
    const before = await rows(date)
    const no = await add(lead, date)
    eq(no.status, 403)
    assert.match(no.body.message, why)
    // Marking a future day "unplanned" is no way round it.
    eq((await add(lead, date, { is_unplanned: true })).status, 403)
    eq(await rows(date), before)
    ok(await add(boss, date))
    assert.match(await lastLog(), /over the limits/)
  }
  const free = ok(await add(lead, day(4), { pto_type: 'partial', start_time: '07:00', end_time: '09:00' }))
  ok(await add(lead, day(4), { pto_type: 'partial', start_time: '07:00', end_time: '12:00' }))
  // Two hours can't become the whole day once the day is nearly full; fewer hours always can.
  eq((await lead('PUT', `/api/pto/${free.id}`, { pto_type: 'full_day' })).status, 403)
  eq((await one('SELECT pto_type FROM pto_days WHERE id = $1', [free.id])).pto_type, 'partial')
  ok(await lead('PUT', `/api/pto/${free.id}`, { pto_type: 'partial', start_time: '07:00', end_time: '08:00' }))
  ok(await boss('PUT', `/api/pto/${free.id}`, { pto_type: 'full_day' }))
})

test('a Team Lead records what already happened, however full the day', { skip }, async () => {
  const today = (await one(`SELECT (now() AT TIME ZONE timezone)::date::text AS d FROM teams WHERE id = $1`, [site.teamId])).d
  await db.query(`INSERT INTO team_blocked_dates (team_id, blocked_date) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [site.teamId, today])
  ok(await add(lead, today, { pto_type: 'call_in' }))
  ok(await add(lead, today, { pto_type: 'partial', start_time: '10:00', end_time: '15:30', is_unplanned: true }))
  eq((await add(lead, today)).status, 403)
  ok(await add(lead, BLOCKED, { pto_type: 'call_in' }))
})

test('protected sick time skips the hours where the team says so', { skip }, async () => {
  await sql(`INSERT INTO team_settings (team_id, setting_key, setting_value) VALUES ($1, 'pst_skips_daily_limit', 'true')`, [site.teamId])
  ok(await add(lead, FULL, { is_protected_sick: true }))
  eq((await add(lead, FULL)).status, 403)
})
