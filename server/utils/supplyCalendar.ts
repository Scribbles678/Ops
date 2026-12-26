/**
 * The Supplies calendar's month (docs/SUPPLIES.md phase 5; Supplies → Calendar): every
 * weekly count (done on time, done late, in progress, missed, coming up), every order
 * placed, every delivery received, and every open purchase request's needed-by date, on
 * the days they happened. Deliveries still due come from the outlook's open orders
 * (server/utils/supplyOutlook.ts), which the page loads alongside. The page writes the
 * words; this returns the facts.
 *
 * incomingMonth is the Team Leads' cut of it ("What's coming in"): deliveries due, overdue
 * and received, and purchase requests due or received — no counts, orders placed or prices.
 */
import { listOrders } from './supplyOrders'
import { countSchedule } from './supplyCounts'
import { openOrdersOutlook, vendorLeadTimes } from './supplyOutlook'
import { addDaysISO, monthGrid, weekStart, nextWeekdayAfter, countDueDate, countOnTimeUntil } from '../../utils/supplyMath'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

export const isMonth = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)

/**
 * Deliveries received between two days, one per order per day, with the vendor, the
 * order's confirmed ETA and whether the order still had something to come after it.
 */
async function deliveriesBetween(db: Queryable, siteId: string, start: string, end: string) {
  const receipts = (await db.query(
    `SELECT r.received_on::text AS d, l.order_id, s.name AS supply_name, s.uom, r.qty::float8 AS qty, r.received_by_name,
            v.name AS vendor_name, o.confirmed_arrival::text AS eta, o.received_on::text AS order_received_on
     FROM supply_receipts r
     JOIN supply_order_lines l ON l.id = r.line_id
     JOIN supply_orders o ON o.id = l.order_id
     JOIN supply_vendors v ON v.id = o.vendor_id
     JOIN supplies s ON s.id = r.supply_id
     WHERE r.site_id = $1 AND r.received_on BETWEEN $2 AND $3 AND r.voided_at IS NULL
     ORDER BY r.received_on, lower(s.name)`,
    [siteId, start, end]
  )).rows
  const out: {
    date: string; order_id: string; vendor_name: string; eta: string | null; part: boolean; by: string | null
    lines: { supply_name: string; uom: string; qty: number }[]
  }[] = []
  for (const r of receipts) {
    let d = out.find((x) => x.date === r.d && x.order_id === r.order_id)
    if (!d) {
      out.push((d = {
        date: r.d, order_id: r.order_id, vendor_name: r.vendor_name, eta: r.eta,
        part: !r.order_received_on || r.order_received_on > r.d, by: r.received_by_name, lines: [],
      }))
    }
    d.lines.push({ supply_name: r.supply_name, uom: r.uom, qty: r.qty })
  }
  return out
}

export async function calendarMonth(db: Queryable, siteId: string, today: string, month: string) {
  const grid = monthGrid(month)
  const { weekday, from, days } = await countSchedule(db, siteId)

  // Counts due or completed in (or a week either side of) the grid, with what they found.
  const counts = (await db.query(
    `SELECT c.id, c.due_date::text, c.count_date::text, c.started_at, c.started_by_name, c.finished_at,
            c.finished_on::text, c.finished_by_name, c.late_reason,
            count(l.id)::int AS lines,
            count(l.counted_qty)::int AS counted,
            count(*) FILTER (WHERE l.counted_qty < s.min_qty)::int AS below_min,
            count(*) FILTER (WHERE l.counted_qty > s.max_qty)::int AS over_max,
            array_agg(l.first_counted_on::text) FILTER (WHERE l.first_counted_on > c.due_date) AS counted_after
     FROM supply_counts c
     LEFT JOIN supply_count_lines l ON l.count_id = c.id
     LEFT JOIN supplies s ON s.id = l.supply_id
     WHERE c.site_id = $1
       AND (c.due_date BETWEEN $2::date - 7 AND $3::date + 7 OR c.finished_on BETWEEN $2 AND $3)
     GROUP BY c.id ORDER BY c.due_date`,
    [siteId, grid.start, grid.end]
  )).rows.map(({ counted_after, ...c }) => {
    const until = countOnTimeUntil(c.due_date, days)
    return { ...c, on_time_until: until, late_lines: ((counted_after ?? []) as string[]).filter((d) => d > until).length }
  })
  const firstDue = (await db.query('SELECT min(due_date)::text AS d FROM supply_counts WHERE site_id = $1', [siteId])).rows[0]?.d as string | null
  const latestDue = (await db.query('SELECT max(due_date)::text AS d FROM supply_counts WHERE site_id = $1', [siteId])).rows[0]?.d as string | null
  const activeSupplies = (await db.query('SELECT count(*)::int AS n FROM supplies WHERE site_id = $1 AND is_active', [siteId])).rows[0].n as number

  // The count due each week on the site's count day: missed once the next one is due with
  // no count that week (from the site's first count on). Until then it can still be done,
  // so it stays in `upcoming`, on its own day — the page says it's late.
  const thisDue = countDueDate(today, weekday, from)
  const nextDue = latestDue && latestDue >= thisDue ? nextWeekdayAfter(latestDue, weekday) : thisDue
  const missed: string[] = []
  const upcoming: string[] = []
  for (let monday = grid.start; monday <= grid.end; monday = addDaysISO(monday, 7)) {
    const due = addDaysISO(monday, (weekday + 6) % 7)
    const covered = counts.some((c) => weekStart(c.due_date) === monday)
    if (covered) continue
    if (due < thisDue && firstDue && due >= firstDue) missed.push(due)
  }
  for (let d = nextDue; d <= grid.end; d = addDaysISO(d, 7)) {
    if (d >= grid.start && !counts.some((c) => c.due_date === d)) upcoming.push(d)
  }

  // Orders placed and deliveries received in the grid.
  const placed = (await db.query(
    `SELECT id, ordered_on::text AS d FROM supply_orders WHERE site_id = $1 AND ordered_on BETWEEN $2 AND $3`,
    [siteId, grid.start, grid.end]
  )).rows
  const deliveries = await deliveriesBetween(db, siteId, grid.start, grid.end)
  const ids = [...new Set([...placed.map((p) => p.id as string), ...deliveries.map((d) => d.order_id)])]
  const orders = ids.length ? await listOrders(db, siteId, today, { ids }) : []

  // Open purchase requests, on their needed-by date (phase 6).
  const requests = (await db.query(
    `SELECT id, item, quantity::float8 AS quantity, need_by::text, status, requested_by_name, requested_for, team_name,
            ordered_on::text, expected_on::text
     FROM purchase_requests
     WHERE site_id = $1 AND status IN ('submitted', 'ordered') AND need_by BETWEEN $2 AND $3
     ORDER BY need_by`,
    [siteId, grid.start, grid.end]
  )).rows

  return {
    month,
    today,
    grid,
    work_days: days.weekdays,
    closed_days: days.closed,
    count_weekday: weekday,
    next_due_date: nextDue,
    active_supplies: activeSupplies,
    counts,
    missed,
    upcoming,
    placed: placed.map((p) => ({ date: p.d as string, order_id: p.id as string })),
    deliveries,
    orders,
    requests,
  }
}

/**
 * The Team Leads' "What's coming in" month: deliveries due (on the vendor's ETA, or the
 * lead-time estimate), overdue and received, and the site's purchase requests on the day
 * they're due (ordered) or came (received). What and how much, never what it cost.
 */
export async function incomingMonth(db: Queryable, siteId: string, today: string, month: string) {
  const grid = monthGrid(month)
  const { days } = await countSchedule(db, siteId)
  const leads = await vendorLeadTimes(db, siteId, days)
  const openOrders = (await openOrdersOutlook(db, siteId, today, days, leads))
    .filter((o) => o.eta && o.eta >= grid.start && o.eta <= grid.end)
  const requests = (await db.query(
    `SELECT id, item, quantity::float8 AS quantity, status, need_by::text, ordered_on::text, expected_on::text,
            received_on::text, requested_by_name, requested_for, team_name
     FROM purchase_requests
     WHERE site_id = $1
       AND ((status = 'ordered' AND expected_on BETWEEN $2 AND $3) OR (status = 'received' AND received_on BETWEEN $2 AND $3))
     ORDER BY COALESCE(received_on, expected_on)`,
    [siteId, grid.start, grid.end]
  )).rows
  return {
    month,
    today,
    grid,
    work_days: days.weekdays,
    closed_days: days.closed,
    open_orders: openOrders,
    deliveries: await deliveriesBetween(db, siteId, grid.start, grid.end),
    requests,
  }
}
