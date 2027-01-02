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
 * The days a site works: its weekdays, less the dates it is closed (holidays, shutdowns —
 * supply_closed_days, migration 045). Usage, lead times and order-by dates all skip a
 * closed day, so a holiday week no longer makes every count look wrong.
 */
export interface SiteDays {
  weekdays: readonly number[]
  closed: readonly string[]
}
export const DEFAULT_SITE_DAYS: SiteDays = { weekdays: DEFAULT_WORK_DAYS, closed: [] }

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

/** A counted amount further than this from the expected one is far off (10%). */
export const FAR_OFF_SHARE = 0.1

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

/** "Monday, Jan 4": the same day written out, for a heading. */
export const dayLabelLong = (iso: string): string =>
  toDay(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })

/** Is this a day the site works? */
export const isSupplyWorkingDay = (iso: string, days: SiteDays = DEFAULT_SITE_DAYS): boolean =>
  days.weekdays.includes(weekday(iso)) && !days.closed.includes(iso)

/** Working days in [from, to): the days whose usage has happened between a count on `from` and one on `to`. */
export function workingDaysBetween(from: string, to: string, days: SiteDays = DEFAULT_SITE_DAYS): number {
  let n = 0
  for (let d = from; d < to; d = addDaysISO(d, 1)) if (isSupplyWorkingDay(d, days)) n++
  return n
}

/** The working day `n` working days after `iso` (n = 0 gives `iso` itself). */
export function addWorkingDays(iso: string, n: number, days: SiteDays = DEFAULT_SITE_DAYS): string {
  let d = iso
  for (let left = n; left > 0;) {
    d = addDaysISO(d, 1)
    if (isSupplyWorkingDay(d, days)) left--
  }
  return d
}

/** The working day `n` working days before `iso` (n = 0 gives `iso` itself). */
export function subtractWorkingDays(iso: string, n: number, days: SiteDays = DEFAULT_SITE_DAYS): string {
  let d = iso
  for (let left = n; left > 0;) {
    d = addDaysISO(d, -1)
    if (isSupplyWorkingDay(d, days)) left--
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
 * Has the week of a count moved on? Once the next count day is here this week's count takes
 * its place, finished or not (Michael, Jan 2027). `due` is countDueDate for `today`. When the
 * count day was changed while a count was under way, `due` is still ahead: that one goes on
 * until then.
 */
export const isCountOver = (c: { due_date: string; finished_on: string | null }, due: string, today: string): boolean =>
  c.due_date < due && (!!c.finished_on || due <= today)

/**
 * The last day a count due on `due` is still on time: that day, or — when the site is
 * closed on it — the next day the site works.
 */
export function countOnTimeUntil(due: string, days: SiteDays = DEFAULT_SITE_DAYS): string {
  let d = due
  while (days.closed.includes(d) || (d !== due && !isSupplyWorkingDay(d, days))) d = addDaysISO(d, 1)
  return d
}

// ---- What's on hand, day by day -------------------------------------------------------------

const round2 = (n: number) => Math.round(n * 100) / 100

/** An amount counted on `date`; `at` is when (epoch seconds), so a delivery the same day can be placed before or after it. */
export interface StockCount { date: string; qty: number; at?: number | null }
/** A delivery that came on `date`; `at` is when it was recorded (epoch seconds). */
export interface StockReceipt { date: string; qty: number; at?: number | null }

/**
 * Was this delivery already on the shelf when the count was made? Yes before the count's
 * day, and on that day when it was recorded before the supply was counted. Until Dec 2026
 * every delivery on the count's day was added on top, so a truck put away and then
 * counted was counted twice. With no times to go by, it counts as coming after.
 */
export const inCount = (r: StockReceipt, c: StockCount): boolean =>
  r.date < c.date || (r.date === c.date && r.at != null && c.at != null && r.at <= c.at)

const total = (rs: StockReceipt[]) => rs.reduce((t, r) => t + r.qty, 0)

/** One day: what arrived comes in, the day's usage goes out if the site works, never below 0. */
const afterDay = (level: number, arrived: number, iso: string, usage: number, days: SiteDays) =>
  Math.max(0, round2(level + arrived - (isSupplyWorkingDay(iso, days) ? usage : 0)))

/**
 * What should be on hand on `onDate`: the last count, then day by day what arrived and
 * the planning usage — the same walk as levelHistory and projectSupply, so the count
 * sheet, "on hand now", the chart and the Reports can't disagree. Deliveries already
 * recorded on `onDate` are included (they're on the shelf); that day's usage isn't.
 * null when there's no earlier count or no planning usage to go on.
 */
export function expectedOnHand(p: {
  count: StockCount | null
  receipts: StockReceipt[]
  dailyUsage: number | null
  onDate: string
  days?: SiteDays
}): number | null {
  if (!p.count || p.dailyUsage == null) return null
  const count = p.count
  const since = p.receipts.filter((r) => r.date <= p.onDate && !inCount(r, count))
  let level = count.qty
  for (let d = count.date; d < p.onDate; d = addDaysISO(d, 1)) {
    level = afterDay(level, total(since.filter((r) => r.date === d)), d, p.dailyUsage, p.days ?? DEFAULT_SITE_DAYS)
  }
  return round2(level + total(since.filter((r) => r.date === p.onDate)))
}

/**
 * Is this count far from what was expected? More than 10% off (of the max, when nothing
 * was expected) and by more than one unit: the estimate has fractions, people count whole
 * ones, and 2 printheads against 1.75 is exactly right. Shown to supervisors in past
 * counts; nothing is asked of whoever counts (Michael, Dec 2026).
 */
export const isFarOff = (expected: number | null, counted: number | null, max: number | null = null): boolean => {
  if (expected == null || counted == null || Math.abs(counted - expected) <= 1) return false
  if (expected <= 0) return max != null && counted > FAR_OFF_SHARE * max
  return Math.abs(counted - expected) / expected > FAR_OFF_SHARE
}

// ---- Vendor lead times ---------------------------------------------------------------------

/**
 * The lead time to plan an order with, in business days: the vendor's own number when
 * someone typed one, until they change it (Michael, Jan 1, 2027; until then three received
 * orders overruled it). With none, the SLOWEST of the vendor's last three received orders
 * (placed → received) — running out is the expensive mistake, so not the average; with
 * neither, ASSUMED_LEAD_TIME_DAYS. `recent` is newest first.
 */
export function planningLeadTime(
  recent: { ordered_on: string; received_on: string }[], vendorDays: number | null, days: SiteDays = DEFAULT_SITE_DAYS
): { days: number; basis: 'recent' | 'vendor' | 'assumed'; recent: number[] } {
  return leadTimeFrom(recent.slice(0, 3).map((o) => workingDaysBetween(o.ordered_on, o.received_on, days)), vendorDays)
}

/** The same rule from the last three waits themselves, for a page where the number is being typed. */
export function leadTimeFrom(recent: number[], vendorDays: number | null): { days: number; basis: 'recent' | 'vendor' | 'assumed'; recent: number[] } {
  if (vendorDays != null) return { days: vendorDays, basis: 'vendor', recent }
  if (recent.length) return { days: Math.max(...recent), basis: 'recent', recent }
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
  /** How many days ahead to look. */
  horizon?: number
  days?: SiteDays
}): Projection {
  const out: ProjectionDay[] = []
  let level = p.onHand
  let bare = p.onHand
  const r: Projection = { days: out, belowMinOn: null, runsOutOn: null, belowMinNoDelivery: null, runsOutNoDelivery: null }
  for (let i = 0; i < (p.horizon ?? PROJECTION_DAYS); i++) {
    const date = addDaysISO(p.today, i)
    const arriving = p.arrivals.filter((a) => a.date === date).reduce((t, a) => t + a.qty, 0)
    level = afterDay(level, arriving, date, p.dailyUsage, p.days ?? DEFAULT_SITE_DAYS)
    bare = afterDay(bare, 0, date, p.dailyUsage, p.days ?? DEFAULT_SITE_DAYS)
    out.push({ date, level, levelNoDelivery: bare, arriving })
    if (!r.belowMinOn && level < p.min) r.belowMinOn = date
    if (!r.runsOutOn && level <= 0) r.runsOutOn = date
    if (!r.belowMinNoDelivery && bare < p.min) r.belowMinNoDelivery = date
    if (!r.runsOutNoDelivery && bare <= 0) r.runsOutNoDelivery = date
  }
  return r
}

/**
 * The day on hand + on order (`position`) comes down to min: today when it already has, null
 * when it doesn't `within` that many calendar days, today the first.
 */
export function reachesMinOn(p: { today: string; position: number; min: number; dailyUsage: number; within: number; days?: SiteDays }): string | null {
  let left = p.position
  for (let i = 0; i < p.within; i++) {
    const date = addDaysISO(p.today, i)
    if (left <= p.min) return date
    if (isSupplyWorkingDay(date, p.days)) left = round2(left - p.dailyUsage)
  }
  return null
}

/**
 * How urgent a supply is. Min is the point where you order (Michael, Dec 2026), the same
 * rule as To order (suggestOrder) — so the status list and the Orders tab agree. Until
 * then this treated min as a floor never to cross and said "Order now" a whole lead time
 * before the count would suggest anything.
 *
 *   critical   — out now, or it runs out (even with what's on order) before an order
 *                placed today could land
 *   order_now  — on hand + on order is at or below min
 *   on_order   — at or below min, or tight without the delivery, but what's on order covers it
 *   order_soon — orderBy is within the next 7 days
 *   ok
 *
 * `orderBy`: the day on hand + on order comes down to min (today when it already has) — or
 * earlier, the last day an order would still land before it runs out, when the min is too
 * low to give that warning itself.
 * `onOrder` is everything still to arrive, overdue orders included, as in suggestOrder.
 */
export function assessSupply(p: {
  today: string
  projection: Projection
  onHand: number
  onOrder: number
  min: number
  dailyUsage: number
  leadDays: number
  days?: SiteDays
}): { status: 'critical' | 'order_now' | 'on_order' | 'order_soon' | 'ok'; orderBy: string | null } {
  const lands = addWorkingDays(p.today, p.leadDays, p.days)
  const outBeforeThen = (day: string | null) => day != null && day < lands
  const position = round2(p.onHand + p.onOrder)
  let orderBy = reachesMinOn({ today: p.today, position, min: p.min, dailyUsage: p.dailyUsage, within: p.projection.days.length, days: p.days })
  if (p.projection.runsOutOn) {
    const latest = subtractWorkingDays(p.projection.runsOutOn, p.leadDays, p.days)
    if (!orderBy || latest < orderBy) orderBy = latest < p.today ? p.today : latest
  }
  if (p.onHand <= 0 || outBeforeThen(p.projection.runsOutOn)) return { status: 'critical', orderBy }
  if (position <= p.min) return { status: 'order_now', orderBy }
  if (p.onOrder > 0 && (p.onHand <= p.min || outBeforeThen(p.projection.runsOutNoDelivery))) return { status: 'on_order', orderBy }
  if (orderBy && orderBy <= addDaysISO(p.today, 7)) return { status: 'order_soon', orderBy }
  return { status: 'ok', orderBy }
}

/** What the suggested min and max are made of (Michael, Jan 2, 2027). A week is the days the site works. */
/** Working days to place an order once the count shows it's needed. */
export const PLACING_DAYS = 1
/** The cushion on top of the wait, for late deliveries and busy weeks. */
export const CUSHION_WEEKS = 1
/** What one order brings at least, on top of the min. */
export const REFILL_WEEKS = 2
/** Used less than once a day, one bad day can take the last one: this many more on the shelf. */
export const SLOW_SPARES = 2
/** A min is too low when it's this much under the suggested one (10%): a small change in usage asks nothing. */
export const MIN_SLACK = 0.1

export interface SuggestedMinMax {
  min: number
  max: number
  /** The working days the min has to last: until the next count, to place the order, from ordering to delivery, the cushion. */
  days: { count: number; place: number; delivery: number; cushion: number; total: number }
  spares: number
  /** What the max adds to the min, and whether the vendor's minimum order set it. */
  refill: number
  byMinimumOrder: boolean
}

/**
 * The min and max to suggest. Min: enough to last from just before a count, through placing the
 * order and the vendor's whole wait (approvals included), with a cushion. Max: two weeks of use
 * more, or the vendor's minimum order when that's bigger, so one order always fits.
 * `minimumOrder` is in what it's counted in (minimumOrderQty). null with no usage to go on.
 */
export function suggestedMinMax(p: { dailyUsage: number | null; leadDays: number; minimumOrder: number; daysPerWeek: number }): SuggestedMinMax | null {
  if (!p.dailyUsage) return null
  const days = { count: p.daysPerWeek, place: PLACING_DAYS, delivery: p.leadDays, cushion: CUSHION_WEEKS * p.daysPerWeek, total: 0 }
  days.total = days.count + days.place + days.delivery + days.cushion
  const spares = p.dailyUsage < 1 ? SLOW_SPARES : 0
  const min = Math.ceil(round2(p.dailyUsage * days.total)) + spares
  const weeks = round2(p.dailyUsage * REFILL_WEEKS * p.daysPerWeek)
  const refill = Math.ceil(Math.max(weeks, p.minimumOrder))
  return { min, max: min + refill, days, spares, refill, byMinimumOrder: p.minimumOrder > weeks }
}

/** Is a min too low for what is suggested? */
export const isMinTooLow = (min: number, suggested: SuggestedMinMax | null): boolean =>
  !!suggested && min < suggested.min * (1 - MIN_SLACK)

/** What to try when a supply's min is too low: null when it isn't, or the site keeps its own min and max. */
export const minTooLowAdvice = (
  s: Pick<Packaging, 'order_unit' | 'order_unit_size'> & { min_qty: number; daily_usage: number | null; moq: number | null; own_min_max: boolean },
  leadDays: number, daysPerWeek: number
): SuggestedMinMax | null => {
  const suggested = s.own_min_max ? null : suggestedMinMax({ dailyUsage: s.daily_usage, leadDays, minimumOrder: minimumOrderQty(s), daysPerWeek })
  return isMinTooLow(s.min_qty, suggested) ? suggested : null
}

/** A min so low that an order placed on reaching it lands after the supply has run out. */
export const runsOutBeforeMin = (p: { min: number; dailyUsage: number | null; leadDays: number }): boolean =>
  p.min < round2((p.dailyUsage ?? 0) * p.leadDays)

/**
 * How many working days what's on hand lasts, nothing else arriving: 0 when out, null when
 * none is used (or nobody said how much). The same day the projection runs out without a delivery (runsOutNoDelivery).
 */
export const lastsDays = (onHand: number, dailyUsage: number | null): number | null =>
  onHand <= 0 ? 0 : !dailyUsage ? null : Math.ceil(Math.round((onHand / dailyUsage) * 1e6) / 1e6)

// ---- The battery on Stock: four bars of so many weeks each (sites.supply_weeks_per_bar, migration 046) ----
export const BATTERY_BARS = 4
/** This many bars or fewer is red, or orange: the color is the level, nothing else. */
export const LOW_BARS = { red: 1, orange: 2 } as const
/** What a Supervisor can pick for one bar. */
export const BAR_WEEKS: readonly number[] = [0.5, 1, 2, 3, 4]
export const DEFAULT_BAR_WEEKS = 1
export const weeksText = (n: number): string => (n === 0.5 ? 'half a week' : `${n} week${n === 1 ? '' : 's'}`)
/** The bars lit. A bar stays lit until its last day is used, so only what's out is empty. A week is the days the site works. */
export const batteryBars = (lasts: number, weeksPerBar: number, daysPerWeek: number): number =>
  Math.min(BATTERY_BARS, Math.ceil(lasts / (weeksPerBar * daysPerWeek)))

/** Severity for sorting "most urgent first": lower is more urgent. */
export const STATUS_RANK: Record<string, number> = { critical: 0, order_now: 1, on_order: 2, order_soon: 3, ok: 4, unknown: 5 }

// ---- What the counts show ------------------------------------------------------------------

/** What was used between two counts: the earlier one + what arrived in between − the later one, and the working days that took. */
export function usedBetween(a: StockCount, b: StockCount, receipts: StockReceipt[], days: SiteDays = DEFAULT_SITE_DAYS): { used: number; days: number } {
  const received = total(receipts.filter((r) => !inCount(r, a) && inCount(r, b)))
  return { used: round2(a.qty + received - b.qty), days: workingDaysBetween(a.date, b.date, days) }
}

/**
 * Usage the counts show over (up to) the last three count-to-count periods, totalled
 * across them. null with fewer than two counts. `counts` oldest first.
 */
export function usageSeen(
  counts: StockCount[], receipts: StockReceipt[], days: SiteDays = DEFAULT_SITE_DAYS
): { perDay: number; used: number; days: number; periods: { from: string; to: string; used: number; days: number }[] } | null {
  const recent = counts.slice(-4)
  if (recent.length < 2) return null
  const periods = recent.slice(1).map((b, i) => ({ from: recent[i]!.date, to: b.date, ...usedBetween(recent[i]!, b, receipts, days) }))
  const used = periods.reduce((t, x) => t + x.used, 0)
  const worked = periods.reduce((t, x) => t + x.days, 0)
  if (!worked) return null
  return { perDay: round2(used / worked), used: round2(used), days: worked, periods }
}

/** Do the counts disagree with the planning usage by more than USAGE_DRIFT_SHARE? */
export const usageDrifts = (planning: number | null, seen: number | null): boolean =>
  planning != null && seen != null && planning > 0 && Math.abs(seen - planning) / planning > USAGE_DRIFT_SHARE

/**
 * The estimated level of a supply at the START of each day from `from` to `to`
 * (inclusive): a count sets it on its day, then each day adds what arrived and takes off
 * the planning usage — the same walk as expectedOnHand. On `to` the deliveries already
 * recorded that day are in, so today's value is "on hand now". The chart's solid line and
 * the Reports' days below min come from this. Days before the first count are left out.
 * `dailyUsage` may be a function of the day, for the usage in force back then (valueOn).
 */
export function levelHistory(p: {
  from: string
  to: string
  counts: StockCount[]
  receipts: StockReceipt[]
  dailyUsage: number | ((iso: string) => number)
  days?: SiteDays
}): { date: string; level: number; counted: boolean }[] {
  const counts = [...p.counts].sort((a, b) => a.date.localeCompare(b.date) || (a.at ?? 0) - (b.at ?? 0))
  if (!counts.length) return []
  const countOn = new Map(counts.map((c) => [c.date, c])) // the day's last one
  const cameOn = new Map<string, StockReceipt[]>()
  for (const r of p.receipts) cameOn.set(r.date, [...(cameOn.get(r.date) ?? []), r])
  const usageOn = typeof p.dailyUsage === 'function' ? p.dailyUsage : () => p.dailyUsage as number
  const out: { date: string; level: number; counted: boolean }[] = []
  let level: number | null = null
  const start = counts[0]!.date < p.from ? counts[0]!.date : p.from
  for (let d = start; d <= p.to; d = addDaysISO(d, 1)) {
    const counted = countOn.get(d)
    if (counted) level = counted.qty
    if (level == null) continue
    const arrived = total((cameOn.get(d) ?? []).filter((r) => !counted || !inCount(r, counted)))
    if (d >= p.from) out.push({ date: d, level: round2(d === p.to ? level + arrived : level), counted: !!counted })
    level = afterDay(level, arrived, d, usageOn(d), p.days ?? DEFAULT_SITE_DAYS)
  }
  return out
}

/**
 * A setting as it was on a day, from its recorded changes: the value after the last change
 * up to that day, or before any change the first one's old value. `changes` in any order.
 */
export function valueOn<T>(changes: { date: string; from: T; to: T }[], now: T): (iso: string) => T {
  const sorted = [...changes].sort((a, b) => a.date.localeCompare(b.date))
  return (iso) => {
    if (!sorted.length) return now
    const last = sorted.filter((c) => c.date <= iso).at(-1)
    return last ? last.to : sorted[0]!.from
  }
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

/** How many of the UofM one selling unit holds; null when its size isn't set. */
export const orderUnitSize = (p: Pick<Packaging, 'order_unit' | 'order_unit_size'>): number | null =>
  p.order_unit === 'uom' ? 1 : p.order_unit_size

/** The least the vendor sells, in the UofM: the MoQ, or one selling unit. 0 when the unit's size isn't set. */
export const minimumOrderQty = (p: Pick<Packaging, 'order_unit' | 'order_unit_size'> & { moq: number | null }): number =>
  round2((orderUnitSize(p) ?? 0) * minimumUnits(p.moq))
const minimumUnits = (moq: number | null) => Math.max(1, moq ? Math.ceil(moq - 1e-9) : 0)

/** "cases" / "case", "boxes", "each" — a unit name for a count of them. */
export const unitPlural = (unit: string, n = 2): string =>
  n === 1 || /^each$/i.test(unit) ? unit : /(s|x|z|ch|sh)$/i.test(unit) ? `${unit}es` : `${unit}s`

/** The selling unit's name ("cases"), or the UofM as it's written when sold by it. Nothing for "each": "20" says it. */
export const orderUnitName = (p: Pick<Packaging, 'uom' | 'order_unit'>, n = 2): string =>
  p.order_unit !== 'uom' ? unitPlural(p.order_unit, n) : isEach(p.uom) ? '' : p.uom

const qtyLabel = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const isEach = (uom: string) => /^each$/i.test(uom)

/** "52 roll"; just "52" when it's counted in each. */
export const uomQtyText = (n: number | string, uom: string): string =>
  `${typeof n === 'number' ? qtyLabel(n) : n}${isEach(uom) ? '' : ` ${uom}`}`

/** "13 cases (52 roll)"; just "52 roll" when sold by the UofM or not a whole number of cases. */
export function orderQtyText(qty: number, p: Packaging): string {
  const size = orderUnitSize(p)
  const inUom = uomQtyText(qty, p.uom)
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
  const units = Math.max(fit, minimumUnits(p.moq))
  return { units, qty: round2(units * size), position }
}

/**
 * Ordering a supply a few days before it reaches its min, because its vendor is being ordered from
 * anyway: up to max like any other, but never over it. null when the vendor's least doesn't fit
 * under max: that one waits for its min.
 */
export function suggestEarly(p: Omit<Parameters<typeof suggestOrder>[0], 'min'>): OrderSuggestion | null {
  const s = suggestOrder({ ...p, min: Infinity })
  return s && round2(s.position + s.qty) <= p.max ? s : null
}

/** A count entered as pallets + cases + loose, in the UofM (the count's "count in packs"). */
export function packsTotal(p: Packaging, packs: { pallets?: number; cases?: number; loose?: number }): number {
  const perCase = p.case_pack ?? 0
  const perPallet = perCase * (p.pallet_cases ?? 0)
  return round2((packs.pallets ?? 0) * perPallet + (packs.cases ?? 0) * perCase + (packs.loose ?? 0))
}
