/**
 * One supply's page (docs/SUPPLIES.md phase 5; /supplies/<id>, chart A): its outlook,
 * the estimated level day by day from its counts and deliveries, the projection with and
 * without what's on order, the usage its counts show against the planning number, the
 * vendor's recent lead times, and a history of what happened to it.
 */
import { buildOutlook } from './supplyOutlook'
import { countSchedule } from './supplyCounts'
import { addDaysISO, dayLabel, levelHistory, usageSeen, usedBetween, usageDrifts, countOnTimeUntil, PROJECTION_DAYS, type StockCount, type StockReceipt } from '../../utils/supplyMath'
import { UUID } from './supplies'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

/** How far back the page's history reaches (the chart shows up to 3 months around today). */
const HISTORY_DAYS = 120

export async function supplyDetail(db: Queryable, siteId: string, supplyId: string, today: string, timeZone: string) {
  if (!UUID.test(supplyId)) throw createError({ statusCode: 404, message: 'Supply not found' })
  const s = (await db.query(
    `SELECT s.id, s.name, s.description, s.vendor_part_number, s.sap_part_number, s.is_active, s.uom,
            s.case_pack::float8 AS case_pack, s.pallet_cases, s.order_unit, s.order_unit_size::float8 AS order_unit_size, v.name AS vendor_name
     FROM supplies s JOIN supply_vendors v ON v.id = s.vendor_id WHERE s.id = $1 AND s.site_id = $2`,
    [supplyId, siteId]
  )).rows[0]
  if (!s) throw createError({ statusCode: 404, message: 'Supply not found' })
  const { days } = await countSchedule(db, siteId)
  const outlook = await buildOutlook(db, siteId, today, supplyId)
  const o = outlook.supplies[0] ?? null
  const projection = outlook.projections.get(supplyId) ?? null

  const counts = (await db.query(
    `SELECT l.count_id, c.due_date::text, COALESCE(l.stock_on, l.first_counted_on, c.count_date)::text AS date,
            extract(epoch FROM l.stock_at)::float8 AS at, l.first_counted_on::text, l.counted_qty::float8 AS qty, l.expected_qty::float8 AS expected, l.note,
            up.full_name AS counted_by
     FROM supply_count_lines l
     JOIN supply_counts c ON c.id = l.count_id
     LEFT JOIN user_profiles up ON up.id = l.counted_by
     WHERE l.supply_id = $1 AND l.site_id = $2 AND l.counted_qty IS NOT NULL
     ORDER BY c.due_date`,
    [supplyId, siteId]
  )).rows
  const receipts = (await db.query(
    `SELECT r.received_on::text AS date, r.qty::float8 AS qty, extract(epoch FROM r.created_at)::float8 AS at, r.received_by_name AS by,
            l.order_id, o.confirmed_arrival::text AS eta
     FROM supply_receipts r
     JOIN supply_order_lines l ON l.id = r.line_id
     JOIN supply_orders o ON o.id = l.order_id
     WHERE r.supply_id = $1 AND r.site_id = $2 AND r.voided_at IS NULL
     ORDER BY r.received_on`,
    [supplyId, siteId]
  )).rows
  const orders = (await db.query(
    `SELECT o.id, o.ordered_on::text, o.po_number, o.created_by_name AS by, (l.qty_ordered + l.not_coming_qty)::float8 AS qty,
            (SELECT new_date::text FROM supply_order_date_changes d WHERE d.order_id = o.id AND d.old_date IS NULL
             ORDER BY changed_at LIMIT 1) AS first_eta
     FROM supply_order_lines l JOIN supply_orders o ON o.id = l.order_id
     WHERE l.supply_id = $1 AND l.site_id = $2
     ORDER BY o.ordered_on`,
    [supplyId, siteId]
  )).rows
  const moves = (await db.query(
    `SELECT d.order_id, d.old_date::text, d.new_date::text, (d.changed_at AT TIME ZONE $2)::date::text AS changed_on, d.changed_by_name AS by
     FROM supply_order_date_changes d
     WHERE d.order_id = ANY($1::uuid[]) AND d.old_date IS NOT NULL
     ORDER BY d.changed_at`,
    [orders.map((x) => x.id), timeZone]
  )).rows

  const countPoints: StockCount[] = counts.map((c) => ({ date: c.date, qty: c.qty, at: c.at }))
  const receiptPoints: StockReceipt[] = receipts.map((r) => ({ date: r.date, qty: r.qty, at: r.at }))
  const seen = usageSeen(countPoints, receiptPoints, days)
  const planning = o?.daily_usage ?? null
  const history = planning != null
    ? levelHistory({ from: addDaysISO(today, -HISTORY_DAYS), to: today, counts: countPoints, receipts: receiptPoints, dailyUsage: planning, days })
    : []

  // What happened, newest first: counts (with what was expected and the usage since the
  // count before), deliveries, orders placed and ETA moves.
  type Row = { date: string; kind: string; what: string; qty: number | null; on_hand: number | null; expected: number | null; used_per_day: number | null; by: string | null; late: boolean }
  const events: Row[] = []
  counts.forEach((c, i) => {
    const between = i ? usedBetween(countPoints[i - 1]!, countPoints[i]!, receiptPoints, days) : null
    const used = between?.days ? Math.round((between.used / between.days) * 100) / 100 : null
    const late = !!c.first_counted_on && c.first_counted_on > countOnTimeUntil(c.due_date, days)
    events.push({ date: c.date, kind: 'count', what: late ? 'Counted late' : 'Counted', qty: null, on_hand: c.qty, expected: c.expected, used_per_day: used, by: c.counted_by, late })
  })
  for (const r of receipts) {
    const late = !!r.eta && r.date > r.eta
    events.push({ date: r.date, kind: 'received', what: r.eta ? (late ? `Received late, expected ${dayLabel(r.eta)}` : 'Received on time') : 'Received', qty: r.qty, on_hand: null, expected: null, used_per_day: null, by: r.by, late })
  }
  for (const x of orders) {
    events.push({ date: x.ordered_on, kind: 'ordered', what: x.first_eta ? `Ordered, expected ${dayLabel(x.first_eta)}` : 'Ordered', qty: x.qty, on_hand: null, expected: null, used_per_day: null, by: x.by, late: false })
  }
  for (const m of moves) {
    events.push({ date: m.changed_on, kind: 'moved', what: `Expected date moved to ${dayLabel(m.new_date)}, was ${dayLabel(m.old_date)}`, qty: null, on_hand: null, expected: null, used_per_day: null, by: m.by, late: false })
  }
  events.sort((a, b) => b.date.localeCompare(a.date))

  return {
    today,
    work_days: days.weekdays,
    closed_days: days.closed,
    supply: { ...s, ...(o ?? {}) },
    outlook: o,
    projection: projection ? projection.days.slice(0, PROJECTION_DAYS) : [],
    history,
    counts: countPoints,
    receipts: receiptPoints,
    usage: {
      planning,
      seen: seen ? { per_day: seen.perDay, used: seen.used, days: seen.days, periods: seen.periods.length } : null,
      drifts: usageDrifts(planning, seen?.perDay ?? null),
    },
    events: events.slice(0, 60),
  }
}
