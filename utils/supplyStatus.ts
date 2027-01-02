/**
 * How a supply's status reads on screen, one way everywhere: the Overview, the Supplies
 * tab and a supply's page all use these. The status itself is decided in
 * utils/supplyMath.ts (assessSupply); this only words it.
 */
import { BATTERY_BARS, LOW_BARS, batteryBars, dayLabel, daysBetween, minimumOrderQty, orderQtyText, runsOutBeforeMin, type Packaging } from './supplyMath'
import { countText } from './supplyFormat'
import type { OrderWeek, Supply, SupplyOutlook, SupplyStatus } from '../composables/useSupplyData'

export const qtyText = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

/**
 * On hand, for reading: whole units, rounded down, because between counts it's an estimate and
 * nobody has a quarter of a hard hat. As it is when that's what was counted, or when rounding
 * would say something else than the status does: 0 when it isn't out, the min when it's still above.
 */
export const onHandText = (s: { on_hand: number | null; min_qty: number; last_count?: { qty: number } | null }): string => {
  if (s.on_hand == null) return '—'
  const whole = Math.floor(s.on_hand)
  const misleads = whole !== s.on_hand && (whole <= 0 || (whole <= s.min_qty && s.on_hand > s.min_qty))
  return qtyText(misleads || s.on_hand === s.last_count?.qty ? s.on_hand : whole)
}

/** What the vendor sells it by: "roll", "case of 4 roll", "case of 25" when it's counted in each. */
export const soldByText = (s: Pick<Supply, 'uom' | 'order_unit' | 'order_unit_size'>): string =>
  s.order_unit === 'uom' ? s.uom : `${s.order_unit}${s.order_unit_size ? ` of ${qtyText(s.order_unit_size)}${/^each$/i.test(s.uom) ? '' : ` ${s.uom}`}` : ''}`

/** "1 day late", "10 days late". */
export const lateText = (due: string, today: string): string => {
  const n = daysBetween(due, today)
  return `${n} day${n === 1 ? '' : 's'} late`
}

/** UiBadge's tones. */
export type StatusTone = 'good' | 'act' | 'bad' | 'info' | 'none'

/** The status in a word or two, and its tone for UiBadge. */
export function statusBadge(
  s: Pick<SupplyOutlook, 'status' | 'order_by' | 'unknown_reason' | 'on_hand' | 'runs_out_on' | 'min_qty' | 'daily_usage' | 'lead_time'>
): { label: string; tone: StatusTone } {
  switch (s.status) {
    case 'critical': return { label: (s.on_hand ?? 0) <= 0 || !s.runs_out_on ? 'Out now' : `Out ${dayLabel(s.runs_out_on)}`, tone: 'bad' }
    case 'order_now': return { label: 'Order now', tone: 'act' }
    case 'on_order': return { label: 'On the way', tone: 'info' }
    case 'order_soon': {
      const day = dayLabel(s.order_by!).split(',')[0]
      // With a min too low for the vendor, the day to order comes before it reaches min.
      return { label: runsOutBeforeMin({ min: s.min_qty, dailyUsage: s.daily_usage, leadDays: s.lead_time.days }) ? `Order by ${day}` : `Reaches min ${day}`, tone: 'act' }
    }
    case 'ok': return { label: 'OK', tone: 'good' }
    default: return { label: s.unknown_reason === 'no_count' ? 'Not counted yet' : 'No daily usage', tone: 'none' }
  }
}

/** The statuses someone has to do something about, or watch. */
export const NEEDS_ATTENTION: SupplyStatus[] = ['critical', 'order_now', 'on_order', 'order_soon']

/** "82 on order, 10 days late", "340 due Tue, Dec 29" ("expected" until the vendor confirms the day), "nothing on order". Under an "On order" heading those words are left out. */
export function onOrderText(s: Pick<SupplyOutlook, 'on_order' | 'overdue_order' | 'next_arrival'>, today: string, underHeading = false): string {
  const on = underHeading ? '' : ' on order'
  if (!s.on_order) return `nothing${on}`
  const late = s.overdue_order
  const next = s.next_arrival
  const rest = s.on_order - (late?.qty ?? 0) - (next?.qty ?? 0)
  return [
    late && `${qtyText(late.qty)}${on}, ${lateText(late.date, today)}`,
    next && `${qtyText(next.qty)} ${next.confirmed ? 'due' : 'expected'} ${dayLabel(next.date)}`,
    rest > 0.001 && `${qtyText(rest)} ${late || next ? 'more' : 'on order'}`,
  ].filter(Boolean).join(', ')
}

/**
 * The battery on Stock: what's on site now and nothing else (Michael, Dec 28 2026), so an order
 * never makes it greener. The color follows the bars: 3 or 4 green, 2 orange, 1 or none red. The
 * label, also shown on hover, adds what's on order and when. null when it can't be told (never
 * counted, no daily usage).
 */
export function batteryOf(
  s: Pick<SupplyOutlook, 'lasts_days' | 'status' | 'on_order' | 'overdue_order' | 'next_arrival'>, today: string, weeksPerBar: number, daysPerWeek: number
): { bars: number; tone: 'good' | 'act' | 'bad'; label: string } | null {
  if (s.status === 'unknown') return null
  // A usage of 0: it doesn't run down.
  const bars = s.lasts_days == null ? BATTERY_BARS : batteryBars(s.lasts_days, weeksPerBar, daysPerWeek)
  const lasts = s.lasts_days == null ? 'None is used on a normal day.' : s.lasts_days ? `Lasts ${s.lasts_days} working day${s.lasts_days === 1 ? '' : 's'}.` : 'Out now.'
  const order = s.on_order ? ` An order is in: ${onOrderText(s, today, true)}.` : ' No order is in.'
  const todo: Partial<Record<SupplyStatus, string>> = {
    critical: s.lasts_days ? ' Runs out before a new order could arrive.' : '',
    order_now: s.on_order ? ' Order more.' : ' Order now.',
    order_soon: ' Order within a week.',
  }
  return {
    bars,
    tone: bars <= LOW_BARS.red ? 'bad' : bars <= LOW_BARS.orange ? 'act' : 'good',
    label: `${bars} of ${BATTERY_BARS} bars. ${lasts}${order}${todo[s.status] ?? ''}`,
  }
}

/** The Coming column on Stock, a line each: what's late, what's due, "Runs out first" when there's nothing left before that day, and "Order now" when it's needed and nothing is on the way. */
export function comingLines(
  s: Pick<SupplyOutlook, 'on_order' | 'overdue_order' | 'next_arrival' | 'status' | 'lasts_days' | 'runs_out_no_delivery'>, today: string
): { text: string; late?: string; act?: boolean; bad?: boolean; none?: boolean }[] {
  if (!s.on_order) return [s.status === 'critical' || s.status === 'order_now' ? { text: 'Order now', act: true } : { text: 'Nothing', none: true }]
  const late = s.overdue_order
  const next = s.next_arrival
  const rest = s.on_order - (late?.qty ?? 0) - (next?.qty ?? 0)
  const lines: { text: string; late?: string; act?: boolean; bad?: boolean }[] = []
  if (late) lines.push({ text: `${qtyText(late.qty)},`, late: lateText(late.date, today) })
  if (next) lines.push({ text: `${qtyText(next.qty)} ${next.confirmed ? 'due' : 'expected'} ${dayLabel(next.date)}` })
  if (rest > 0.001) lines.push({ text: `${qtyText(rest)} ${late || next ? 'more' : 'on order'}` })
  if (next && s.lasts_days && s.runs_out_no_delivery && s.runs_out_no_delivery < next.date) lines.push({ text: 'Runs out first', bad: true })
  // What's coming still leaves it at or below the min.
  if (s.status === 'order_now') lines.push({ text: 'Order more', act: true })
  return lines
}

/**
 * Under the delivery date while an order is placed: what runs out first, so the date can be set in
 * time. `late` once it's out now or the date picked is after that day; a delivery that lands on the
 * day itself is in time. null when nobody can tell.
 */
export const firstOutText = (
  lines: { supply_name: string; runs_out_on: string | null }[], date: string, today: string
): { text: string; late: boolean } | null => {
  const [first] = lines.filter((l) => l.runs_out_on).sort((a, b) => a.runs_out_on!.localeCompare(b.runs_out_on!))
  if (!first) return null
  const on = first.runs_out_on!
  if (on <= today) return { text: `Out now: ${first.supply_name}`, late: true }
  return date > on
    ? { text: `Too late: ${first.supply_name} runs out about ${dayLabel(on)}`, late: true }
    : { text: `Runs out first: ${first.supply_name}, about ${dayLabel(on)}`, late: false }
}

/** "Count finished Mon, Dec 28 by Dana. 5 of 7 orders placed.": the one line managers go by, on the Overview and on To order. */
export const weekText = (w: OrderWeek): string => {
  const c = w.count
  if (!c) return 'No weekly count yet.'
  const orders = !w.vendors ? `Nothing to order${c.current && !c.finished_on ? ' so far' : ''}.`
    : w.ordered < w.vendors ? `${w.ordered} of ${countText(w.vendors, 'order')} placed.`
    : w.vendors === 1 ? '1 order placed.' : `All ${w.vendors} orders placed.`
  if (!c.current) return `This week's count hasn't started. From the last one: ${orders[0]!.toLowerCase()}${orders.slice(1)}`
  return `${c.finished_on ? `Count finished ${dayLabel(c.finished_on)}${c.finished_by_name ? ` by ${c.finished_by_name}` : ''}.` : `Count not finished, ${c.left} left.`} ${orders}`
}

/**
 * What to look at twice in an amount being ordered. Said, never stopped. `have`: on hand and on
 * order; `about` when that's an estimate. Going over max because the vendor sells no less is not
 * worth a word.
 */
export const orderWarnings = (
  qty: number | null, have: number | null, p: Packaging & { moq: number | null; max_qty: number }, about = false
): string[] => {
  if (!qty) return []
  const least = minimumOrderQty(p)
  const after = have == null ? 0 : Math.round(have + qty)
  return [
    p.moq && qty < least && `Their minimum order is ${orderQtyText(least, p)}`,
    after > p.max_qty && qty > least && `Brings it to ${about ? 'about ' : ''}${qtyText(after)}, over the max of ${qtyText(p.max_qty)}`,
  ].filter((x): x is string => !!x)
}

/** The first date an order was given, when it has been moved since; null when it hasn't. */
export const movedFrom = (o: { confirmed_arrival: string | null; date_changes: { new_date: string | null }[] }): string | null => {
  const first = o.date_changes.find((c) => c.new_date)?.new_date ?? null
  return o.confirmed_arrival && first !== o.confirmed_arrival ? first : null
}

/**
 * What a vendor has really been doing: "The last 3 deliveries took 8, 11 and 9 working days", or
 * `short` under the lead time itself: "last 3 took 8, 11 and 9". `recent` is newest first, read oldest first.
 */
export const lastDeliveriesText = (recent: number[], short = false): string => {
  const [last, ...before] = recent
  const took = `took ${before.length ? `${before.reverse().join(', ')} and ` : ''}${last}`
  if (short) return `last ${before.length ? `${recent.length} ` : 'one '}${took}`
  return `The last ${before.length ? `${recent.length} deliveries` : 'delivery'} ${took} working day${!before.length && last === 1 ? '' : 's'}`
}
