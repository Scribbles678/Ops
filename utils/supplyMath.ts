/**
 * Supplies arithmetic (docs/SUPPLIES.md), in ONE pure module: the supplies list, its
 * CSV, the weekly count, the calendar, the run-out chart, the status of every supply and
 * the Reports all use it, on the server and in the page — this repo's recurring failure
 * is one rule written twice. Dates are 'YYYY-MM-DD' strings throughout: calendar days at
 * the site, never instants.
 */

/**
 * The days a site works when nobody has set them (0 = Sunday … 6 = Saturday):
 * Monday–Friday. A Supervisor sets the site's own in Supplies → Settings
 * (sites.supply_work_days, migration 039). Usage happens on working days only.
 */
export const DEFAULT_WORK_DAYS: readonly number[] = [1, 2, 3, 4, 5]

/**
 * Working days in a year for the cost estimate: 52 weeks of the site's working days,
 * less about ten holidays. 250 for Monday–Friday.
 */
export const workingDaysPerYear = (workDays: readonly number[] = DEFAULT_WORK_DAYS): number =>
  52 * workDays.length - 10
export const WORKING_DAYS_PER_YEAR = workingDaysPerYear()

/**
 * The weekday a site's count is due when nobody has changed it (0 = Sunday … 6 =
 * Saturday): Monday. A Supervisor sets the site's own in Supplies → Settings
 * (sites.supply_count_weekday, migration 034).
 */
export const COUNT_WEEKDAY = 1

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

/** A counted amount further than this from the expected one needs a note (10%). */
export const VARIANCE_NOTE_SHARE = 0.1

/** Planning daily usage this far from what the counts show asks the coordinator to update it (10%). */
export const USAGE_DRIFT_SHARE = 0.1

/** The lead time planned with when a vendor has neither recent orders nor a typical lead time set. */
export const ASSUMED_LEAD_TIME_DAYS = 5

/** How far ahead projections run, in calendar days. */
export const PROJECTION_DAYS = 120

/**
 * Estimated annual cost of a supply: planning daily usage × working days × price per
 * UofM. null when the usage or the price isn't known — never a guessed 0.
 */
export const estimatedAnnualCost = (
  dailyUsage: number | null, price: number | null, workDays: readonly number[] = DEFAULT_WORK_DAYS
): number | null =>
  dailyUsage == null || price == null ? null : dailyUsage * workingDaysPerYear(workDays) * price

// Calendar-day helpers on 'YYYY-MM-DD', at UTC noon so no time zone or DST can move a day.
const toDay = (iso: string) => new Date(`${iso}T12:00:00Z`)
const fromDay = (d: Date) => d.toISOString().slice(0, 10)
export const addDaysISO = (iso: string, n: number): string => {
  const d = toDay(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return fromDay(d)
}
const weekday = (iso: string) => toDay(iso).getUTCDay()

/** Calendar days from `from` to `to` (negative when `to` is earlier). */
export const daysBetween = (from: string, to: string): number =>
  Math.round((toDay(to).getTime() - toDay(from).getTime()) / 86_400_000)

/** "2026-10-26" → "Mon, Oct 26": how the Supplies screens and messages show a date. */
export const dayLabel = (iso: string): string =>
  toDay(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

/** Is this a day the site works? */
export const isSupplyWorkingDay = (iso: string, workDays: readonly number[] = DEFAULT_WORK_DAYS): boolean =>
  workDays.includes(weekday(iso))

/** Working days in [from, to): the days whose usage has happened between a count on `from` and one on `to`. */
export function workingDaysBetween(from: string, to: string, workDays: readonly number[] = DEFAULT_WORK_DAYS): number {
  let n = 0
  for (let d = from; d < to; d = addDaysISO(d, 1)) if (isSupplyWorkingDay(d, workDays)) n++
  return n
}

/** The working day `n` working days after `iso` (n = 0 gives `iso` itself). */
export function addWorkingDays(iso: string, n: number, workDays: readonly number[] = DEFAULT_WORK_DAYS): string {
  let d = iso
  for (let left = n; left > 0;) {
    d = addDaysISO(d, 1)
    if (isSupplyWorkingDay(d, workDays)) left--
  }
  return d
}

/** The working day `n` working days before `iso` (n = 0 gives `iso` itself). */
export function subtractWorkingDays(iso: string, n: number, workDays: readonly number[] = DEFAULT_WORK_DAYS): string {
  let d = iso
  for (let left = n; left > 0;) {
    d = addDaysISO(d, -1)
    if (isSupplyWorkingDay(d, workDays)) left--
  }
  return d
}

/** The Monday on or before `iso`: weeks on the Supplies calendar run Monday–Sunday. */
export const weekStart = (iso: string): string => addDaysISO(iso, -((weekday(iso) + 6) % 7))

/** The calendar grid for a month ('YYYY-MM'): Monday before its 1st to Sunday after its last day. */
export function monthGrid(month: string): { first: string; last: string; start: string; end: string } {
  const first = `${month}-01`
  const [y, m] = month.split('-').map(Number) as [number, number]
  const last = fromDay(new Date(Date.UTC(y, m, 0, 12)))
  return { first, last, start: weekStart(first), end: addDaysISO(weekStart(last), 6) }
}

/** The first `day` (a weekday number) on or after `iso`. */
export const firstWeekdayOnOrAfter = (iso: string, day: number): string =>
  addDaysISO(iso, (day - weekday(iso) + 7) % 7)

/** The first `day` strictly after `iso`: the count after one due on `iso`. */
export const nextWeekdayAfter = (iso: string, day: number): string =>
  addDaysISO(iso, ((day - weekday(iso) + 7) % 7) || 7)

/**
 * The due date of the count for `today`: the latest count day on or before it. When the
 * day was changed, `from` is the first due date on the new day (migration 034); until
 * then the count due is that one, so a change never makes a count late after the fact.
 */
export const countDueDate = (today: string, day: number = COUNT_WEEKDAY, from: string | null = null): string =>
  from && today < from ? from : addDaysISO(today, -((weekday(today) - day + 7) % 7))

/**
 * What a count on `onDate` should find: the last count, plus what was received since,
 * less the planning usage for the working days in between. null when there's no earlier
 * count or no planning usage to go on. Never below 0; rounded to the cent like the counts.
 * Also "on hand now": the same estimate for today.
 */
export function expectedOnHand(p: {
  lastCounted: number | null
  lastCountDate: string | null
  receivedSince: number
  dailyUsage: number | null
  onDate: string
  workDays?: readonly number[]
}): number | null {
  if (p.lastCounted == null || p.lastCountDate == null || p.dailyUsage == null) return null
  const v = p.lastCounted + p.receivedSince - p.dailyUsage * workingDaysBetween(p.lastCountDate, p.onDate, p.workDays)
  return Math.max(0, Math.round(v * 100) / 100)
}

/** Does a count this far from what was expected need a note saying why? */
export const needsVarianceNote = (expected: number | null, counted: number | null): boolean =>
  expected != null && counted != null && expected > 0 && Math.abs(counted - expected) / expected > VARIANCE_NOTE_SHARE

// ---- Vendor lead times ---------------------------------------------------------------------

/**
 * The lead time to plan an order with, in business days: the SLOWEST of the vendor's last
 * three received orders (placed → received) — running out is the expensive mistake, so not
 * the average. Until three orders exist, the slowest of those and the vendor's typical lead
 * time; with neither, ASSUMED_LEAD_TIME_DAYS. `recent` is newest first.
 */
export function planningLeadTime(
  recent: { ordered_on: string; received_on: string }[], vendorDays: number | null, workDays: readonly number[] = DEFAULT_WORK_DAYS
): { days: number; basis: 'recent' | 'vendor' | 'assumed'; recent: number[] } {
  const last3 = recent.slice(0, 3).map((o) => workingDaysBetween(o.ordered_on, o.received_on, workDays))
  if (last3.length >= 3) return { days: Math.max(...last3), basis: 'recent', recent: last3 }
  if (vendorDays != null) return { days: Math.max(vendorDays, ...last3), basis: 'vendor', recent: last3 }
  if (last3.length) return { days: Math.max(...last3), basis: 'recent', recent: last3 }
  return { days: ASSUMED_LEAD_TIME_DAYS, basis: 'assumed', recent: [] }
}

// ---- Projection ----------------------------------------------------------------------------

/** Something on order, landing on `date` (the vendor's confirmed ETA, or an estimate from its lead time). */
export interface Arrival { date: string; qty: number }

export interface ProjectionDay {
  date: string
  /** End of day, counting what's on order. */
  level: number
  /** End of day if nothing on order arrives. */
  levelNoDelivery: number
  /** What lands that day. */
  arriving: number
}

export interface Projection {
  days: ProjectionDay[]
  belowMinOn: string | null
  runsOutOn: string | null
  belowMinNoDelivery: string | null
  runsOutNoDelivery: string | null
}

/**
 * Day by day from today: deliveries land in the morning, usage comes off on working days.
 * Starts from the estimate of what's on hand now (expectedOnHand for today). Arrivals
 * dated before today — an overdue delivery — are left out: it isn't here, and it has no
 * date to count on. A level is never projected below 0.
 */
export function projectSupply(p: {
  today: string
  onHand: number
  dailyUsage: number
  min: number
  arrivals: Arrival[]
  days?: number
  workDays?: readonly number[]
}): Projection {
  const out: ProjectionDay[] = []
  let level = p.onHand
  let bare = p.onHand
  const r: Projection = { days: out, belowMinOn: null, runsOutOn: null, belowMinNoDelivery: null, runsOutNoDelivery: null }
  for (let i = 0; i < (p.days ?? PROJECTION_DAYS); i++) {
    const date = addDaysISO(p.today, i)
    const arriving = p.arrivals.filter((a) => a.date === date).reduce((t, a) => t + a.qty, 0)
    level += arriving
    if (isSupplyWorkingDay(date, p.workDays)) {
      level -= p.dailyUsage
      bare -= p.dailyUsage
    }
    level = Math.max(0, level)
    bare = Math.max(0, bare)
    out.push({ date, level: Math.round(level * 100) / 100, levelNoDelivery: Math.round(bare * 100) / 100, arriving })
    if (!r.belowMinOn && level < p.min) r.belowMinOn = date
    if (!r.runsOutOn && level <= 0) r.runsOutOn = date
    if (!r.belowMinNoDelivery && bare < p.min) r.belowMinNoDelivery = date
    if (!r.runsOutNoDelivery && bare <= 0) r.runsOutNoDelivery = date
  }
  return r
}

/**
 * How urgent a supply is, from its projection and the vendor's lead time:
 *
 *   critical   — it runs out (even with what's on order) before a new order could land
 *   order_now  — a new order placed today would only just land before it drops below min
 *   on_order   — below min now, or would run out before a new order could land, but an
 *                order on the way covers it
 *   order_soon — the order-by date is within the next 7 days
 *   ok
 *
 * `orderBy`: the latest day to place the next order — the first day on or after the
 * earliest a new order could land that the level is below min, less the lead time.
 */
export function assessSupply(p: {
  today: string
  projection: Projection
  onHand: number
  min: number
  leadDays: number
  onOrder: boolean
  workDays?: readonly number[]
}): { status: 'critical' | 'order_now' | 'on_order' | 'order_soon' | 'ok'; orderBy: string | null; belowMinAt: string | null } {
  const arriveBy = addWorkingDays(p.today, p.leadDays, p.workDays)
  const dip = p.projection.days.find((d) => d.date >= arriveBy && d.level < p.min)?.date ?? null
  const orderByRaw = dip ? subtractWorkingDays(dip, p.leadDays, p.workDays) : null
  const orderBy = orderByRaw && orderByRaw < p.today ? p.today : orderByRaw
  if (p.projection.runsOutOn && p.projection.runsOutOn <= arriveBy) return { status: 'critical', orderBy, belowMinAt: dip }
  if (orderBy && orderBy <= p.today) return { status: 'order_now', orderBy, belowMinAt: dip }
  const tightWithout = p.onHand < p.min || (!!p.projection.runsOutNoDelivery && p.projection.runsOutNoDelivery <= arriveBy)
  if (p.onOrder && tightWithout) return { status: 'on_order', orderBy, belowMinAt: dip }
  if (orderBy && orderBy <= addDaysISO(p.today, 7)) return { status: 'order_soon', orderBy, belowMinAt: dip }
  return { status: 'ok', orderBy, belowMinAt: dip }
}

/** Severity for sorting "most urgent first": lower is more urgent. */
export const STATUS_RANK: Record<string, number> = { critical: 0, order_now: 1, on_order: 2, order_soon: 3, ok: 4, unknown: 5 }

// ---- What the counts show ------------------------------------------------------------------

/**
 * Usage the counts show over (up to) the last three count-to-count periods: (earlier
 * count + received in between − later count) ÷ working days between, totalled across the
 * periods. Receipts on a count's own day count toward the period after it, as in
 * expectedOnHand. null with fewer than two counts. `counts` oldest first.
 */
export function usageSeen(
  counts: { date: string; qty: number }[], receipts: { date: string; qty: number }[], workDays: readonly number[] = DEFAULT_WORK_DAYS
): { perDay: number; used: number; days: number; periods: { from: string; to: string; used: number; days: number }[] } | null {
  const recent = counts.slice(-4)
  if (recent.length < 2) return null
  const periods = []
  for (let i = 1; i < recent.length; i++) {
    const a = recent[i - 1]!
    const b = recent[i]!
    const received = receipts.filter((r) => r.date >= a.date && r.date < b.date).reduce((t, r) => t + r.qty, 0)
    periods.push({ from: a.date, to: b.date, used: a.qty + received - b.qty, days: workingDaysBetween(a.date, b.date, workDays) })
  }
  const used = periods.reduce((t, x) => t + x.used, 0)
  const days = periods.reduce((t, x) => t + x.days, 0)
  if (!days) return null
  return { perDay: Math.round((used / days) * 100) / 100, used: Math.round(used * 100) / 100, days, periods }
}

/** Do the counts disagree with the planning usage by more than USAGE_DRIFT_SHARE? */
export const usageDrifts = (planning: number | null, seen: number | null): boolean =>
  planning != null && seen != null && planning > 0 && Math.abs(seen - planning) / planning > USAGE_DRIFT_SHARE

/**
 * The estimated level of a supply at the START of each day from `from` to `to`
 * (inclusive): a count sets it on its day (counting happens before the day's use);
 * each day then adds what arrived and takes off the planning usage on working days —
 * the same rule as expectedOnHand, so today's value is "on hand now". The chart's solid
 * line and the Reports' days below min come from this. Days before the first count are
 * left out. Counts and receipts may be in any order.
 */
export function levelHistory(p: {
  from: string
  to: string
  counts: { date: string; qty: number }[]
  receipts: { date: string; qty: number }[]
  dailyUsage: number
  workDays?: readonly number[]
}): { date: string; level: number; counted: boolean }[] {
  const counts = [...p.counts].sort((a, b) => a.date.localeCompare(b.date))
  if (!counts.length) return []
  const out: { date: string; level: number; counted: boolean }[] = []
  let level: number | null = null
  const start = counts[0]!.date < p.from ? counts[0]!.date : p.from
  for (let d = start; d <= p.to; d = addDaysISO(d, 1)) {
    const counted = counts.filter((c) => c.date === d).at(-1)
    if (counted) level = counted.qty
    if (level != null && d >= p.from) out.push({ date: d, level: Math.round(level * 100) / 100, counted: !!counted })
    if (level != null) {
      level += p.receipts.filter((r) => r.date === d).reduce((t, r) => t + r.qty, 0)
      if (isSupplyWorkingDay(d, p.workDays)) level -= p.dailyUsage
      level = Math.max(0, level)
    }
  }
  return out
}

// ---- Packaging and what to order (migrations 042–043) ----------------------------------

/**
 * What the vendor sells a supply by: 'uom' — its own UofM, what it's counted in — or a
 * unit from the site's UofM list (case, pallet, carton…) holding order_unit_size of the
 * UofM. Min, max, usage and price stay in the UofM; the MoQ is in the selling unit. The
 * case / pallet sizes (case_pack, pallet_cases) are for counting in packs.
 */
export type OrderUnit = string

export interface Packaging {
  uom: string
  case_pack: number | null
  pallet_cases: number | null
  order_unit: OrderUnit
  order_unit_size: number | null
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** How many of the UofM one selling unit holds; null when its size isn't set. */
export const orderUnitSize = (p: Pick<Packaging, 'order_unit' | 'order_unit_size'>): number | null =>
  p.order_unit === 'uom' ? 1 : p.order_unit_size

/** "cases" / "case", "boxes", "each" — a unit name for a count of them. */
export const unitPlural = (unit: string, n = 2): string =>
  n === 1 || /^each$/i.test(unit) ? unit : /(s|x|z|ch|sh)$/i.test(unit) ? `${unit}es` : `${unit}s`

/** The selling unit's name ("cases"), or the UofM as it's written when sold by it. */
export const orderUnitName = (p: Pick<Packaging, 'uom' | 'order_unit'>, n = 2): string =>
  p.order_unit === 'uom' ? p.uom : unitPlural(p.order_unit, n)

const qtyLabel = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** "13 cases (52 roll)"; just "52 roll" when sold by the UofM or not a whole number of cases. */
export function orderQtyText(qty: number, p: Packaging): string {
  const size = orderUnitSize(p)
  const inUom = `${qtyLabel(qty)} ${p.uom}`
  if (p.order_unit === 'uom' || !size) return inUom
  const units = qty / size
  if (Math.abs(units - Math.round(units)) > 1e-6) return inUom
  return `${qtyLabel(Math.round(units))} ${orderUnitName(p, Math.round(units))} (${inUom})`
}

export interface OrderSuggestion {
  /** Selling units to order. */
  units: number
  /** The same in the UofM: what the order line holds. */
  qty: number
  /** What was counted plus what's already on order. */
  position: number
}

/**
 * What the weekly count puts on To order (Michael, Oct 25). A supply counted at or below
 * its min is ordered back up to its max, counting what's already on order as there — if
 * count + on order is above min, nothing. In whole selling units: as many as fit under
 * max, but at least one, and at least the MoQ (in selling units); those two may go over
 * max. null = nothing to order, or the selling unit's size isn't set.
 */
export function suggestOrder(p: Packaging & {
  counted: number
  onOrder: number
  min: number
  max: number
  moq: number | null
}): OrderSuggestion | null {
  const position = round2(p.counted + p.onOrder)
  if (position > p.min) return null
  const size = orderUnitSize(p)
  if (!size) return null
  const fit = Math.floor(Math.max(0, p.max - position) / size + 1e-9)
  const units = Math.max(fit, 1, p.moq ? Math.ceil(p.moq - 1e-9) : 0)
  return { units, qty: round2(units * size), position }
}

/** A count entered as pallets + cases + loose, in the UofM (the count's "count in packs"). */
export function packsTotal(p: Packaging, packs: { pallets?: number; cases?: number; loose?: number }): number {
  const perCase = p.case_pack ?? 0
  const perPallet = perCase * (p.pallet_cases ?? 0)
  return round2((packs.pallets ?? 0) * perPallet + (packs.cases ?? 0) * perCase + (packs.loose ?? 0))
}
