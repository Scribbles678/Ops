/**
 * Supplies, through the real API on a throwaway database: the rules a wrong stock number,
 * a lost record or another site's data would come from. Run by `npm run check`.
 */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { ready, db, sql, one, as, makeSite, routes } from './helpers.mjs'

const eq = assert.equal
const ok = (r, status = 200) => { eq(r.status, status, JSON.stringify(r.body)); return r.body }
const skip = ready ? false : 'needs a running app: npm run check'

let site, other, coord, boss, lead, stranger, vendor, today
const supply = {} // name -> id

const count = async () => ok(await coord('GET', '/api/supply-counts/this-week'))
const line = async (name) => (await count()).lines.find((l) => l.supply_id === supply[name])
const enter = async (name, body, who = coord) => who('PUT', `/api/supply-counts/due/${(await count()).due_date}/${supply[name]}`, body)
const outlook = async (name) => ok(await coord('GET', '/api/supply-outlook')).supplies.find((s) => s.id === supply[name])
const toOrder = async () => ok(await coord('GET', '/api/supply-order-suggestions'))
const order = async (name, qty, extra = {}) => ok(await coord('POST', '/api/supply-orders', { vendor_id: vendor, ordered_on: today, lines: [{ supply_id: supply[name], qty_ordered: qty }], ...extra }))
const receive = (o, qty, extra = {}) => coord('POST', `/api/supply-orders/${o.id}/receive`, { received_on: today, lines: [{ line_id: o.lines[0].id, qty }], ...extra })
const lastLog = async () => (await one('SELECT summary FROM supply_log WHERE site_id = $1 ORDER BY created_at DESC LIMIT 1', [site.siteId])).summary
/** Move a counted line's days back, as if it had been counted `days` ago. */
const age = (id, days) => db.query(
  `UPDATE supply_count_lines SET first_counted_on = first_counted_on - $2::int, stock_on = stock_on - $2::int,
     stock_at = stock_at - make_interval(days => $2), counted_at = counted_at - make_interval(days => $2) WHERE id = $1`, [id, days])

before(async () => {
  if (!ready) return
  await db.connect()
  site = await makeSite('Check DC', ['supervisor', 'coordinator', 'lead', 'kiosk'])
  other = await makeSite('Other DC', ['supervisor'])
  ;[coord, boss, lead, stranger] = await Promise.all([as(site.coordinator), as(site.supervisor), as(site.lead), as(other.supervisor)])
  vendor = ok(await coord('POST', '/api/supply-vendors', { name: 'Boxes Inc', lead_time_days: 5 })).id
  for (const [name, more] of Object.entries({
    Shipper: { min_qty: 1000, max_qty: 3000, daily_usage: 100, price: 0.5 },
    Tape: { uom: 'roll', min_qty: 24, max_qty: 72, daily_usage: 2, price: 3, case_pack: 4, order_unit: 'case', order_unit_size: 4 },
    Label: { uom: 'roll', min_qty: 10, max_qty: 200, daily_usage: 5, price: 10 },
    Glove: { uom: 'box', min_qty: 20, max_qty: 100, daily_usage: 4, price: 9 },
  })) supply[name] = ok(await coord('POST', '/api/supplies', { name, vendor_id: vendor, uom: 'each', ...more })).id
  today = ok(await coord('GET', '/api/supply-counts')).today
})
after(() => db?.end())

test('a delivery put away before the count is not added on top; one after it is', { skip }, async () => {
  const o = await order('Label', 80)
  ok(await receive(o, 30))
  const empty = await count()
  assert.deepEqual([empty.id, empty.lines.length, empty.lines.every((l) => l.counted_qty == null)], [null, 4, true])
  eq(ok(await coord('GET', '/api/supply-counts')).counts.length, 0, 'looking at it starts nothing')
  ok(await enter('Label', { counted_qty: 100 }))
  eq((await count()).started_by_name, 'Check DC coordinator', 'the first number starts it')
  eq((await outlook('Label')).on_hand, 100)
  ok(await receive(o, 50))
  eq((await outlook('Label')).on_hand, 150)
})

test('the count puts what is at or below min on To order, and the status agrees', { skip }, async () => {
  eq(ok(await enter('Shipper', { counted_qty: 1000 })).to_order_qty, 2000)
  eq(ok(await enter('Tape', { counted_qty: 20 })).to_order_qty, 52)
  eq(ok(await enter('Glove', { counted_qty: 60 })).to_order_qty, null)
  eq((await outlook('Shipper')).status, 'order_now')
  eq((await outlook('Glove')).status, 'ok')
  const c = await count()
  assert.ok(c.finished_at)
  eq(c.finished_by_name, 'Check DC coordinator')
})

test('an order goes only with the quantities that were on screen, and once', { skip }, async () => {
  const { lines } = await toOrder()
  const seen = Object.fromEntries(lines.map((l) => [l.id, l.qty]))
  for (const l of lines) eq(l.runs_out_on, (await outlook(l.supply_name)).runs_out_on, 'the window says the day the outlook does')
  assert.ok(lines[0].runs_out_on > today)
  const past = await coord('POST', '/api/supply-order-suggestions/place', { vendor_id: vendor, expected: seen, confirmed_arrival: '2020-01-01' })
  eq(past.status, 400, 'a delivery before the order')
  const wrong = await coord('POST', '/api/supply-order-suggestions/place', { vendor_id: vendor, expected: { ...seen, [lines[0].id]: 5 } })
  eq(wrong.status, 409)
  eq((await toOrder()).lines.length, 2)
  const placed = ok(await coord('POST', '/api/supply-order-suggestions/place', { vendor_id: vendor, expected: seen, confirmed_arrival: lines[0].runs_out_on, request_id: randomUUID() }))
  eq(placed.order.lines.length, 2)
  eq(placed.order.confirmed_arrival, lines[0].runs_out_on)
  assert.deepEqual(placed.order.date_changes.map((c) => [c.old_date, c.new_date]), [[null, lines[0].runs_out_on]], 'the first date it was given')
  eq((await toOrder()).lines.length, 0)
  // The reply was lost and the button pressed again: the same order, not an error.
  const { request_id } = await one('SELECT request_id FROM supply_orders WHERE id = $1', [placed.order.id])
  eq(ok(await coord('POST', '/api/supply-order-suggestions/place', { vendor_id: vendor, expected: seen, request_id })).order.id, placed.order.id)
  eq((await outlook('Shipper')).status, 'on_order')
})

test('the same press sent twice makes one order and one delivery', { skip }, async () => {
  const request_id = randomUUID()
  const a = await order('Glove', 40, { request_id })
  const b = await order('Glove', 40, { request_id })
  eq(a.id, b.id)
  const again = { request_id: randomUUID() }
  ok(await receive(a, 15, again))
  eq(ok(await receive(a, 15, again)).lines[0].qty_received, 15)
  // Someone else recorded one since this page was opened.
  const stale = await coord('POST', `/api/supply-orders/${a.id}/receive`, { received_on: today, lines: [{ line_id: a.lines[0].id, qty: 15, received: 0 }] })
  eq(stale.status, 409)
  assert.match(stale.body.message, /15 box so far/)
})

test('a delivery typed wrong is corrected: stock, order and record all follow', { skip }, async () => {
  const before = (await outlook('Glove')).on_hand
  const o = await order('Glove', 50)
  const full = ok(await receive(o, 500))
  eq(full.status, 'received')
  eq((await outlook('Glove')).on_hand, before + 500)
  const d = full.deliveries[0]
  eq((await coord('PUT', `/api/supply-orders/${o.id}/deliveries/${d.id}`, { qty: 40 })).status, 400, 'a reason is required')
  const fixed = ok(await coord('PUT', `/api/supply-orders/${o.id}/deliveries/${d.id}`, { qty: 40, reason: 'Extra zero' }))
  eq(fixed.status, 'partial')
  eq(fixed.lines[0].qty_received, 40)
  eq((await outlook('Glove')).on_hand, before + 40)
  assert.match(await lastLog(), /Glove 500 → 40 box — "Extra zero"\. The order is open again/)
  const kept = await one('SELECT voided_by_name, void_reason, qty::float8 FROM supply_receipts WHERE id = $1', [d.id])
  assert.deepEqual(kept, { voided_by_name: 'Check DC coordinator', void_reason: 'Extra zero', qty: 500 })
  eq((await coord('PUT', `/api/supply-orders/${o.id}/deliveries/${d.id}`, { qty: 1, reason: 'x' })).status, 409)
  const year = Number(today.slice(0, 4))
  const spend = ok(await coord('GET', `/api/supply-reports?year=${year}`)).spend.by_vendor[0].total
  // 80 labels at 10, 15 + 40 gloves at 9.
  eq(spend, 80 * 10 + 55 * 9)
})

test('canceling an order puts what is still needed back on To order', { skip }, async () => {
  const open = ok(await coord('GET', '/api/supply-orders')).orders.find((o) => o.lines.length === 2)
  eq((await coord('POST', `/api/supply-orders/${open.id}/close`, {})).status, 400)
  ok(await coord('POST', `/api/supply-orders/${open.id}/close`, { reason: 'Vendor is out' }))
  const { lines } = await toOrder()
  assert.deepEqual(lines.map((l) => [l.supply_name, l.qty, l.estimated]), [['Shipper', 2000, true], ['Tape', 52, true]])
})

test('a number changed days later: a typo keeps its day, a recount is today\'s', { skip }, async () => {
  const l = await line('Label')
  await age(l.id, 2)
  const typo = ok(await enter('Label', { counted_qty: 101 }))
  assert.notEqual(typo.stock_on, today)
  const again = ok(await enter('Label', { counted_qty: 90, recount: true }))
  eq(again.stock_on, today)
  eq(again.first_counted_on, typo.first_counted_on, 'the On time badge does not move')
  eq((await outlook('Label')).on_hand, 90)
  assert.match(await lastLog(), /again on .*90 roll, was 101/)
})

test('correcting an on-time count days later leaves it on time, with who finished it', { skip }, async () => {
  const c = await count()
  await db.query('UPDATE supply_counts SET due_date = due_date - 7, count_date = count_date - 7 WHERE id = $1', [c.id])
  const { due } = await one('SELECT due_date::text AS due FROM supply_counts WHERE id = $1', [c.id])
  await db.query('UPDATE supply_count_lines SET first_counted_on = $2, stock_on = $2 WHERE count_id = $1', [c.id, due])
  await db.query('UPDATE supply_count_lines SET expected_qty = 60 WHERE count_id = $1 AND supply_id = $2', [c.id, supply.Glove])
  const put = (body) => boss('PUT', `/api/supply-counts/due/${due}/${supply.Glove}`, body)
  eq(ok(await put({ counted_qty: null })).count.finished_at, null, 'one supply has no number')
  // A third less than expected: taken as it is, and the count is complete.
  const done = ok(await put({ counted_qty: 40 })).count
  assert.ok(done.finished_at)
  eq(done.finished_on, due)
  eq(done.finished_by_name, 'Check DC coordinator')
  assert.match(await lastLog(), /complete — .* on time/)
})

test('a number changed after the due day is shown on its count: what it was, what it became, who', { skip }, async () => {
  const last = async () => ok(await coord('GET', '/api/supply-counts')).counts[0]
  const due = (await last()).due_date
  const gloves = async () => ok(await boss('GET', `/api/supply-counts/${(await last()).id}`)).lines.find((l) => l.supply_id === supply.Glove).changes
  await db.query('DELETE FROM supply_count_changes WHERE supply_id <> $1', [supply.Glove])
  // The test before cleared Glove and typed 40, days after its due day.
  eq((await last()).corrected, 1)
  const put = (name, body, who = coord) => who('PUT', `/api/supply-counts/due/${due}/${supply[name]}`, body)
  const saved = ok(await put('Glove', { counted_qty: 42, recount: true }))
  assert.deepEqual(saved.changes.slice(1).map((x) => [x.from_qty, x.to_qty, x.recounted, x.changed_on, x.changed_by_name]),
    [[null, 40, false, today, 'Check DC supervisor'], [40, 42, true, today, 'Check DC coordinator']])
  eq(saved.changes[0].to_qty, null, 'clearing it first hides nothing')
  ok(await put('Glove', { counted_qty: 42 }))
  eq((await gloves()).length, 3, 'the same number again is no change')
  // Changed on the day it was first counted: a typo fixed on the spot, whether that was late or not.
  await db.query('UPDATE supply_count_lines SET first_counted_on = $2 WHERE supply_id = $1', [supply.Glove, today])
  eq((await last()).corrected, 0)
  await db.query('UPDATE supply_count_lines SET first_counted_on = $2 WHERE supply_id = $1', [supply.Glove, due])
  // Changed by the due day.
  await db.query('UPDATE supply_count_changes SET changed_on = $2 WHERE supply_id = $1', [supply.Glove, due])
  assert.deepEqual(await gloves(), [])
  ok(await put('Glove', { counted_qty: 40 }))
  eq((await last()).corrected, 1)
  eq((await last()).finished_on, due, 'still on time')
})

test("this week's count opens with last week's unfinished, which stays as it was", { skip }, async () => {
  const list = async () => ok(await coord('GET', '/api/supply-counts'))
  const last = (await list()).counts[0]
  const lastWeeks = (name, counted_qty) => coord('PUT', `/api/supply-counts/due/${last.due_date}/${supply[name]}`, { counted_qty })
  eq(ok(await lastWeeks('Glove', null)).count.finished_on, null)
  const now = await list()
  assert.deepEqual([now.count_id, now.due_date > last.due_date], [null, true])
  assert.deepEqual([(await count()).id, (await count()).due_date], [null, now.due_date])
  // A supply switched off and on again between the two weeks leaves last week's alone.
  ok(await coord('PUT', `/api/supplies/${supply.Glove}`, { is_active: false }))
  ok(await coord('PUT', `/api/supplies/${supply.Glove}`, { is_active: true }))
  // Two people enter the first numbers at the same moment: one count, both numbers.
  for (const r of await Promise.all([enter('Shipper', { counted_qty: 4000 }), enter('Tape', { counted_qty: 60 }, boss)])) ok(r)
  const c = await count()
  eq(c.lines.filter((l) => l.counted_qty != null).length, 2)
  const before = (await list()).counts.find((x) => x.id === last.id)
  assert.deepEqual([before.counted, before.lines, before.finished_on], [3, 4, null])
  const ended = await lastWeeks('Glove', 50)
  eq(ended.status, 409)
  assert.match(ended.body.message, /newer count has started/)
  assert.ok(await one("SELECT 1 FROM supply_log WHERE site_id = $1 AND summary LIKE '%ended with 1 of 4 supplies not counted'", [site.siteId]))
  // What was counted on it is still where the next count starts from.
  assert.notEqual((await line('Label')).expected_qty, null)
  const due = new Date(`${last.due_date}T12:00:00Z`)
  const month = ok(await coord('GET', `/api/supply-reports?year=${due.getUTCFullYear()}`)).counts.find((m) => m.month === last.due_date.slice(0, 7))
  assert.deepEqual(month.unfinished, [{ due_date: last.due_date, counted: 3, lines: 4 }])
  const cal = ok(await coord('GET', `/api/supply-calendar?month=${last.due_date.slice(0, 7)}`))
  assert.deepEqual(cal.counts.filter((x) => x.ended).map((x) => x.id), [last.id])
  for (const day of ['2020-01-06', 'nonsense']) assert.ok([400, 409].includes((await coord('PUT', `/api/supply-counts/due/${day}/${supply.Glove}`, { counted_qty: 1 })).status), day)
})

test('a number kept on the device through lost Wi-Fi is dated when it was typed', { skip }, async () => {
  const c = await count()
  await db.query('UPDATE supply_counts SET count_date = count_date - 3 WHERE id = $1', [c.id])
  const typed = new Date(Date.now() - 26 * 3_600_000)
  const r = ok(await enter('Glove', { counted_qty: 44, typed_ago: 26 * 3600 }))
  const { d } = await one(`SELECT ($1::timestamptz AT TIME ZONE 'America/Chicago')::date::text AS d`, [typed.toISOString()])
  eq(r.first_counted_on, d)
  // Too old to trust: it counts as entered now.
  eq(ok(await enter('Label', { counted_qty: 95, typed_ago: 90 * 3600 })).first_counted_on, today)
})

test('a number typed over one the page had not seen is refused, however long ago', { skip }, async () => {
  const l = await line('Label')
  ok(await enter('Label', { counted_qty: 88 }, boss))
  for (const typed_ago of [2, 3600]) {
    const late = await enter('Label', { counted_qty: 40, was: l.counted_qty, typed_ago })
    eq(late.status, 409)
    assert.match(late.body.message, /Counted as 88 by Check DC supervisor/)
  }
  eq((await line('Label')).counted_qty, 88)
  ok(await enter('Label', { counted_qty: 87, was: 88 }))
})

test('fixing a typo after the delivery came does not order it all again', { skip }, async () => {
  ok(await enter('Tape', { counted_qty: 20 }))
  eq((await toOrder()).lines.find((l) => l.supply_name === 'Tape').qty, 52)
  const { order: o } = ok(await coord('POST', '/api/supply-order-suggestions/place', { vendor_id: vendor }))
  ok(await coord('POST', `/api/supply-orders/${o.id}/receive`, { received_on: today, lines: o.lines.map((l) => ({ line_id: l.id, qty: l.qty_ordered })) }))
  eq((await line('Tape')).delivered_since, true, 'the page asks: typo, or counted again?')
  eq(ok(await enter('Tape', { counted_qty: 22 })).to_order_qty, null)
  eq((await outlook('Tape')).on_hand, 74)
  // Counted again with the delivery on the shelf: that is all there is.
  ok(await enter('Tape', { counted_qty: 73, recount: true }))
  eq((await outlook('Tape')).on_hand, 73)
})

test('a correction to an old number leaves what was added since from the estimate', { skip }, async () => {
  const l = await line('Tape')
  ok(await enter('Tape', { counted_qty: 30, recount: true }))
  // As if counted a week ago, with nothing delivered since.
  await db.query("UPDATE supply_receipts SET voided_at = now(), void_reason = 'check' WHERE supply_id = $1 AND voided_at IS NULL", [supply.Tape])
  await db.query('UPDATE supply_count_lines SET stock_on = stock_on - 7, stock_at = stock_at - interval \'7 days\' WHERE id = $1', [l.id])
  eq((await outlook('Tape')).on_hand, 20)
  const added = ok(await coord('POST', '/api/supply-order-suggestions', { supply_ids: [supply.Tape] })).lines.find((x) => x.supply_name === 'Tape')
  eq(added.estimated, true)
  ok(await enter('Tape', { counted_qty: 29 }))
  assert.ok((await toOrder()).lines.some((x) => x.supply_name === 'Tape'))
})

test('a delivery moved to a later day still counts', { skip }, async () => {
  const o = await order('Label', 40)
  const { d: before } = await one('SELECT ($1::date - 3)::text AS d', [today])
  await db.query('UPDATE supply_orders SET ordered_on = $2 WHERE id = $1', [o.id, before])
  const got = ok(await receive(o, 40, { received_on: before })).deliveries[0]
  await db.query("UPDATE supply_receipts SET created_at = created_at - interval '3 days' WHERE id = $1", [got.id])
  ok(await enter('Label', { counted_qty: 30, recount: true }))
  eq((await outlook('Label')).on_hand, 30)
  ok(await coord('PUT', `/api/supply-orders/${o.id}/deliveries/${got.id}`, { qty: 40, received_on: today, reason: 'Wrong day' }))
  eq((await outlook('Label')).on_hand, 70)
})

test('a counted supply keeps its unit', { skip }, async () => {
  const r = await boss('PUT', `/api/supplies/${supply.Shipper}`, { uom: 'box' })
  eq(r.status, 409)
  assert.match(r.body.message, /Add a new supply/)
  ok(await boss('PUT', `/api/supplies/${supply.Shipper}`, { description: 'Still editable' }))
})

test('order dates: no typos in the year, and a wrong one can be fixed', { skip }, async () => {
  const lastYear = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`
  eq((await coord('POST', '/api/supply-orders', { vendor_id: vendor, ordered_on: lastYear, lines: [{ supply_id: supply.Label, qty_ordered: 1 }] })).status, 400)
  const o = await order('Label', 5)
  const { d } = await one('SELECT ($1::date - 3)::text AS d', [today])
  eq(ok(await coord('PUT', `/api/supply-orders/${o.id}`, { ordered_on: d })).ordered_on, d)
  assert.match(await lastLog(), /order date .* → /)
})

test('late is one rule: Orders and the Overview agree, with a date from the vendor or without', { skip }, async () => {
  const back = (n) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)
  const undated = await order('Label', 5, { ordered_on: back(60) })
  const fresh = await order('Label', 5)
  const promised = await order('Label', 5, { ordered_on: back(60), confirmed_arrival: back(3) })
  eq(undated.overdue, true, 'said late as soon as it is entered')
  const listed = ok(await coord('GET', '/api/supply-orders')).orders
  const seen = ok(await coord('GET', '/api/supply-outlook')).open_orders
  for (const [o, late] of [[undated, true], [fresh, false], [promised, true]]) {
    const [a, b] = [listed, seen].map((all) => all.find((x) => x.id === o.id))
    eq(a.overdue, late)
    assert.deepEqual([a.eta, a.eta_kind, a.overdue], [b.eta, b.eta_kind, b.overdue])
  }
  eq(listed.find((o) => o.id === promised.id).eta, back(3))
  // A date from the vendor replaces the estimate, and a finished order is not late.
  eq(ok(await coord('PUT', `/api/supply-orders/${undated.id}`, { confirmed_arrival: today })).overdue, false)
  for (const o of [undated, fresh, promised]) eq(ok(await coord('POST', `/api/supply-orders/${o.id}/close`, { reason: 'test' })).overdue, false)
})

test('closed days: a Supervisor sets them, usage skips them', { skip }, async () => {
  eq((await coord('PUT', '/api/supply-settings', { add_closed_day: { day: today, name: 'Snow' } })).status, 403)
  eq((await boss('PUT', '/api/supply-settings', { add_closed_day: { day: today } })).status, 400)
  eq(ok(await boss('PUT', '/api/supply-settings', { add_closed_day: { day: today, name: 'Snow' } })).closed_days[0].name, 'Snow')
  eq((await boss('PUT', '/api/supply-settings', { add_closed_day: { day: today, name: 'Snow' } })).status, 409)
  assert.ok(ok(await coord('GET', '/api/supply-outlook')).closed_days.includes(today))
  eq(ok(await boss('PUT', '/api/supply-settings', { remove_closed_day: today })).closed_days.length, 0)
  // A supply counted eight days ago has five or six working days' use taken off; one fewer for a closed one.
  const l = await line('Glove')
  await db.query('UPDATE supply_count_lines SET counted_qty = 100, stock_on = $2::date - 8, stock_at = NULL WHERE id = $1', [l.id, today])
  await db.query('UPDATE supply_receipts SET voided_at = now(), void_reason = \'check\' WHERE supply_id = $1 AND voided_at IS NULL', [supply.Glove])
  const before = (await outlook('Glove')).on_hand
  const { d } = await one("SELECT to_char(d, 'YYYY-MM-DD') AS d FROM generate_series($1::date - 7, $1::date - 1, '1 day') d WHERE extract(isodow FROM d) < 6 LIMIT 1", [today])
  ok(await boss('PUT', '/api/supply-settings', { add_closed_day: { day: d, name: 'Holiday' } }))
  eq((await outlook('Glove')).on_hand, before + 4)
  ok(await boss('PUT', '/api/supply-settings', { remove_closed_day: d }))
})

test('what a battery bar stands for: a Supervisor picks it, and it is only for this site', { skip }, async () => {
  eq(ok(await coord('GET', '/api/supply-outlook')).weeks_per_bar, 1)
  eq((await coord('PUT', '/api/supply-settings', { weeks_per_bar: 2 })).status, 403)
  for (const bad of [0, 5, 1.7, '2', null]) eq((await boss('PUT', '/api/supply-settings', { weeks_per_bar: bad })).status, 400)
  const saved = ok(await boss('PUT', '/api/supply-settings', { weeks_per_bar: 0.5 }))
  eq(saved.weeks_per_bar, 0.5)
  assert.match(await lastLog(), /one bar of the stock battery from 1 week to half a week/)
  eq(ok(await coord('GET', '/api/supply-outlook')).weeks_per_bar, 0.5)
  eq((await one('SELECT count(*)::int AS n FROM sites WHERE supply_weeks_per_bar <> 1')).n, 1)
  ok(await boss('PUT', '/api/supply-settings', { weeks_per_bar: 1 }))
})

test('Keep mine: saved, logged, and everyone starts with suggestions on', { skip }, async () => {
  const before = ok(await coord('GET', '/api/supplies')).find((s) => s.id === supply.Shipper)
  eq(before.own_min_max, false)
  eq((await boss('PUT', `/api/supplies/${supply.Shipper}`, { own_min_max: 'yes' })).status, 400)
  const kept = ok(await coord('PUT', `/api/supplies/${supply.Shipper}`, { own_min_max: true }))
  assert.deepEqual([kept.own_min_max, kept.min_qty, kept.max_qty], [true, before.min_qty, before.max_qty])
  assert.match(await lastLog(), /keep our own min and max no → yes/)
  eq((await outlook('Shipper')).own_min_max, true)
  ok(await coord('PUT', `/api/supplies/${supply.Shipper}`, { own_min_max: false }))
  const all = ok(await coord('GET', '/api/supply-outlook'))
  eq(all.lead_times[vendor].days, all.supplies.find((s) => s.vendor_id === vendor).lead_time.days)
})

test('only what runs out before the next count\'s order could come is offered between counts, and an order that comes too late says who to call', { skip }, async () => {
  const mill = ok(await coord('POST', '/api/supply-vendors', { name: 'Early Mill', lead_time_days: 20, contact_name: 'Dana', contact_phone: '555-0100' })).id
  const add = async (name, more) => { supply[name] = ok(await coord('POST', '/api/supplies', { name, vendor_id: mill, uom: 'each', min_qty: 100, daily_usage: 10, ...more })).id }
  await add('Soon', { max_qty: 400 })
  await add('Later', { max_qty: 400 })
  await add('No room', { max_qty: 200, moq: 90 })
  // At its min, but with months left: it waits for the count.
  await add('Slow', { max_qty: 400, daily_usage: 0.5 })
  // This week's count is done by now, and a finished one takes no new supplies by itself.
  const { id: countId } = await count()
  for (const name of ['Soon', 'Later', 'No room', 'Slow']) await db.query('INSERT INTO supply_count_lines (site_id, count_id, supply_id) VALUES ($1, $2, $3)', [site.siteId, countId, supply[name]])
  // The mill takes 20 working days and the next count is at most a week off: 101 and 115 are gone by then, 300 isn't.
  ok(await enter('Soon', { counted_qty: 101 }))
  ok(await enter('Later', { counted_qty: 300 }))
  ok(await enter('No room', { counted_qty: 115 }))
  ok(await enter('Slow', { counted_qty: 100 }))
  // As one from the estimate: the count itself put it on the list.
  await db.query('DELETE FROM supply_order_suggestions WHERE supply_id = $1', [supply.Slow])
  const list = await toOrder()
  const mine = list.runs_out_soon.filter((x) => x.vendor_name === 'Early Mill')
  assert.deepEqual(mine.map((x) => [x.supply_name, x.qty]), [['Soon', 299], ['No room', 90]], 'the first to run out on top; not what has weeks left, nor what is only at its min')
  eq(mine[0].runs_out_on, (await outlook('Soon')).runs_out_on)
  const added = ok(await coord('POST', '/api/supply-order-suggestions', { supply_ids: [supply.Soon, supply.Later] }))
  const l = added.lines.find((x) => x.supply_id === supply.Soon)
  assert.deepEqual([l.qty, l.early, l.above_min], [299, true, false])
  eq(added.lines.filter((x) => x.vendor_id === mill).length, 1)
  assert.deepEqual(added.runs_out_soon.filter((x) => x.vendor_name === 'Early Mill').map((x) => x.supply_name), ['No room'])
  assert.match(await lastLog(), /299 of Soon from Early Mill — can't wait for the next count/)
  // Counted again the same day, still above min: it stays, for what fits now.
  ok(await enter('Soon', { counted_qty: 110, recount: true }))
  const again = (await toOrder()).lines.find((x) => x.supply_id === supply.Soon)
  assert.deepEqual([again.qty, again.early, again.above_min], [290, true, false])
  // And at its min it is an ordinary line.
  ok(await enter('Soon', { counted_qty: 90, recount: true }))
  const low = (await toOrder()).lines.find((x) => x.supply_id === supply.Soon)
  assert.deepEqual([low.qty, low.early], [310, false])

  // Nine days of stock, and it comes in about six weeks.
  const far = new Date(Date.parse(`${today}T12:00:00Z`) + 42 * 86_400_000).toISOString().slice(0, 10)
  const o = ok(await coord('POST', '/api/supply-orders', { vendor_id: mill, ordered_on: today, confirmed_arrival: far, lines: [{ supply_id: supply.Soon, qty_ordered: 310 }] }))
  const late = (await toOrder()).too_late.filter((x) => x.vendor_name === 'Early Mill')
  assert.deepEqual(late.map((x) => [x.supply_name, x.order_id, x.date, x.overdue, x.out_now, x.contact_name, x.contact_phone]), [['Soon', o.id, far, false, false, 'Dana', '555-0100']])
  const { runs_out_on } = await outlook('Soon')
  eq(late[0].runs_out_on, runs_out_on)
  // On the day it runs out is in time.
  ok(await coord('PUT', `/api/supply-orders/${o.id}`, { confirmed_arrival: runs_out_on }))
  eq((await toOrder()).too_late.filter((x) => x.vendor_name === 'Early Mill').length, 0)
  // None left, one order late and another due today: that one covers it, and the tab still opens.
  ok(await enter('Later', { counted_qty: 0, recount: true }))
  const lateOne = ok(await coord('POST', '/api/supply-orders', { vendor_id: mill, ordered_on: today, lines: [{ supply_id: supply.Later, qty_ordered: 50 }] }))
  await db.query('UPDATE supply_orders SET ordered_on = $2::date - 9, confirmed_arrival = $2::date - 2 WHERE id = $1', [lateOne.id, today])
  eq((await toOrder()).too_late.find((x) => x.supply_name === 'Later').overdue, true)
  ok(await coord('POST', '/api/supply-orders', { vendor_id: mill, ordered_on: today, confirmed_arrival: today, lines: [{ supply_id: supply.Later, qty_ordered: 5000 }] }))
  eq((await toOrder()).too_late.filter((x) => x.supply_name === 'Later').length, 0)
  for (const name of ['Soon', 'Later', 'No room', 'Slow']) ok(await coord('PUT', `/api/supplies/${supply[name]}`, { is_active: false }))
})

test('the week in one line: who finished the count, and how many orders are placed', { skip }, async () => {
  const day = (n) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
  const make = async (name) => {
    const id = ok(await coord('POST', '/api/supply-vendors', { name, lead_time_days: 5 })).id
    supply[name] = ok(await coord('POST', '/api/supplies', { name, vendor_id: id, uom: 'each', min_qty: 50, max_qty: 100, daily_usage: 1 })).id
    await db.query('INSERT INTO supply_count_lines (site_id, count_id, supply_id) VALUES ($1, $2, $3)', [site.siteId, (await count()).id, supply[name]])
    return id
  }
  const week = async () => ok(await coord('GET', '/api/supply-order-week'))
  const start = await week()
  const [first, second] = [await make('Week A'), await make('Week B')]
  ok(await enter('Week A', { counted_qty: 10 }))
  const half = await week()
  assert.deepEqual([half.count.current, half.count.left, half.count.finished_on], [true, 1, null], 'one left to count')
  eq(half.vendors, start.vendors + 1)
  ok(await enter('Week B', { counted_qty: 10 }))
  const done = await week()
  assert.deepEqual([done.count.left, done.count.finished_by_name], [0, 'Check DC coordinator'])
  const placed = ok(await coord('POST', '/api/supply-order-suggestions/place', { vendor_id: first })).order
  const one_ = await week()
  assert.deepEqual([one_.vendors, one_.ordered], [done.vendors, done.ordered + 1])
  assert.ok(one_.orders.some((o) => o.id === placed.id && o.created_by_name === 'Check DC coordinator'), 'it stays on the list, with who ordered it')
  assert.deepEqual((await toOrder()).week.orders.map((o) => o.id), one_.orders.map((o) => o.id), 'To order says the same')
  // Two working days after the count, what waits has waited too long.
  eq(one_.overdue, false)
  await db.query('UPDATE supply_counts SET finished_on = $2 WHERE id = $1', [(await count()).id, day(-7)])
  eq((await week()).overdue, true)
  await db.query('UPDATE supply_counts SET finished_on = $2 WHERE id = $1', [(await count()).id, today])
  // Canceled, it isn't placed; and what it was for waits again.
  ok(await coord('POST', `/api/supply-orders/${placed.id}/close`, { reason: 'check' }))
  eq((await week()).ordered, done.ordered)
  eq(ok(await stranger('GET', '/api/supply-order-week')).orders.length, 0, 'another site sees its own')
  for (const [name, id] of [['Week A', first], ['Week B', second]]) { ok(await coord('PUT', `/api/supplies/${supply[name]}`, { is_active: false })); ok(await coord('PUT', `/api/supply-vendors/${id}`, { is_active: false })) }
})

test('one supply that will not come is taken off its order, and can be ordered again', { skip }, async () => {
  const put = (o, line) => coord('PUT', `/api/supply-orders/${o.id}`, { lines: [line] })
  const mill = ok(await coord('POST', '/api/supply-vendors', { name: 'Short Mill', lead_time_days: 5 })).id
  for (const name of ['Here', 'Gone']) {
    supply[name] = ok(await coord('POST', '/api/supplies', { name, vendor_id: mill, uom: 'roll', min_qty: 50, max_qty: 100, daily_usage: 1, price: 2 })).id
    await db.query('INSERT INTO supply_count_lines (site_id, count_id, supply_id) VALUES ($1, $2, $3)', [site.siteId, (await count()).id, supply[name]])
    ok(await enter(name, { counted_qty: 10 }))
  }
  const { order: o } = ok(await coord('POST', '/api/supply-order-suggestions/place', { vendor_id: mill }))
  const [gone, here] = ['Gone', 'Here'].map((n) => o.lines.find((l) => l.supply_name === n))
  eq((await outlook('Gone')).on_order, 90)
  const part = ok(await coord('POST', `/api/supply-orders/${o.id}/receive`, { received_on: today, lines: [{ line_id: gone.id, qty: 30 }] }))
  eq(part.status, 'partial')
  const after = ok(await put(o, { id: gone.id, not_coming: true }))
  const l = after.lines.find((x) => x.id === gone.id)
  assert.deepEqual([l.qty_ordered, l.not_coming_qty, l.qty_received], [30, 60, 30], 'the order still says 90 were asked for')
  eq((await outlook('Gone')).on_order, 0)
  eq((await toOrder()).lines.find((x) => x.supply_name === 'Gone')?.qty, 60, 'back on To order: 40 here, min 50, max 100')
  assert.match((await one(`SELECT summary FROM supply_log WHERE site_id = $1 AND summary LIKE '%not coming%' AND summary LIKE 'Edited%' ORDER BY created_at DESC LIMIT 1`, [site.siteId])).summary, /60 roll of Gone not coming/)
  eq((await put(o, { id: gone.id, not_coming: true })).status, 409, 'nothing left to take off')
  // Coming after all: what was taken off goes down again.
  const back = ok(await put(o, { id: gone.id, qty_ordered: 50 })).lines.find((x) => x.id === gone.id)
  assert.deepEqual([back.qty_ordered, back.not_coming_qty], [50, 40])
  ok(await put(o, { id: gone.id, not_coming: true }))
  // The other one is now all there is to wait for; without it the order is done, as part of it came.
  eq(ok(await put(o, { id: here.id, not_coming: true })).status, 'received')
  // Nothing came and it's all there is: that is canceling.
  const only = ok(await coord('POST', '/api/supply-orders', { vendor_id: mill, ordered_on: today, lines: [{ supply_id: supply.Here, qty_ordered: 5 }] }))
  const no = await put(only, { id: only.lines[0].id, not_coming: true })
  eq(no.status, 400)
  assert.match(no.body.message, /Cancel the order/)
  eq(ok(await coord('GET', '/api/supply-orders')).orders.find((x) => x.id === only.id).lines[0].qty_ordered, 5)
  for (const name of ['Here', 'Gone']) ok(await coord('PUT', `/api/supplies/${supply[name]}`, { is_active: false }))
})

test('a request ordered without a date gets one later, and older ones can be looked up', { skip }, async () => {
  const day = (n) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
  const ask = async (item) => ok(await boss('POST', '/api/supply-requests', { item, quantity: 1, need_by: day(9), reason: 'check', requested_for: 'Sam' })).id
  const id = await ask('Date later')
  eq((await coord('PUT', `/api/supply-requests/${id}`, { expected_on: day(3) })).status, 409, 'not ordered yet')
  ok(await coord('POST', `/api/supply-requests/${id}/order`, {}))
  eq(ok(await coord('PUT', `/api/supply-requests/${id}`, { expected_on: day(3) })).expected_on, day(3))
  assert.match(await lastLog(), /"Date later" is now due .*, was none/)
  eq((await coord('PUT', `/api/supply-requests/${id}`, { expected_on: day(-3) })).status, 400)
  eq((await stranger('PUT', `/api/supply-requests/${id}`, { expected_on: day(4) })).status, 404)
  eq((await lead('PUT', `/api/supply-requests/${id}`, { expected_on: day(4) })).status, 403)
  ok(await coord('POST', `/api/supply-requests/${id}/decline`, { reason: 'Out of stock' }))
  assert.match(await lastLog(), /^Canceled "Date later"/)
  await db.query('UPDATE purchase_requests SET declined_on = $2 WHERE id = $1', [id, day(-40)])
  const list = ok(await coord('GET', '/api/supply-requests'))
  assert.deepEqual([list.older, list.closed.some((r) => r.id === id)], [1, false])
  assert.ok(ok(await coord('GET', '/api/supply-requests?all=1')).closed.some((r) => r.id === id))
})

test('a lead time typed for the vendor is used until it is cleared, for every supply it sells', { skip }, async () => {
  const dearer = await outlook('Shipper')
  ok(await boss('PUT', `/api/supply-vendors/${vendor}`, { lead_time_days: 12 }))
  assert.match(await lastLog(), /lead time 5 days → 12 days/)
  for (const s of ok(await coord('GET', '/api/supply-outlook')).supplies.filter((x) => x.vendor_id === vendor)) {
    eq(s.lead_time.days, 12)
    eq(s.lead_time.basis, 'vendor')
  }
  ok(await boss('PUT', `/api/supply-vendors/${vendor}`, { lead_time_days: null }))
  const { lead_time } = await outlook('Shipper')
  eq(lead_time.basis, 'recent')
  eq(lead_time.days, Math.max(...lead_time.recent))
  ok(await boss('PUT', `/api/supply-vendors/${vendor}`, { lead_time_days: 5 }))
  assert.deepEqual((await outlook('Shipper')).lead_time, dearer.lead_time)
})

test('Reports use the usage in force that day, and stop when a supply is switched off', { skip }, async () => {
  const now = new Date(`${today}T12:00:00Z`)
  const year = now.getUTCFullYear() - 1
  // Last June: counted at 50 on Mon the first full week, 20 a day all month, none used now, switched off after nine days.
  const first = new Date(Date.UTC(year, 5, 1 + ((8 - new Date(Date.UTC(year, 5, 1)).getUTCDay()) % 7)))
  const iso = (days) => new Date(first.getTime() + days * 86_400_000).toISOString().slice(0, 10)
  const s = ok(await boss('POST', '/api/supplies', { name: 'Old tape', vendor_id: vendor, uom: 'roll', min_qty: 0, max_qty: 200, daily_usage: 0 }))
  const c = await one('INSERT INTO supply_counts (site_id, due_date, count_date, finished_at, finished_on) VALUES ($1, $2, $2, now(), $2) RETURNING id', [site.siteId, iso(0)])
  await db.query('INSERT INTO supply_count_lines (site_id, count_id, supply_id, counted_qty, first_counted_on, stock_on) VALUES ($1, $2, $3, 50, $4, $4)', [site.siteId, c.id, s.id, iso(0)])
  const change = (field, from, to, day) => db.query("INSERT INTO supply_changes (site_id, supply_id, field, old_value, new_value, changed_at) VALUES ($1, $2, $3, $4, $5, $6::date + interval '18 hours')", [site.siteId, s.id, field, from, to, day])
  await change('is_active', 'true', 'false', iso(9))
  await change('daily_usage', '20', '0', iso(40))
  await db.query('UPDATE supplies SET is_active = false WHERE id = $1', [s.id])
  const june = ok(await coord('GET', `/api/supply-reports?year=${year}`)).stock.find((m) => m.month === `${year}-06`)
  // Monday to the Tuesday of the week after: 50, 30 and 10 left, all under the 100 a week then, and nothing for the last four days.
  assert.deepEqual(june.nearly_out.find((x) => x.name === 'Old tape'), { name: 'Old tape', days: 7 })
  assert.deepEqual(june.ran_out.find((x) => x.name === 'Old tape'), { name: 'Old tape', days: 4 })
})

test('the upgrade dates old counts, and leaves out a time it cannot know', { skip }, async () => {
  const c = await count()
  const [plain, corrected] = c.lines
  await db.query("UPDATE supply_count_lines SET stock_on = NULL, stock_at = NULL, counted_qty = 5, first_counted_on = (counted_at AT TIME ZONE 'America/Chicago')::date WHERE id = ANY($1)", [[plain.id, corrected.id]])
  await db.query('UPDATE supply_count_lines SET counted_at = COALESCE(counted_at, now()), first_counted_on = COALESCE(first_counted_on, $2) WHERE id = ANY($1)', [[plain.id, corrected.id], today])
  await db.query("DELETE FROM supply_log WHERE entity_id = $1 AND summary LIKE 'Changed the count of%'", [c.id])
  await db.query("INSERT INTO supply_log (site_id, actor_name, area, action, entity_id, summary) VALUES ($1, 'Check DC coordinator', 'count', 'edit', $2, $3)", [site.siteId, c.id, `Changed the count of "${corrected.supply_name}" (count due) from 4 to 5 roll`])
  await db.query("DELETE FROM _data_backfills WHERE key = '045-stock-on'")
  await db.query(readFileSync(new URL('../sql-schema/migrations/045-supply-corrections.sql', import.meta.url), 'utf8'))
  const rows = await sql('SELECT id, stock_on IS NOT NULL AS day, stock_at IS NOT NULL AS time FROM supply_count_lines WHERE id = ANY($1)', [[plain.id, corrected.id]])
  assert.deepEqual(rows.find((r) => r.id === plain.id), { id: plain.id, day: true, time: true })
  assert.deepEqual(rows.find((r) => r.id === corrected.id), { id: corrected.id, day: true, time: false })
})

test('nobody else gets in: other sites, team leads, the kiosk', { skip }, async () => {
  const o = await order('Label', 5)
  const d = ok(await receive(o, 1)).deliveries[0]
  const c = await count()
  for (const [method, path, body] of [
    ['PUT', `/api/supply-orders/${o.id}`, { notes: 'x' }], ['POST', `/api/supply-orders/${o.id}/receive`, { received_on: today, lines: [] }],
    ['POST', `/api/supply-orders/${o.id}/close`, { reason: 'x' }], ['PUT', `/api/supply-orders/${o.id}/deliveries/${d.id}`, { qty: 9, reason: 'x' }],
    ['GET', `/api/supply-counts/${c.id}`], ['PUT', `/api/supply-counts/due/${c.due_date}/${c.lines[0].supply_id}`, { counted_qty: 1 }],
    ['PUT', `/api/supplies/${supply.Label}`, { min_qty: 0 }], ['GET', `/api/supplies/${supply.Label}/outlook`],
  ]) {
    eq((await stranger(method, path, body)).status, 404, `${method} ${path}`)
    eq((await lead(method, path, body)).status, 403, `${method} ${path}`)
  }
  eq(ok(await stranger('GET', '/api/supply-orders')).orders.length, 0)
  const kiosk = await as(site.kiosk)
  for (const path of ['supply-outlook', 'supply-orders', 'supply-counts', 'supplies', 'supply-log', 'supply-order-suggestions']) eq((await kiosk('GET', `/api/${path}`)).status, 403, path)
  eq((await coord('GET', '/api/supply-log')).status, 403)
})

test('a Team Lead has their own requests and what is coming in, nothing else of Supplies', { skip }, async () => {
  const theirs = ['GET /api/supply-incoming', 'GET /api/supply-requests/mine', 'POST /api/supply-requests']
  const rest = routes.filter((r) => /^\/api\/suppl/.test(r.path) && !theirs.includes(`${r.method} ${r.path}`))
  assert.ok(rest.length > 30, 'the routes were not found')
  for (const { method, path } of rest) eq((await lead(method, path, method === 'GET' ? undefined : {})).status, 403, `${method} ${path}`)
  for (const path of ['/api/supply-incoming', '/api/supply-requests/mine']) ok(await lead('GET', path))
})

test('a Site Manager works in Supplies like a Supervisor, at their own site only', { skip }, async () => {
  await db.query('UPDATE user_profiles SET is_admin = false, is_site_manager = true WHERE email = $1', [other.supervisor])
  eq(ok(await stranger('GET', '/api/supply-orders')).orders.length, 0)
  eq((await stranger('PUT', `/api/supplies/${supply.Label}`, { min_qty: 0 })).status, 404)
  const theirs = ok(await stranger('POST', '/api/supply-vendors', { name: 'Theirs' })).id
  ok(await stranger('PUT', '/api/supply-settings', { count_weekday: 2 }))
  assert.ok(ok(await stranger('GET', '/api/supply-log')).entries.length >= 2)
  assert.ok(!ok(await boss('GET', '/api/supply-vendors')).some((v) => v.id === theirs))
})

test('every write says who did what in the change log', { skip }, async () => {
  const rows = await sql('SELECT DISTINCT actor_name FROM supply_log WHERE site_id = $1 ORDER BY 1', [site.siteId])
  assert.deepEqual(rows.map((r) => r.actor_name), ['Check DC coordinator', 'Check DC supervisor'])
  assert.deepEqual((await sql('SELECT DISTINCT actor_name FROM supply_log WHERE site_id = $1', [other.siteId])).map((r) => r.actor_name), ['Other DC supervisor'])
})
