/**
 * The Supplies arithmetic (utils/supplyMath.ts), checked against numbers worked out by
 * hand. Pure: no database, no server.   npm run test
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from './load-ts.mjs'

const M = await loadTs('utils/supplyMath.ts')
const S = await loadTs('utils/supplyStatus.ts')
const eq = assert.equal

// December 2026: the 7th, 14th, 21st and 28th are Mondays.
const MON = '2026-12-07', TUE = '2026-12-08', WED = '2026-12-09', THU = '2026-12-10', FRI = '2026-12-11'
const NEXT_MON = '2026-12-14'
const CHRISTMAS = { weekdays: [1, 2, 3, 4, 5], closed: ['2026-12-24', '2026-12-25'] }
const at = (h) => 1_000_000 + h * 3600
const onHand = (count, receipts, dailyUsage, onDate, days) => M.expectedOnHand({ count, receipts, dailyUsage, onDate, days })

test('working days skip weekends and closed days', () => {
  eq(M.workingDaysBetween(MON, NEXT_MON), 5)
  eq(M.workingDaysBetween('2026-12-21', '2026-12-28', CHRISTMAS), 3)
  eq(M.addWorkingDays('2026-12-23', 1, CHRISTMAS), '2026-12-28')
  eq(M.subtractWorkingDays('2026-12-28', 1, CHRISTMAS), '2026-12-23')
})

test('a count due on a closed day is on time until the next day the site works', () => {
  eq(M.countOnTimeUntil('2026-12-28', CHRISTMAS), '2026-12-28')
  eq(M.countOnTimeUntil('2026-12-25', CHRISTMAS), '2026-12-28')
  // A count day the site doesn't normally work (a Sunday count) is not moved.
  eq(M.countOnTimeUntil('2026-12-27', CHRISTMAS), '2026-12-27')
})

test("this week's count takes over on its day, finished or not", () => {
  const over = (due_date, finished_on, due, today) => M.isCountOver({ due_date, finished_on }, due, today)
  eq(over(MON, null, MON, FRI), false)
  eq(over(MON, null, NEXT_MON, NEXT_MON), true)
  eq(over(MON, MON, NEXT_MON, NEXT_MON), true)
  // The count day moved to Friday while Monday's was under way: it goes on until Friday.
  eq(over(MON, null, FRI, TUE), false)
  eq(over(MON, null, FRI, FRI), true)
})

test('on hand: count, less usage on working days', () => {
  eq(onHand({ date: MON, qty: 1000 }, [], 100, MON), 1000)
  eq(onHand({ date: MON, qty: 1000 }, [], 100, FRI), 600)
  eq(onHand({ date: FRI, qty: 1000 }, [], 100, NEXT_MON), 900)
  eq(onHand(null, [], 100, MON), null)
  eq(onHand({ date: MON, qty: 1000 }, [], null, FRI), null)
})

test('a delivery put away before that day\'s count is not added again', () => {
  const count = { date: MON, qty: 600, at: at(10) }
  eq(onHand(count, [{ date: MON, qty: 500, at: at(8) }], 100, TUE), 500)
  eq(onHand(count, [{ date: MON, qty: 500, at: at(13) }], 100, TUE), 1000)
  // Already recorded today counts as here now.
  eq(onHand(count, [{ date: TUE, qty: 50, at: at(30) }], 100, TUE), 550)
})

test('usage never takes stock below zero and then eats a later delivery', () => {
  const count = { date: MON, qty: 100 }
  const receipts = [{ date: NEXT_MON, qty: 500 }]
  eq(onHand(count, receipts, 100, '2026-12-15'), 400)
  const chart = M.levelHistory({ from: MON, to: '2026-12-15', counts: [count], receipts, dailyUsage: 100 })
  eq(chart.at(-1).level, 400)
})

test('the chart ends at on hand now, for any mix of counts and deliveries', () => {
  const counts = [{ date: MON, qty: 800, at: at(9) }, { date: NEXT_MON, qty: 640, at: at(9) }]
  const receipts = [{ date: MON, qty: 200, at: at(7) }, { date: WED, qty: 300, at: at(50) }, { date: NEXT_MON, qty: 120, at: at(12) }, { date: '2026-12-16', qty: 75, at: at(99) }]
  for (const usage of [0, 37.5, 90, 400]) {
    const tile = onHand(counts[1], receipts, usage, '2026-12-16')
    const chart = M.levelHistory({ from: MON, to: '2026-12-16', counts, receipts, dailyUsage: usage })
    eq(chart.at(-1).level, tile)
  }
})

test('a closed day uses nothing', () => {
  eq(onHand({ date: '2026-12-21', qty: 2000 }, [], 100, '2026-12-28', CHRISTMAS), 1700)
  eq(onHand({ date: '2026-12-21', qty: 2000 }, [], 100, '2026-12-28'), 1500)
})

test('the chart and the look ahead skip closed days too', () => {
  const chart = M.levelHistory({ from: '2026-12-21', to: '2026-12-28', counts: [{ date: '2026-12-21', qty: 2000 }], receipts: [], dailyUsage: 100, days: CHRISTMAS })
  eq(chart.at(-1).level, 1700)
  const ahead = M.projectSupply({ today: '2026-12-21', onHand: 300, dailyUsage: 100, min: 0, arrivals: [], days: CHRISTMAS })
  eq(ahead.runsOutOn, '2026-12-23')
  eq(M.projectSupply({ today: '2026-12-21', onHand: 400, dailyUsage: 100, min: 0, arrivals: [], days: CHRISTMAS }).runsOutOn, '2026-12-28')
})

test('the chart uses the usage in force each day', () => {
  const usage = M.valueOn([{ date: WED, from: 100, to: 10 }], 10)
  const chart = M.levelHistory({ from: MON, to: FRI, counts: [{ date: MON, qty: 1000 }], receipts: [], dailyUsage: usage })
  assert.deepEqual(chart.map((d) => d.level), [1000, 900, 800, 790, 780])
})

test('two counts on one day: the later one stands, in any order given', () => {
  const counts = [{ date: MON, qty: 640, at: at(15) }, { date: MON, qty: 800, at: at(9) }]
  eq(M.levelHistory({ from: MON, to: TUE, counts, receipts: [], dailyUsage: 100 }).at(-1).level, 540)
})

test('a delivery recorded at the very moment of the count is in it', () => {
  eq(M.inCount({ date: MON, qty: 1, at: at(9) }, { date: MON, qty: 1, at: at(9) }), true)
  eq(M.inCount({ date: MON, qty: 1, at: at(9) }, { date: MON, qty: 1, at: null }), false)
})

test('which counts are far off', () => {
  eq(M.isFarOff(100, 90), false)
  eq(M.isFarOff(100, 89), true)
  eq(M.isFarOff(null, 50), false)
  // Michael's printhead: a whole one is as close as anyone can count.
  eq(M.isFarOff(1.75, 2), false)
  eq(M.isFarOff(1.75, 0), true)
  eq(M.isFarOff(0, 5000, 8000), true)
  eq(M.isFarOff(0, 3, 50), false)
  eq(M.isFarOff(0, 0, 50), false)
})

/** Usage 100 a day, 5 days to arrive, min 1,000, max 3,000: the table Michael approved. */
const assess = (level, { onOrder = 0, arrivals = [], min = 1000, usage = 100, lead = 5, days } = {}) => {
  const projection = M.projectSupply({ today: MON, onHand: level, dailyUsage: usage, min, arrivals, days })
  return M.assessSupply({ today: MON, projection, onHand: level, onOrder, min, dailyUsage: usage, leadDays: lead, days })
}
const toOrder = (counted, onOrder = 0, p = {}) =>
  M.suggestOrder({ uom: 'each', case_pack: null, pallet_cases: null, order_unit: 'uom', order_unit_size: null, counted, onOrder, min: 1000, max: 3000, moq: null, ...p })

test('status and To order use one meaning of min', () => {
  eq(assess(2600).status, 'ok')
  eq(assess(1900).status, 'ok')
  eq(assess(1500).status, 'order_soon')
  eq(assess(1100).status, 'order_soon')
  eq(assess(1000).status, 'order_now')
  eq(assess(1000).orderBy, MON)
  eq(assess(400).status, 'critical')
  for (let level = 0; level <= 3000; level += 50) {
    for (const onOrder of [0, 300, 1500]) {
      const s = assess(level, { onOrder, arrivals: onOrder ? [{ date: FRI, qty: onOrder }] : [] }).status
      const suggests = !!toOrder(level, onOrder)
      // Whenever To order would order it, the status says so (or worse); when it says Order now, To order agrees.
      if (suggests) assert.ok(['order_now', 'critical'].includes(s), `${level}+${onOrder}: ${s}`)
      if (s === 'order_now') assert.ok(suggests, `${level}+${onOrder}`)
    }
  }
})

test('what is on order covers it, or does not', () => {
  eq(assess(800, { onOrder: 2000, arrivals: [{ date: FRI, qty: 2000 }] }).status, 'on_order')
  // It runs out on Wednesday; the delivery is Friday.
  eq(assess(250, { onOrder: 2000, arrivals: [{ date: FRI, qty: 2000 }] }).status, 'critical')
  // Overdue: still counted as on order (never ordered twice), but not as arriving.
  eq(assess(800, { onOrder: 2000 }).status, 'on_order')
})

test('critical means out before a new order could land', () => {
  eq(assess(500).status, 'critical')
  eq(assess(600).status, 'order_now')
  eq(assess(0).status, 'critical')
})

test('min 0 still warns before it runs out', () => {
  eq(assess(601, { min: 0 }).status, 'order_soon')
  eq(assess(450, { min: 0 }).status, 'critical')
  assert.ok(assess(601, { min: 0 }).orderBy)
})

test('the min and max suggested, against sums done by hand', () => {
  const at = (p) => M.suggestedMinMax({ leadDays: 8, minimumOrder: 1, daysPerWeek: 5, ...p })
  const pair = (p) => { const s = at(p); return [s.min, s.max] }
  // 5 to the next count + 1 to place + 8 to arrive + 5 to spare = 19 days; then ten more.
  assert.deepEqual(pair({ dailyUsage: 380 }), [7220, 11020])
  assert.deepEqual(at({ dailyUsage: 380 }).days, { count: 5, place: 1, delivery: 8, cushion: 5, total: 19 })
  // A minimum order bigger than two weeks sets the max, however many months it is.
  assert.deepEqual(pair({ dailyUsage: 380, minimumOrder: 48000 }), [7220, 55220])
  eq(at({ dailyUsage: 380, minimumOrder: 48000 }).byMinimumOrder, true)
  // Used less than once a day: two spares in both. One printhead a month, ten days to come.
  assert.deepEqual(pair({ dailyUsage: 0.05, leadDays: 10 }), [4, 5])
  assert.deepEqual(pair({ dailyUsage: 1 }), [19, 29])
  // A site that works six days uses more between counts.
  assert.deepEqual(pair({ dailyUsage: 10, daysPerWeek: 6 }), [210, 330])
  // No fraction sneaks in from the sums: 0.7 x 20 is 14, not 14.000000000000002.
  eq(at({ dailyUsage: 1.1, leadDays: 9 }).min, 22)
  eq(at({ dailyUsage: 0 }), null)
  eq(at({ dailyUsage: null }), null)
})

test('a min is too low from 10% under what is suggested, unless the site keeps its own', () => {
  const s = { min_qty: 1710, daily_usage: 100, moq: null, order_unit: 'uom', order_unit_size: null, own_min_max: false }
  eq(M.suggestedMinMax({ dailyUsage: 100, leadDays: 8, minimumOrder: 1, daysPerWeek: 5 }).min, 1900)
  eq(M.minTooLowAdvice(s, 8, 5), null)
  eq(M.minTooLowAdvice({ ...s, min_qty: 1709 }, 8, 5).min, 1900)
  eq(M.minTooLowAdvice({ ...s, min_qty: 1, own_min_max: true }, 8, 5), null)
  eq(M.minTooLowAdvice({ ...s, min_qty: 0, daily_usage: null }, 8, 5), null)
  // Two pallets of 1,000 at least.
  eq(M.minTooLowAdvice({ ...s, min_qty: 1, moq: 2, order_unit: 'pallet', order_unit_size: 1000 }, 8, 5).max, 3900)
})

test('with the suggested min and max a supply counted weekly never reaches its last week', () => {
  for (const [usage, lead, size] of [[380, 8, 50], [7, 3, 12], [26, 5, 36], [1200, 15, 40000]]) {
    const { min, max } = M.suggestedMinMax({ dailyUsage: usage, leadDays: lead, minimumOrder: size, daysPerWeek: 5 })
    const pack = { uom: 'each', case_pack: null, pallet_cases: null, order_unit: 'case', order_unit_size: size, moq: null }
    let onHand = max
    const coming = []
    let least = Infinity
    for (let day = 0; day < 500; day++) {
      const order = coming[0]?.day === day ? coming.shift() : null
      if (order) onHand += order.qty
      least = Math.min(least, onHand)
      if (day % 5 === 0) {
        const s = M.suggestOrder({ ...pack, counted: onHand, onOrder: coming.reduce((t, o) => t + o.qty, 0), min, max })
        if (s) coming.push({ day: day + 1 + lead, qty: s.qty })
      }
      onHand -= usage
    }
    assert.ok(least >= 5 * usage, `${usage} a day, ${lead} days: ${least} at the lowest`)
  }
})

test('an amount in words: "each" is left out, other units are said', () => {
  const p = (more) => ({ uom: 'roll', case_pack: null, pallet_cases: null, order_unit: 'uom', order_unit_size: null, ...more })
  eq(M.orderQtyText(1045, p({ uom: 'each' })), '1,045')
  eq(M.orderQtyText(52, p()), '52 roll')
  eq(M.orderQtyText(52, p({ order_unit: 'case', order_unit_size: 4 })), '13 cases (52 roll)')
  eq(M.orderQtyText(50, p({ uom: 'Each', order_unit: 'case', order_unit_size: 25 })), '2 cases (50)')
})

test('ordering early: only what fits under the max', () => {
  const p = { uom: 'roll', case_pack: null, pallet_cases: null, order_unit: 'case', order_unit_size: 4, moq: null }
  eq(M.suggestEarly({ ...p, counted: 130, onOrder: 0, max: 220 }).units, 22)
  eq(M.suggestEarly({ ...p, counted: 130, onOrder: 0, max: 220, moq: 23 }), null)
  eq(M.suggestEarly({ ...p, counted: 218, onOrder: 0, max: 220 }), null)
})

test('the day a supply comes down to its min', () => {
  const on = (position, within = 30) => M.reachesMinOn({ today: MON, position, min: 100, dailyUsage: 10, within })
  eq(on(100), MON)
  eq(on(120), WED)
  // Friday's use takes it there, so it is so on Saturday.
  eq(on(150), M.addDaysISO(MON, 5))
  eq(on(150, 5), null)
})

test('the run-out day is right for decimal usages', () => {
  for (const usage of [0.1, 0.15, 0.7, 1.1, 2.3, 33.33]) {
    for (const days of [3, 7, 11]) {
      const p = M.projectSupply({ today: MON, onHand: Math.round(usage * days * 100) / 100, dailyUsage: usage, min: 0, arrivals: [] })
      eq(p.runsOutOn, M.addWorkingDays(MON, days - 1), `${usage} x ${days}`)
    }
  }
})

test('usage the counts show', () => {
  const counts = [{ date: MON, qty: 1000, at: at(9) }, { date: NEXT_MON, qty: 900, at: at(200) }]
  eq(M.usageSeen(counts, [{ date: WED, qty: 400, at: at(60) }]).perDay, 100)
  // Delivered on the second count's day, before it was counted: part of what was used from.
  eq(M.usageSeen(counts, [{ date: NEXT_MON, qty: 400, at: at(190) }]).perDay, 100)
  eq(M.usageSeen(counts, [{ date: NEXT_MON, qty: 400, at: at(210) }]).perDay, 20)
  eq(M.usageSeen(counts.slice(0, 1), []), null)
  // Five counts: only the last three periods, so the first (300 a day) is left out.
  const five = [3000, 1500, 1400, 1300, 1200].map((qty, i) => ({ date: M.addDaysISO(MON, 7 * i), qty }))
  assert.deepEqual([M.usageSeen(five, []).perDay, M.usageSeen(five, []).periods.length], [20, 3])
})

test('a setting as it was on a day', () => {
  const min = M.valueOn([{ date: WED, from: 400, to: 450 }, { date: FRI, from: 450, to: 100 }], 100)
  eq(min(TUE), 400); eq(min(WED), 450); eq(min(THU), 450); eq(min(NEXT_MON), 100)
  eq(M.valueOn([], 75)(MON), 75)
})

test('To order: whole cases, at least one, at least the minimum order', () => {
  const cases = { order_unit: 'case', order_unit_size: 4, case_pack: 4, min: 24, max: 72 }
  assert.deepEqual(toOrder(20, 0, cases), { units: 13, qty: 52, position: 20 })
  eq(toOrder(20, 100, cases), null)
  eq(toOrder(25, 0, cases), null)
  eq(toOrder(10, 0, { ...cases, max: 11, min: 10 }).units, 1)
  eq(toOrder(20, 0, { ...cases, moq: 20 }).units, 20)
  eq(toOrder(20, 0, { ...cases, order_unit_size: null }), null)
})

test('lead time: the number typed for the vendor, or else the slowest of the last three', () => {
  const o = (n) => ({ ordered_on: MON, received_on: M.addWorkingDays(MON, n) })
  assert.deepEqual(M.planningLeadTime([o(3), o(6), o(4), o(20)], null), { days: 6, basis: 'recent', recent: [3, 6, 4] })
  // Typed: used whatever the deliveries did, slower or faster, and they're still told.
  assert.deepEqual(M.planningLeadTime([o(3), o(6), o(4)], 5), { days: 5, basis: 'vendor', recent: [3, 6, 4] })
  eq(M.planningLeadTime([o(3)], 9).days, 9)
  eq(M.planningLeadTime([o(3)], 0).days, 0)
  eq(M.planningLeadTime([], null).days, M.ASSUMED_LEAD_TIME_DAYS)
  // Ordered Wed Dec 23, received Mon Dec 28, closed Thursday and Friday: one working day.
  eq(M.planningLeadTime([{ ordered_on: '2026-12-23', received_on: '2026-12-28' }], null, CHRISTMAS).days, 1)
})

test('how long it lasts is the day the projection runs out, nothing arriving', () => {
  eq(M.lastsDays(0, 4), 0); eq(M.lastsDays(2, 2), 1); eq(M.lastsDays(741, 260), 3); eq(M.lastsDays(1.1, 0.1), 11)
  eq(M.lastsDays(5, 0), null); eq(M.lastsDays(5, null), null); eq(M.lastsDays(0, null), 0)
  for (let i = 0; i < 300; i++) {
    const dailyUsage = (1 + ((i * 37) % 900)) / 100, qty = ((i * 7919) % 6000) / 100
    const p = M.projectSupply({ today: MON, onHand: qty, dailyUsage, min: 0, arrivals: [{ date: TUE, qty: 500 }] })
    if (qty > 0 && p.runsOutNoDelivery) eq(M.lastsDays(qty, dailyUsage), M.workingDaysBetween(MON, M.addDaysISO(p.runsOutNoDelivery, 1)), `${qty} at ${dailyUsage}`)
  }
})

test('the battery: a bar for each week, or whatever the site chose, lit until its last day', () => {
  const bars = (lasts, weeks = 1, week = 5) => M.batteryBars(lasts, weeks, week)
  assert.deepEqual([0, 1, 5, 6, 10, 11, 15, 16, 20, 200].map((n) => bars(n)), [0, 1, 1, 2, 2, 3, 3, 4, 4, 4])
  assert.deepEqual([bars(10, 2), bars(11, 2), bars(3, 0.5), bars(40, 2)], [1, 2, 2, 4])
  // A site that works Saturdays has a six-day week.
  eq(bars(6, 1, 6), 1)
  assert.deepEqual(M.BAR_WEEKS.map(M.weeksText), ['half a week', '1 week', '2 weeks', '3 weeks', '4 weeks'])
})

test('the battery is what is on site: an order changes its label, never its bars or color', () => {
  const none = { on_order: 0, overdue_order: null, next_arrival: null }
  const coming = { on_order: 500, overdue_order: null, next_arrival: { qty: 500, date: '2026-12-29', confirmed: true } }
  const b = (lasts_days, status = 'ok', order = none) => S.batteryOf({ status, lasts_days, ...order }, '2026-12-26', 1, 5)
  // A week a bar, five working days a week.
  assert.deepEqual([0, 1, 5, 6, 10, 11, 15, 16, 90].map((d) => `${b(d).bars} ${b(d).tone}`), ['0 bad', '1 bad', '1 bad', '2 act', '2 act', '3 good', '3 good', '4 good', '4 good'])
  for (const d of [0, 5, 10, 11]) for (const status of ['critical', 'order_now', 'on_order', 'order_soon', 'ok']) {
    const [bare, ordered] = [b(d, status), b(d, status, coming)]
    assert.deepEqual([ordered.bars, ordered.tone], [bare.bars, bare.tone])
  }
  eq(b(5, 'on_order', coming).label, '1 of 4 bars. Lasts 5 working days. An order is in: 500 due Tue, Dec 29.')
  eq(b(6, 'order_now').label, '2 of 4 bars. Lasts 6 working days. No order is in. Order now.')
  eq(b(11, 'critical', { on_order: 82, overdue_order: { qty: 82, date: '2026-12-16' }, next_arrival: null }).label, '3 of 4 bars. Lasts 11 working days. An order is in: 82, 10 days late. Runs out before a new order could arrive.')
  eq(b(0, 'critical').label, '0 of 4 bars. Out now. No order is in.')
  eq(b(null).bars, 4)
  eq(b(null, 'unknown'), null)
})

test('on hand reads in whole units, and never says something else than the status', () => {
  const t = (on_hand, min_qty, counted = null) => S.onHandText({ on_hand, min_qty, last_count: counted == null ? null : { qty: counted } })
  assert.deepEqual([t(1234.75, 100), t(10.5, 7), t(12, 7), t(1.25, 2)], ['1,234', '10', '12', '1'])
  eq(t(10.5, 7, 10.5), '10.5', 'just counted: as it was counted')
  eq(t(0.4, 2), '0.4', 'not out')
  eq(t(33.4, 33), '33.4', 'still above the min')
  eq(t(0, 2), '0')
  eq(t(null, 2), '—')
})

test('Coming says what to do in words, not only in color', () => {
  const c = (s) => S.comingLines({ on_order: 0, overdue_order: null, next_arrival: null, status: 'ok', ...s }, '2026-12-26')
  eq(c({})[0].text, 'Nothing')
  eq(c({ status: 'critical' })[0].text, 'Order now')
  assert.deepEqual(c({ on_order: 82, overdue_order: { qty: 82, date: '2026-12-16' }, status: 'critical' }), [{ text: '82,', late: '10 days late' }])
  assert.deepEqual(c({ on_order: 30, next_arrival: { qty: 20, date: '2026-12-29', confirmed: true }, status: 'order_now' }).map((l) => l.text), ['20 due Tue, Dec 29', '10 more', 'Order more'])
  const next = { on_order: 20, next_arrival: { qty: 20, date: '2026-12-31', confirmed: true }, status: 'critical', lasts_days: 2 }
  assert.deepEqual(c({ ...next, runs_out_no_delivery: '2026-12-29' }).at(-1), { text: 'Runs out first', bad: true })
  eq(c({ ...next, runs_out_no_delivery: '2026-12-31' }).length, 1, 'it comes that morning')
  eq(c({ ...next, lasts_days: 0, runs_out_no_delivery: '2026-12-26' }).length, 1, 'already out: Lasts says so')
})

test('placing an order says what runs out first, and when the date picked is too late', () => {
  const today = '2027-01-04'
  const lines = [{ supply_name: 'Tape', runs_out_on: '2027-01-20' }, { supply_name: 'Wrap', runs_out_on: '2027-01-15' }, { supply_name: 'Pens', runs_out_on: null }]
  const first = { text: 'Runs out first: Wrap, about Fri, Jan 15', late: false }
  assert.deepEqual(S.firstOutText(lines, '', today), first)
  assert.deepEqual(S.firstOutText(lines, '2027-01-15', today), first, 'it lands that morning')
  assert.deepEqual(S.firstOutText(lines, '2027-01-18', today), { text: 'Too late: Wrap runs out about Fri, Jan 15', late: true })
  assert.deepEqual(S.firstOutText([{ supply_name: 'Wrap', runs_out_on: today }], '', today), { text: 'Out now: Wrap', late: true })
  eq(S.firstOutText([lines[2]], '2027-01-18', today), null)
})

test('a moved date shows the first one it was given', () => {
  const o = (confirmed_arrival, ...dates) => S.movedFrom({ confirmed_arrival, date_changes: dates.map((new_date) => ({ new_date })) })
  eq(o('2027-01-08', '2027-01-08'), null)
  eq(o('2027-01-14', '2027-01-08', '2027-01-12', '2027-01-14'), '2027-01-08')
  eq(o('2027-01-08', '2027-01-08', '2027-01-12', '2027-01-08'), null, 'back where it was')
  eq(o(null, '2027-01-08', null), null)
  eq(o(null), null)
})

test('what a vendor really took reads oldest first, and one delivery reads right', () => {
  const recent = [9, 11, 8]
  eq(S.lastDeliveriesText(recent), 'The last 3 deliveries took 8, 11 and 9 working days')
  eq(S.lastDeliveriesText(recent, true), 'last 3 took 8, 11 and 9')
  eq(S.lastDeliveriesText([4, 3]), 'The last 2 deliveries took 3 and 4 working days')
  eq(S.lastDeliveriesText([1]), 'The last delivery took 1 working day')
  assert.deepEqual(recent, [9, 11, 8], 'left as it was')
})
