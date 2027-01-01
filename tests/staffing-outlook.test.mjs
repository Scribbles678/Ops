/** The Staffing Outlook through the running app: who may ask, what counts, holidays (docs/STAFFING-OUTLOOK.md). */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { as, db, makeSite, one, ready } from './helpers.mjs'

const skip = ready ? false : 'needs the app and database `npm run check` starts'
const eq = assert.deepEqual
const ok = ({ status, body }) => { assert.equal(status, 200, JSON.stringify(body)); return body }

let site, lead, today, monday
const plus = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const id = {}
const outlook = async (from) => ok(await lead('GET', `/api/staffing-outlook${from ? `?from=${from}` : ''}`))
/** A day of the second week shown, so none of it has gone by, whatever today is. */
const later = (n) => plus(monday, 7 + n)
const dayOf = async (ymd) => (await outlook()).days.find((d) => d.date === ymd)

before(async () => {
  if (!ready) return
  await db.connect()
  site = await makeSite('Outlook DC', ['coordinator', 'lead', 'kiosk'])
  const team = site.teamId
  const add = async (key, table, row) => {
    const cols = Object.keys(row)
    id[key] = (await one(`INSERT INTO ${table} (team_id, ${cols.join(', ')}) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING id`, [team, ...Object.values(row)])).id
  }
  await add('am', 'shifts', { name: '8AM', start_time: '08:00', end_time: '16:30' })
  await add('pm', 'shifts', { name: '12pm', start_time: '12:00', end_time: '20:30' })
  await add('Pick', 'job_functions', { name: 'Pick', color_code: '#111111' })
  await add('Pack', 'job_functions', { name: 'Pack', color_code: '#222222' })
  // Four on 8AM and two on 12pm, all on Pick; Ann is the only one on Pack.
  for (const [name, shift] of [['Ann', 'am'], ['Bob', 'am'], ['Cat', 'am'], ['Dee', 'am'], ['Eli', 'pm'], ['Fay', 'pm']]) {
    await add(name, 'employees', { first_name: name, last_name: 'Test', shift_id: id[shift], is_active: true })
    for (const job of name === 'Ann' ? ['Pick', 'Pack'] : ['Pick']) await db.query('INSERT INTO employee_training (employee_id, job_function_id, team_id) VALUES ($1, $2, $3)', [id[name], id[job], team])
  }
  // Pick 3 from 8 AM to 6 PM, Pack 1 from 8 AM to 4 PM. With everyone in: four in and four needed, then two in and three needed from 4:30.
  for (let h = 8; h < 18; h++) await db.query('INSERT INTO staffing_targets (team_id, job_function_id, hour_start, headcount) VALUES ($1, $2, $3, 3)', [team, id.Pick, `${h}:00`])
  for (let h = 8; h < 16; h++) await db.query('INSERT INTO staffing_targets (team_id, job_function_id, hour_start, headcount) VALUES ($1, $2, $3, 1)', [team, id.Pack, `${h}:00`])
  lead = await as(site.lead)
  ;({ today, from: monday } = await outlook())
})
after(() => db?.end())

test('five weeks from this Monday, and the days that are gone are left out', { skip }, async () => {
  const o = await outlook()
  eq([new Date(`${o.from}T00:00:00Z`).getUTCDay(), o.to, o.earlier, o.later], [1, plus(o.from, 34), null, plus(o.from, 35)])
  assert.ok(o.days.every((d) => d.date >= today))
  eq((await outlook(o.later)).earlier, o.from)
  eq((await outlook('2020-05-05')).from, o.from, 'an old address opens on this week')
  eq((await lead('GET', '/api/staffing-outlook?from=soon')).status, 400)
  eq((await (await as(site.kiosk))('GET', '/api/staffing-outlook')).status, 403)
})

test('a gap at the shift change is short every day, and said once with its reason', { skip }, async () => {
  const o = await outlook()
  eq(o.always, [{ from: '4:30 PM', to: '6 PM', short: 1, at: '4:30 PM', need: 3, in: 2, why: 'The 8AM shift leaves at 4:30 PM.' }])
  const quiet = o.days.find((d) => d.date === later(0))
  eq([quiet.short, quiet.at, quiet.worse, quiet.offCount], [1, '4:30 PM', false, 0])
  eq(o.noSpare, [{ name: 'Pick', text: '3 needed, only 2 trained, 4:30 PM to 6 PM' }, { name: 'Pack', text: '1 needed, 1 trained, 8 AM to 4 PM' }])
})

test('time off that opens a gap marks the day, and names a job left without trained people', { skip }, async () => {
  await db.query("INSERT INTO pto_days (employee_id, team_id, pto_date, pto_type) VALUES ($1, $2, $3, 'full_day')", [id.Ann, site.teamId, later(1)])
  const d = await dayOf(later(1))
  eq([d.worse, d.offCount, d.off.allDay], [true, 1, [{ name: 'Test, Ann', what: 'All day' }]])
  eq(d.gaps[0], { from: '8 AM', to: '4 PM', short: 1, at: '8 AM', need: 4, in: 3, everyone: 4, trained: ['Pack needs 1, 0 trained people in'] })
})

test('several people changing shift on one day open a gap, and are named', { skip }, async () => {
  for (const who of ['Bob', 'Cat']) await db.query('INSERT INTO shift_swaps (employee_id, team_id, swap_date, original_shift_id, swapped_shift_id) VALUES ($1, $2, $3, $4, $5)', [id[who], site.teamId, later(2), id.am, id.pm])
  const d = await dayOf(later(2))
  eq([d.short, d.at, d.worse, d.offCount], [2, '8 AM', true, 0])
  eq(d.gaps.map((g) => [g.from, g.to, g.short, g.need, g.in, g.everyone]), [['8 AM', '12 PM', 2, 4, 2, 4]])
  eq(d.moved, [{ name: 'Test, Bob', what: '12pm, usually 8AM' }, { name: 'Test, Cat', what: '12pm, usually 8AM' }])
})

test('a holiday is named and not counted, here and on the PTO Calendar', { skip }, async () => {
  const coord = await as(site.coordinator)
  ok(await coord('PUT', '/api/supply-settings', { add_closed_day: { day: later(3), name: 'Founders Day' } }))
  await db.query("INSERT INTO pto_days (employee_id, team_id, pto_date, pto_type) VALUES ($1, $2, $3, 'full_day')", [id.Dee, site.teamId, later(3)])
  const d = await dayOf(later(3))
  eq([d.closed, d.short, d.offCount, d.gaps], ['Founders Day', 0, 0, []])
  const calendar = ok(await lead('GET', `/api/pto-calendar?date_from=${later(0)}&date_to=${later(6)}`))
  eq(calendar.closed_days, [{ day: later(3), name: 'Founders Day' }])
  // Another site's holiday isn't this one's.
  const other = await makeSite('No holidays DC', ['lead'])
  eq(ok(await (await as(other.lead))('GET', `/api/pto-calendar?date_from=${later(0)}&date_to=${later(6)}`)).closed_days, [])
})

test('a new person counts from their first day', { skip }, async () => {
  await db.query('UPDATE employees SET start_date = $2 WHERE id = $1', [id.Bob, later(8)])
  eq((await dayOf(later(7))).gaps[0].from, '8 AM')
  eq((await dayOf(later(8))).gaps[0].from, '4:30 PM')
  await db.query('UPDATE employees SET start_date = NULL WHERE id = $1', [id.Bob])
})

test('nothing to measure against says so', { skip }, async () => {
  await db.query('UPDATE staffing_targets SET is_active = false WHERE team_id = $1', [site.teamId])
  const o = await outlook()
  eq([o.problems.length, o.days, o.always, o.noSpare], [1, [], [], []])
  assert.match(o.problems[0], /No Staffing Targets/)
})
