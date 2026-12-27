/**
 * Where every supply stands, and where it's heading (docs/SUPPLIES.md phase 5): on hand
 * now, what's on order and when it lands, the day it drops below min and the day it runs
 * out, the latest day to order, and a status — critical / order now / on order / order
 * soon / ok. The calendar's panels and tiles, the Supplies tab's status list, a supply's
 * chart and the home card all read this. The arithmetic is utils/supplyMath.ts; this file
 * gathers the rows it needs.
 *
 *   on hand now   = the last count, then day by day what arrived less the planning usage
 *   arrivals      = each open order's not-yet-received quantity, on the vendor's confirmed
 *                   ETA, or (none given) on the order date + the vendor's planning lead time.
 *                   An overdue delivery isn't counted on — it isn't here and has no date.
 */
import { listOrders } from './supplyOrders'
import { countSchedule } from './supplyCounts'
import {
  expectedOnHand, inCount, projectSupply, assessSupply, suggestedMin, planningLeadTime, addWorkingDays, addDaysISO, daysBetween,
  workingDaysBetween, lastsDays, PROJECTION_DAYS, STATUS_RANK, type Arrival, type Projection, type SiteDays, type StockCount, type StockReceipt,
} from '../../utils/supplyMath'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

export type SupplyStatus = 'critical' | 'order_now' | 'on_order' | 'order_soon' | 'ok' | 'unknown'

export interface LeadTime { days: number; basis: 'recent' | 'vendor' | 'assumed'; recent: number[] }

export interface OpenOrderOutlook {
  id: string
  vendor_id: string
  vendor_name: string
  po_number: string | null
  ordered_on: string
  created_by_name: string | null
  status: 'open' | 'partial'
  /** When it should land: the confirmed ETA, else an estimate from the vendor's lead time. */
  eta: string | null
  eta_kind: 'confirmed' | 'estimated'
  /** Its ETA (confirmed or estimated) has passed and it isn't all here. */
  overdue: boolean
  /** The confirmed ETA before its last move, and when it moved (an instant; the page shows its local day). */
  moved_from: string | null
  moved_at: string | null
  lines: { supply_id: string; supply_name: string; uom: string; remaining: number }[]
}

export interface SupplyOutlook {
  id: string
  name: string
  vendor_id: string
  vendor_name: string
  uom: string
  category: string | null
  min_qty: number
  max_qty: number
  daily_usage: number | null
  last_count: { qty: number; date: string } | null
  received_since: number
  /** Estimated; null when it has never been counted. */
  on_hand: number | null
  /** Not yet received, across its open orders. */
  on_order: number
  next_arrival: { date: string; qty: number; confirmed: boolean; order_id: string } | null
  overdue_order: { order_id: string; date: string; qty: number; confirmed: boolean } | null
  lead_time: LeadTime
  below_min_on: string | null
  runs_out_on: string | null
  below_min_no_delivery: string | null
  runs_out_no_delivery: string | null
  /** Working days from today through the run-out day. */
  runs_out_working_days: number | null
  /** How many working days what's on hand lasts, not counting what's coming; 0 when out. */
  lasts_days: number | null
  /** The day to order by: when on hand + on order comes down to min (utils/supplyMath.ts assessSupply). */
  order_by: string | null
  /** A better min when this one is too low for the vendor's lead time; null when it's fine. */
  min_suggested: number | null
  status: SupplyStatus
  /** Why the status is unknown: never counted, or no daily usage to project with. */
  unknown_reason: 'no_count' | 'no_usage' | null
}

/** Each vendor's planning lead time (utils/supplyMath.ts planningLeadTime). */
export async function vendorLeadTimes(db: Queryable, siteId: string, days: SiteDays): Promise<Map<string, LeadTime>> {
  const vendors = (await db.query('SELECT id, lead_time_days FROM supply_vendors WHERE site_id = $1', [siteId])).rows
  const received = (await db.query(
    `SELECT vendor_id, ordered_on::text, received_on::text FROM supply_orders
     WHERE site_id = $1 AND received_on IS NOT NULL ORDER BY received_on DESC, ordered_on DESC`,
    [siteId]
  )).rows
  return new Map(vendors.map((v) => [
    v.id as string,
    planningLeadTime(received.filter((o) => o.vendor_id === v.id), v.lead_time_days ?? null, days),
  ]))
}

/** The site's open orders with when each should land (the Coming in panel, the projections). */
export async function openOrdersOutlook(
  db: Queryable, siteId: string, today: string, days: SiteDays, leads: Map<string, LeadTime>
): Promise<OpenOrderOutlook[]> {
  const orders = await listOrders(db, siteId, today, 'open')
  return orders.map((o): OpenOrderOutlook => {
    const confirmed = o.confirmed_arrival as string | null
    const lead = leads.get(o.vendor_id)?.days
    const eta = confirmed ?? (lead != null ? addWorkingDays(o.ordered_on, lead, days) : null)
    const moves = o.date_changes.filter((c: any) => c.old_date && c.new_date)
    const lastMove = moves.at(-1)
    return {
      id: o.id,
      vendor_id: o.vendor_id,
      vendor_name: o.vendor_name,
      po_number: o.po_number,
      ordered_on: o.ordered_on,
      created_by_name: o.created_by_name,
      status: o.status as 'open' | 'partial',
      eta,
      eta_kind: confirmed ? 'confirmed' : 'estimated',
      overdue: !!eta && eta < today,
      moved_from: lastMove?.old_date ?? null,
      moved_at: lastMove ? new Date(lastMove.changed_at).toISOString() : null,
      lines: o.lines
        .map((l: any) => ({ supply_id: l.supply_id, supply_name: l.supply_name, uom: l.uom, remaining: Math.max(0, l.qty_ordered - l.qty_received) }))
        .filter((l: any) => l.remaining > 0),
    }
  }).sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.eta ?? '9999').localeCompare(b.eta ?? '9999'))
}

/**
 * Every active supply's outlook, most urgent first (or one supply's, with its full
 * projection, for the chart).
 */
export async function buildOutlook(db: Queryable, siteId: string, today: string, supplyId?: string) {
  const { days, weeksPerBar } = await countSchedule(db, siteId)
  const leads = await vendorLeadTimes(db, siteId, days)
  const openOrders = await openOrdersOutlook(db, siteId, today, days, leads)

  const supplies = (await db.query(
    `SELECT s.id, s.name, s.vendor_id, v.name AS vendor_name, s.uom, s.category,
            s.min_qty::float8 AS min_qty, s.max_qty::float8 AS max_qty, s.daily_usage::float8 AS daily_usage
     FROM supplies s JOIN supply_vendors v ON v.id = s.vendor_id
     WHERE s.site_id = $1 AND s.is_active AND ($2::uuid IS NULL OR s.id = $2::uuid)
     ORDER BY lower(s.name)`,
    [siteId, supplyId ?? null]
  )).rows
  // Each supply's latest counted amount and when it was true (migration 045), and what has
  // arrived since the earliest of those.
  const lastCounts = new Map<string, StockCount>(
    (await db.query(
      `SELECT DISTINCT ON (l.supply_id) l.supply_id, l.counted_qty::float8 AS qty,
              COALESCE(l.stock_on, l.first_counted_on, c.count_date)::text AS date, extract(epoch FROM l.stock_at)::float8 AS at
       FROM supply_count_lines l JOIN supply_counts c ON c.id = l.count_id
       WHERE l.site_id = $1 AND l.counted_qty IS NOT NULL AND ($2::uuid IS NULL OR l.supply_id = $2::uuid)
       ORDER BY l.supply_id, c.due_date DESC`,
      [siteId, supplyId ?? null]
    )).rows.map((r) => [r.supply_id, { qty: r.qty, date: r.date, at: r.at }])
  )
  const earliest = [...lastCounts.values()].map((c) => c.date).sort()[0] ?? today
  const receipts = new Map<string, StockReceipt[]>()
  for (const r of (await db.query(
    `SELECT supply_id, received_on::text AS date, qty::float8 AS qty, extract(epoch FROM created_at)::float8 AS at
     FROM supply_receipts WHERE site_id = $1 AND received_on BETWEEN $2 AND $3 AND voided_at IS NULL`,
    [siteId, earliest, today]
  )).rows) receipts.set(r.supply_id, [...(receipts.get(r.supply_id) ?? []), r])

  const projections = new Map<string, Projection>()
  const out = supplies.map((s): SupplyOutlook => {
    const lead = leads.get(s.vendor_id) ?? planningLeadTime([], null, days)
    const last = lastCounts.get(s.id) ?? null
    const arrived = receipts.get(s.id) ?? []
    const receivedSince = last ? arrived.filter((r) => !inCount(r, last)).reduce((t, r) => t + r.qty, 0) : 0
    const mine = openOrders.flatMap((o) => o.lines.filter((l) => l.supply_id === s.id).map((l) => ({ o, qty: l.remaining })))
    const arrivals: (Arrival & { confirmed: boolean; order_id: string })[] = mine
      .filter(({ o }) => o.eta && !o.overdue)
      .map(({ o, qty }) => ({ date: o.eta!, qty, confirmed: o.eta_kind === 'confirmed', order_id: o.id }))
      .sort((a, b) => a.date.localeCompare(b.date))
    const overdue = mine.find(({ o }) => o.overdue)
    const base = {
      id: s.id, name: s.name, vendor_id: s.vendor_id, vendor_name: s.vendor_name, uom: s.uom, category: s.category,
      min_qty: s.min_qty, max_qty: s.max_qty, daily_usage: s.daily_usage,
      last_count: last && { qty: last.qty, date: last.date }, received_since: Math.round(receivedSince * 100) / 100,
      on_order: Math.round(mine.reduce((t, x) => t + x.qty, 0) * 100) / 100,
      next_arrival: arrivals[0] ? { date: arrivals[0].date, qty: arrivals[0].qty, confirmed: arrivals[0].confirmed, order_id: arrivals[0].order_id } : null,
      overdue_order: overdue ? { order_id: overdue.o.id, date: overdue.o.eta!, qty: overdue.qty, confirmed: overdue.o.eta_kind === 'confirmed' } : null,
      lead_time: lead,
    }
    const blank = { below_min_on: null, runs_out_on: null, below_min_no_delivery: null, runs_out_no_delivery: null, runs_out_working_days: null, lasts_days: null, order_by: null, min_suggested: null }
    if (!last) return { ...base, ...blank, on_hand: null, status: 'unknown', unknown_reason: 'no_count' }
    if (s.daily_usage == null) {
      return { ...base, ...blank, on_hand: Math.round((last.qty + receivedSince) * 100) / 100, status: 'unknown', unknown_reason: 'no_usage' }
    }
    const onHand = expectedOnHand({ count: last, receipts: arrived, dailyUsage: s.daily_usage, onDate: today, days })!
    // Far enough to see past the vendor's lead time, however long.
    const horizon = Math.max(PROJECTION_DAYS, daysBetween(today, addWorkingDays(today, lead.days, days)) + 8)
    const projection = projectSupply({ today, onHand, dailyUsage: s.daily_usage, min: s.min_qty, arrivals, horizon, days })
    projections.set(s.id, projection)
    const a = assessSupply({ today, projection, onHand, onOrder: base.on_order, min: s.min_qty, dailyUsage: s.daily_usage, leadDays: lead.days, days })
    return {
      ...base,
      on_hand: onHand,
      below_min_on: projection.belowMinOn,
      runs_out_on: projection.runsOutOn,
      below_min_no_delivery: projection.belowMinNoDelivery,
      runs_out_no_delivery: projection.runsOutNoDelivery,
      runs_out_working_days: projection.runsOutOn ? workingDaysBetween(today, addDaysISO(projection.runsOutOn, 1), days) : null,
      lasts_days: lastsDays(onHand, s.daily_usage),
      order_by: a.orderBy,
      min_suggested: suggestedMin({ min: s.min_qty, dailyUsage: s.daily_usage, leadDays: lead.days, days }),
      status: a.status,
      unknown_reason: null,
    }
  })

  out.sort((a, b) =>
    STATUS_RANK[a.status]! - STATUS_RANK[b.status]!
    || (a.runs_out_on ?? '9999').localeCompare(b.runs_out_on ?? '9999')
    || (a.order_by ?? '9999').localeCompare(b.order_by ?? '9999')
    || a.name.localeCompare(b.name))

  return {
    today,
    work_days: days.weekdays,
    closed_days: days.closed,
    weeks_per_bar: weeksPerBar,
    supplies: out,
    open_orders: openOrders,
    summary: {
      below_min: out.filter((s) => s.on_hand != null && s.on_hand < s.min_qty).length,
      critical: out.filter((s) => s.status === 'critical').length,
      order_now: out.filter((s) => s.status === 'order_now').length,
      unknown: out.filter((s) => s.status === 'unknown').length,
      overdue_deliveries: openOrders.filter((o) => o.overdue).length,
    },
    projections,
  }
}
