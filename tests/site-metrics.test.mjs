/**
 * Site Metrics against numbers worked out by hand (docs/SITE-METRICS.md has the rules).
 * A site with two teams, a handful of people and one month: March 2026, 22 weekdays, everyone on an
 * eight-hour shift. Run by `npm run check`.
 */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { ready, db, as, makeSite } from './helpers.mjs'

const skip = ready ? false : 'needs a running app: npm run check'
const near = (got, want, what) => assert.ok(got !== null && Math.abs(got - want) < 0.005, `${what}: ${got}, by hand ${want}`)
const MARCH = 'from=2026-03-01&to=2026-03-31'

let boss, site, other
const get = async (query) => { const r = await boss('GET', `/api/site-metrics?${query}`); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body }

before(async () => {
  if (!ready) return
  await db.connect()
  site = await makeSite('Metrics DC', ['super'])
  other = randomUUID()
  await db.query('INSERT INTO teams (id, name, site_id) VALUES ($1, $2, $3)', [other, 'Metrics DC second team', site.siteId])
  await db.query('UPDATE teams SET target_headcount = 3 WHERE id = $1', [site.teamId])
  const add = async (team, name, start, more = {}) => {
    const shift = randomUUID(), id = randomUUID()
    await db.query("INSERT INTO shifts (id, team_id, name, start_time, end_time, lunch_start, lunch_end) VALUES ($1, $2, 'Day', '08:00', '16:30', '12:00', '12:30')", [shift, team])
    await db.query('INSERT INTO employees (id, team_id, first_name, last_name, shift_id, start_date, is_contractor, is_active) VALUES ($1, $2, $3, $3, $4, $5, $6, $7)', [id, team, name, shift, start, !!more.contractor, !more.left])
    return id
  }
  const off = (team, who, day, type, m = {}) =>
    db.query('INSERT INTO pto_days (team_id, employee_id, pto_date, pto_type, start_time, end_time, is_protected_sick, is_unplanned) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)', [team, who, day, type, m.from ?? null, m.to ?? null, !!m.sick, m.unplanned ?? null])
  const ask = (team, who, day, type, asked, m = {}) =>
    db.query('INSERT INTO schedule_requests (team_id, employee_id, request_date, request_type, status, start_time, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)', [team, who, day, type, m.status ?? 'approved', m.from ?? null, `${asked}T15:00:00Z`])

  const A = site.teamId
  const ana = await add(A, 'Ana', '2025-01-06')
  const bo = await add(A, 'Bo', '2025-06-02', { contractor: true })
  const cy = await add(A, 'Cy', '2026-02-02', { left: true })
  const di = await add(other, 'Di', '2025-03-03')
  const ed = await add(A, 'Ed', '2024-01-08', { left: true })
  // Each team's first record: nothing before it counts.
  await off(A, ana, '2026-01-05', 'full_day', { unplanned: false })
  await off(other, di, '2025-04-07', 'full_day', { unplanned: false })
  await off(A, bo, '2026-02-10', 'call_in')
  // March. Unplanned: 8 h on a Monday (protected sick time) and 2 h on a Friday, asked for on the day.
  await off(A, ana, '2026-03-02', 'call_in', { sick: true })
  await ask(A, bo, '2026-03-13', 'leave_early', '2026-03-13', { from: '14:30' })
  // Planned: 8 h asked for a week ahead, and 09:00 to 13:30 less lunch, 4 h, agreed beforehand.
  await ask(A, ana, '2026-03-10', 'pto_full_day', '2026-03-03')
  await off(other, di, '2026-03-04', 'partial', { from: '09:00', to: '13:30', unplanned: false })
  // Not counted: a request still waiting, time off during a leave, and a day after someone left.
  await ask(A, ana, '2026-03-11', 'pto_full_day', '2026-03-03', { status: 'pending' })
  await db.query("INSERT INTO employee_leaves (team_id, employee_id, start_date, end_date) VALUES ($1, $2, '2026-03-16', '2026-03-27')", [other, di])
  await off(other, di, '2026-03-17', 'full_day', { unplanned: false })
  await db.query("INSERT INTO employee_separations (team_id, employee_id, last_day, reason) VALUES ($1, $2, '2026-03-20', 'resigned')", [A, cy])
  await off(A, cy, '2026-03-23', 'call_in')
  await db.query("INSERT INTO employee_separations (team_id, employee_id, last_day, reason) VALUES ($1, $2, '2025-10-10', 'let_go')", [A, ed])
  boss = await as(site.super)
})
after(() => db?.end())

test('a month, worked out by hand', { skip }, async () => {
  const m = await get(MARCH), t = m.total
  // Ana 22 days, Bo 22, Cy 15 (to the 20th), Di 22 less 10 on leave: 71 days of 8 h.
  assert.equal(t.scheduledHours, 568)
  assert.equal(t.plannedHours, 12)
  assert.equal(t.unplannedHours, 10)
  assert.equal(t.sickHours, 8)
  near(t.plannedPct, (12 / 568) * 100, 'planned')
  near(t.unplannedPct, (10 / 568) * 100, 'unplanned')
  assert.deepEqual([t.unplannedCount, t.callIns], [2, 1])
  assert.deepEqual(m.weekdays.map((d) => d.count), [1, 0, 0, 0, 1])
  assert.deepEqual([t.people, t.contractors, t.onLeave], [3, 1, 0])
  assert.deepEqual([t.leftCounted, t.leftWithin90], [1, 1])
})

test('attrition: the last 12 months, or the year to date', { skip }, async () => {
  const rate = ({ attritionFrom, attritionLeft, attritionAvgHeadcount, attritionPct }) => [attritionFrom, attritionLeft, attritionAvgHeadcount, attritionPct]
  let m = await get(MARCH)
  // From the first record, April 7: Ana, Di and Ed then, Ana and Di now; Ed and Cy left. (Bo is a contractor.)
  assert.deepEqual(rate(m.total), ['2025-04-07', 2, 2.5, 80])
  // The first team's own record begins on January 5: Ana, and Cy who came and left.
  assert.deepEqual(rate(m.teams.find((t) => t.id === site.teamId)), ['2026-01-05', 1, 1, 100])
  assert.deepEqual(rate((await get('from=2026-04-01&to=2026-04-30')).total).slice(0, 2), ['2025-05-01', 2])
  const save = (attrition_over) => boss('PUT', '/api/site-metrics/settings', { site_id: site.siteId, attrition_counts: 'employees', attrition_over, targets: [] })
  assert.equal((await save('one_month')).status, 400)
  assert.equal((await save('year_to_date')).status, 200)
  m = await get(MARCH)
  assert.deepEqual([m.settings.attritionOver, ...rate(m.total)], ['year_to_date', '2026-01-01', 1, 2, 50])
  assert.equal((await save('last_12_months')).status, 200)
  // Before anything was on record there is no rate, rather than 0%.
  assert.equal((await get('from=2025-03-01&to=2025-03-31')).total.attritionPct, null)
})

test('one team is worked out as the site is', { skip }, async () => {
  const [all, one] = [await get(MARCH), await get(`${MARCH}&team=${other}`)]
  assert.equal(one.total.scheduledHours, 96)
  near(one.total.plannedPct, (4 / 96) * 100, 'planned')
  const { id, name, ...row } = all.teams.find((t) => t.id === other)
  assert.deepEqual(one.total, row)
})

test('the site has a target once every team has one', { skip }, async () => {
  let m = await get(MARCH)
  assert.deepEqual([m.total.target, m.total.targetPct], [null, null])
  assert.equal(m.teams.find((t) => t.id === site.teamId).target, 3)
  const saved = await boss('PUT', '/api/site-metrics/settings', { site_id: site.siteId, attrition_counts: 'employees', attrition_over: 'last_12_months', goal_unplanned_pct: '1.5', goal_attrition_pct: '', targets: [{ team_id: other, target_headcount: '1' }] })
  assert.equal(saved.status, 200)
  m = await get(MARCH)
  assert.equal(m.total.target, 4)
  near(m.total.targetPct, 75, 'of target')
  assert.deepEqual([m.settings.goalUnplannedPct, m.settings.goalAttritionPct], [1.5, null])
})

test('a holiday is no absence, and no scheduled hours', { skip }, async () => {
  const before = await get(MARCH)
  assert.equal(before.gaps.noHolidays, true)
  // Monday the 2nd, when Ana called in: 4 people of 8 h less, and her call-in with it.
  await db.query("INSERT INTO supply_closed_days (site_id, day, name) VALUES ($1, '2026-03-02', 'Founders Day')", [site.siteId])
  const m = await get(MARCH)
  assert.deepEqual([m.total.scheduledHours, m.total.unplannedHours, m.total.callIns, m.gaps.noHolidays], [568 - 32, 2, 0, false])
  await db.query('DELETE FROM supply_closed_days WHERE site_id = $1', [site.siteId])
})

test('what a period is compared with', { skip }, async () => {
  const prior = async (q) => { const { kind, from, to } = (await get(q)).prior; return [kind, from, to] }
  assert.deepEqual(await prior(MARCH), ['month', '2026-02-01', '2026-02-28'])
  assert.deepEqual(await prior('from=2026-01-01&to=2026-01-31'), ['month', '2025-12-01', '2025-12-31'])
  assert.deepEqual(await prior('from=2026-01-01&to=2026-05-20'), ['year', '2025-01-01', '2025-05-20'])
  assert.deepEqual(await prior('from=2024-01-01&to=2024-02-29'), ['year', '2023-01-01', '2023-02-28'])
  assert.deepEqual(await prior('from=2026-03-09&to=2026-03-15'), ['days', '2026-03-02', '2026-03-08'])
  // February: four people, 20 days each, and one call-in.
  near((await get(MARCH)).prior.unplannedPct, (8 / 640) * 100, 'unplanned in February')
})

test('the chart: weeks, or months for a long period, and it adds up', { skip }, async () => {
  const week = (await get(MARCH)).trend
  // March 1 is a Sunday, the end of a week that began in February.
  assert.deepEqual([week.by, week.points.map((p) => p.start)], ['week', ['2026-03-01', '2026-03-02', '2026-03-09', '2026-03-16', '2026-03-23', '2026-03-30']])
  assert.equal(week.points[0].plannedPct, null)
  const year = await get('from=2026-01-01&to=2026-06-30')
  assert.deepEqual([year.trend.by, year.trend.points.length], ['month', 6])
  near(year.trend.points[2].unplannedPct, (await get(MARCH)).total.unplannedPct, 'March on the year chart')
})
