/**
 * The View only role (docs/ROLES.md): it opens exactly the pages ticked for it, on the
 * teams they were ticked for, and saves nothing anywhere. Every address the app has is
 * tried, found by its file, so a new one is covered the day it's written. `npm run check`.
 */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { ready, db, sql, one, as, makeSite, tick, routes } from './helpers.mjs'
import { aPrivateDay, DAY, DAY_READS, PRIVATE } from './private-day.mjs'

const eq = assert.equal
const ok = (r, status = 200) => { eq(r.status, status, JSON.stringify(r.body)); return r.body }
const skip = ready ? false : 'needs a running app: npm run check'

/** The reads each page makes. Adding one here is a decision: it opens that data to people who were only given the page. */
const PAGE_READS = {
  schedule: ['/api/employees', '/api/job-functions', '/api/shifts', '/api/target-hours', '/api/schedule/2026-09-18', '/api/pto/2026-09-18', '/api/shift-swaps/2026-09-18', '/api/schedule/export'],
  staffing_outlook: ['/api/staffing-outlook'],
  supplies: ['/api/supplies', '/api/supplies/site', '/api/supplies/00000000-0000-4000-8000-000000000000/outlook', '/api/supply-calendar', '/api/supply-counts', '/api/supply-counts/this-week', '/api/supply-counts/00000000-0000-4000-8000-000000000000',
    '/api/supply-options', '/api/supply-order-suggestions', '/api/supply-order-week', '/api/supply-orders', '/api/supply-outlook', '/api/supply-reports', '/api/supply-requests', '/api/supply-vendors'],
  site_metrics: ['/api/site-metrics'],
}
/** Who they are and which teams they have: any signed-in account's. */
const OWN = ['/api/health', '/api/auth/me', '/api/auth/reset-options', '/api/teams']
const reads = routes.filter((r) => r.method === 'GET').map((r) => r.path)
/** Asked whole, where a read looks at its dates before at who's asking: a 400 would hide an open door. */
const ASK = { '/api/pto/availability': '?date_from=2026-09-18&date_to=2026-09-18' }
const writes = routes.filter((r) => r.method !== 'GET' && !r.path.startsWith('/api/auth/'))

let a, b, boss, admin, viewer
before(async () => {
  if (!ready) return
  await db.connect()
  a = await makeSite('Viewed DC', ['super', 'supervisor', 'lead', 'viewer'])
  b = await makeSite('Elsewhere DC', ['supervisor'])
  ;[boss, admin, viewer] = await Promise.all([as(a.supervisor), as(a.super), as(a.viewer)])
})
after(() => db?.end())

for (const [page, open] of Object.entries(PAGE_READS)) {
  test(`${page}: opens its ${open.length} reads and none of the other ${reads.length - open.length - OWN.length}`, { skip }, async () => {
    for (const p of open) assert.ok(reads.includes(p), `${p} doesn't exist any more`)
    await tick(a.viewer, a.teamId, [page])
    for (const p of reads) {
      const { status } = await viewer('GET', p + (ASK[p] ?? ''))
      if (OWN.includes(p)) eq(status, 200, p)
      // 400 and 404 are fine: the address let them in, and asked for a date or a real id.
      else if (open.includes(p)) assert.ok([200, 400, 404].includes(status), `${p} answered ${status}`)
      else eq(status, 403, p)
    }
  })
}

test(`all ${writes.length} addresses that save refuse it, whatever is ticked`, { skip }, async () => {
  assert.ok(writes.length > 80, 'the routes were not found')
  await tick(a.viewer, a.teamId, Object.keys(PAGE_READS))
  for (const { method, path } of writes) {
    const { status, body } = await viewer(method, path, {})
    eq(status, 403, `${method} ${path}`)
    assert.match(body.message ?? body.statusMessage, /view only/, `${method} ${path} was refused for another reason`)
  }
})

test("their own Home background is the one thing they keep: on their account, nobody else's", { skip }, async () => {
  const look = { scene: 'road', color: 'blue', paused: true }
  eq(ok(await viewer('GET', '/api/auth/me')).user.home_look, null)
  ok(await viewer('PUT', '/api/auth/home-look', look))
  assert.deepEqual(ok(await (await as(a.viewer))('GET', '/api/auth/me')).user.home_look, look, 'there after signing in again')
  eq(ok(await boss('GET', '/api/auth/me')).user.home_look, null)
  for (const bad of [{ ...look, scene: 'beach' }, { ...look, color: '<b>' }, { ...look, paused: 'yes' }, {}]) ok(await viewer('PUT', '/api/auth/home-look', bad), 400)
  assert.deepEqual(ok(await viewer('GET', '/api/auth/me')).user.home_look, look)
  eq((await (await as())('PUT', '/api/auth/home-look', look)).status, 401)
})
test('the schedule says Off and its hours, never why, and nothing private', { skip }, async () => {
  const made = await aPrivateDay(a.teamId)
  await tick(a.viewer, a.teamId, ['schedule'])
  for (const p of DAY_READS) {
    const body = ok(await viewer('GET', p))
    assert.ok(body.length, `${p} is empty, so nothing was checked`)
    const text = JSON.stringify(body)
    for (const secret of PRIVATE) assert.ok(!text.includes(secret), `${p} sent ${secret}`)
    assert.ok(!/"upi"|"notes"|protected_sick|unplanned|is_contractor|start_date|call_in|leave/.test(text), `${p}: ${text}`)
  }
  const off = ok(await viewer('GET', `/api/pto/${DAY}`))
  const of = (id) => off.find((r) => r.employee_id === id)
  assert.deepEqual([of(made.who).pto_type, of(made.who).start_time, of(made.who).end_time], ['partial', '10:00:00', '12:00:00'])
  // A call-in and a leave of absence look alike.
  for (const id of [made.sick, made.away]) assert.deepEqual([of(id).pto_type, of(id).start_time], ['full_day', null])
  const rows = ok(await viewer('GET', `/api/schedule/export?date_from=${DAY}&date_to=${DAY}`))
  assert.deepEqual([rows.length, rows[0].last_name, Number(rows[0].hours)], [1, 'Secretkeeper', 3])
})

test('the outlook names who is off, not who is on leave', { skip }, async () => {
  // Five weeks, so there are always working days in it: one person on leave all through, one called in.
  // From yesterday: in the evening the database (UTC) is already a day ahead of the site.
  const [job] = await sql('SELECT id FROM job_functions WHERE team_id = $1', [a.teamId])
  await db.query("INSERT INTO staffing_targets (team_id, job_function_id, hour_start, headcount) VALUES ($1, $2, '08:00', 9)", [a.teamId, job.id])
  const people = Object.fromEntries((await sql('SELECT last_name, id FROM employees WHERE team_id = $1', [a.teamId])).map((e) => [e.last_name, e.id]))
  await db.query("INSERT INTO employee_leaves (employee_id, team_id, start_date) VALUES ($1, $2, '2026-11-02')", [people.Awaylong, a.teamId])
  await db.query("INSERT INTO pto_days (employee_id, team_id, pto_date, pto_type) SELECT $1, $2, d::date, 'call_in' FROM generate_series(now()::date - 1, now()::date + 70, '1 day') d", [people.Calledin, a.teamId])
  const lead = JSON.stringify(ok(await (await as(a.lead))('GET', '/api/staffing-outlook')))
  assert.ok(/On leave/.test(lead) && /Call-in/.test(lead), 'a Team Lead is told, so there is something to hide')
  await tick(a.viewer, a.teamId, ['staffing_outlook'])
  const o = ok(await viewer('GET', '/api/staffing-outlook'))
  assert.ok(o.days.length > 10)
  for (const d of o.days) {
    assert.deepEqual(d.off.allDay.map((p) => [p.name.replace(/Pat|,| /g, ''), p.what]).sort(), [['Awaylong', 'All day'], ['Calledin', 'All day']])
    eq(d.offCount, 2)
    eq(d.off.leave.length, 0)
  }
  assert.ok(!/on leave|call-in/i.test(JSON.stringify(o)))
})

test('opening the weekly count leaves it exactly as it was', { skip }, async () => {
  const vendor = ok(await boss('POST', '/api/supply-vendors', { name: 'Tape Co' }))
  const supply = (name) => ({ name, vendor_id: vendor.id, uom: 'each', min_qty: 1, max_qty: 9 })
  const { id: tape } = ok(await boss('POST', '/api/supplies', supply('Tape')))
  ok(await boss('POST', '/api/supplies', supply('Glue')))
  const { due_date } = ok(await boss('GET', '/api/supply-counts'))
  ok(await boss('PUT', `/api/supply-counts/due/${due_date}/${tape}`, { counted_qty: 5 }))
  // Behind the app's back, as a count from before a change would be: opening it would add this one.
  await db.query(`INSERT INTO supplies (site_id, vendor_id, name, uom, min_qty, max_qty) VALUES ($1, $2, 'Late arrival', 'each', 1, 9)`, [a.siteId, vendor.id])
  await db.query('UPDATE sites SET supply_option_kinds_seeded = $2 WHERE id = $1', [a.siteId, '{}'])
  const state = () => sql(`SELECT (SELECT count(*) FROM supply_count_lines WHERE site_id = $1) AS lines, (SELECT count(*) FROM supply_log WHERE site_id = $1) AS log,
    (SELECT supply_option_kinds_seeded FROM sites WHERE id = $1) AS lists`, [a.siteId])
  const was = await state()
  await tick(a.viewer, a.teamId, ['supplies'])
  eq(ok(await viewer('GET', '/api/supply-counts/this-week')).lines.length, 2)
  for (const p of PAGE_READS.supplies) await viewer('GET', p)
  assert.deepEqual(await state(), was)
  // Someone who works in Supplies opens it: now it catches up.
  eq(ok(await boss('GET', '/api/supply-counts/this-week')).lines.length, 3)
})

test('Site Metrics: their own site only', { skip }, async () => {
  await tick(a.viewer, a.teamId, ['site_metrics'])
  const period = 'from=2026-09-01&to=2026-09-30'
  const mine = ok(await viewer('GET', `/api/site-metrics?${period}`))
  assert.deepEqual(mine.sites.map((s) => s.name), ['Viewed DC'])
  eq(mine.canEditSettings, false)
  eq((await viewer('GET', `/api/site-metrics?${period}&site=${b.siteId}`)).status, 403)
  // A Supervisor still sees every site.
  assert.ok(ok(await boss('GET', `/api/site-metrics?${period}&site=${b.siteId}`)).sites.length >= 2)
})

test('two teams: only what was ticked on the one it is in, and gone the moment it is unticked', { skip }, async () => {
  await tick(a.viewer, a.teamId, ['schedule'])
  await tick(a.viewer, b.teamId, ['supplies'])
  const seen = await as(a.viewer)
  const me = ok(await seen('GET', '/api/auth/me'))
  assert.deepEqual(me.user.view_pages, ['schedule'])
  assert.deepEqual(me.teams.map((t) => [t.name, t.pages]).sort(), [['Elsewhere DC team', ['supplies']], ['Viewed DC team', ['schedule']]])
  eq((await seen('GET', '/api/supplies')).status, 403)
  ok(await seen('POST', '/api/auth/switch-team', { team_id: b.teamId }))
  eq((await seen('GET', '/api/supplies')).status, 200)
  eq((await seen('GET', '/api/employees')).status, 403)
  ok(await seen('POST', '/api/auth/switch-team', { team_id: a.teamId }))
  await tick(a.viewer, a.teamId, [])
  eq((await seen('GET', '/api/employees')).status, 403)
  await tick(a.viewer, b.teamId, [])
  eq((await seen('POST', '/api/auth/switch-team', { team_id: b.teamId })).status, 403)
})

test('giving access: supervisors on their own team, a Super Admin anywhere, all of it in the change log', { skip }, async () => {
  const person = (email, more) => ({ email, password: 'testpass123', full_name: 'Vic Viewer', team_id: a.teamId, role: 'viewer', view_access: [{ team_id: a.teamId, pages: ['supplies'] }], ...more })
  const refused = async (who, more, status) => eq((await who('POST', '/api/admin/users/create', person('no@viewed.check', more))).status, status, JSON.stringify(more))
  await refused(boss, { view_access: undefined }, 400)
  await refused(boss, { view_access: [{ team_id: a.teamId, pages: [] }] }, 400)
  await refused(boss, { view_access: [{ team_id: a.teamId, pages: ['employee_overview'] }] }, 400)
  await refused(boss, { view_access: [{ team_id: a.teamId, pages: ['supplies'] }, { team_id: b.teamId, pages: ['schedule'] }] }, 403)
  await refused(boss, { view_access: [{ team_id: b.teamId, pages: ['schedule'] }] }, 403)
  await refused(admin, { view_access: [{ team_id: b.teamId, pages: ['schedule'] }] }, 400) // the home team isn't in it

  const { user } = ok(await boss('POST', '/api/admin/users/create', person('vic@viewed.check')))
  const listed = async (who) => ok(await who('GET', '/api/admin/users')).find((u) => u.id === user.id)
  assert.deepEqual((await listed(boss)).view_access.map((v) => [v.name, v.site_name, v.pages]), [['Viewed DC team', 'Viewed DC', ['supplies']]])
  const vic = await as('vic@viewed.check')
  eq((await vic('GET', '/api/supplies')).status, 200)

  // A Super Admin adds a team; now the first site's supervisor can't change the account, and the second's sees it.
  const put = (who, body) => who('PUT', `/api/admin/users/${user.id}`, body)
  ok(await put(admin, { view_access: [{ team_id: a.teamId, pages: ['supplies'] }, { team_id: b.teamId, pages: ['schedule'] }] }))
  eq((await put(boss, { view_access: [{ team_id: a.teamId, pages: ['schedule'] }] })).status, 403)
  assert.ok(await listed(await as(b.supervisor)))
  // Saving a name keeps the ticks.
  ok(await put(admin, { full_name: 'Victor Viewer' }))
  eq((await listed(admin)).view_access.length, 2)

  // Another role clears them; back to View only needs new ones.
  ok(await put(admin, { role: 'team_lead' }))
  eq((await one('SELECT count(*)::int AS n FROM user_view_access WHERE user_id = $1', [user.id])).n, 0)
  eq((await put(admin, { role: 'viewer' })).status, 400)
  eq((await listed(admin)).is_team_lead, true)

  const said = (await sql(`SELECT summary FROM audit_log WHERE entity_id = $1 ORDER BY created_at, id`, [user.id])).map((r) => r.summary).join('\n')
  for (const line of [/Created the account of Vic Viewer .* as View only/, /can view on Viewed DC team: Supplies \(was nothing\)/, /can view on Elsewhere DC team: Schedule \(was nothing\)/,
    /name "Vic Viewer" → "Victor Viewer"/, /role View only → Team Lead \/ Coordinator/, /can view on Viewed DC team: nothing \(was Supplies\)/]) assert.match(said, line)
})
