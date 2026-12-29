/**
 * How a supply's status reads on screen, one way everywhere: the Overview, the Supplies
 * tab and a supply's page all use these. The status itself is decided in
 * utils/supplyMath.ts (assessSupply); this only words it.
 */
import { BATTERY_BARS, batteryBars, dayLabel, daysBetween } from './supplyMath'
import type { Supply, SupplyOutlook, SupplyStatus } from '../composables/useSupplyData'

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
  s: Pick<SupplyOutlook, 'status' | 'order_by' | 'unknown_reason' | 'on_hand' | 'runs_out_on' | 'min_suggested'>
): { label: string; tone: StatusTone } {
  switch (s.status) {
    case 'critical': return { label: (s.on_hand ?? 0) <= 0 || !s.runs_out_on ? 'Out now' : `Out ${dayLabel(s.runs_out_on)}`, tone: 'bad' }
    case 'order_now': return { label: 'Order now', tone: 'act' }
    case 'on_order': return { label: 'On the way', tone: 'info' }
    case 'order_soon': {
      const day = dayLabel(s.order_by!).split(',')[0]
      // With a min too low for the vendor, the day to order comes before it reaches min.
      return { label: s.min_suggested == null ? `Reaches min ${day}` : `Order by ${day}`, tone: 'act' }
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

/** The battery on Stock: how many bars, what color, and both in words. null when it can't be told (never counted, no daily usage). */
export function batteryOf(
  s: Pick<SupplyOutlook, 'lasts_days' | 'status'>, weeksPerBar: number, daysPerWeek: number
): { bars: number; tone: 'good' | 'act' | 'bad'; label: string } | null {
  if (s.status === 'unknown') return null
  // A usage of 0: it doesn't run down.
  const bars = s.lasts_days == null ? BATTERY_BARS : batteryBars(s.lasts_days, weeksPerBar, daysPerWeek)
  const lasts = s.lasts_days == null ? 'None is used on a normal day.' : s.lasts_days ? `Lasts ${s.lasts_days} working day${s.lasts_days === 1 ? '' : 's'}.` : 'Out now.'
  const todo: Partial<Record<SupplyStatus, string>> = {
    critical: s.lasts_days ? ' Runs out before more can arrive.' : '',
    order_now: ' Order now.',
    on_order: ' More is on the way.',
    order_soon: ' Order within a week.',
  }
  return {
    bars,
    tone: s.status === 'critical' ? 'bad' : s.status === 'order_now' ? 'act' : 'good',
    label: `${bars} of ${BATTERY_BARS} bars. ${lasts}${todo[s.status] ?? ''}`,
  }
}

/** The Coming column on Stock, a line each: what's late, what's due, and "Order now" when it's needed and nothing is on the way. */
export function comingLines(
  s: Pick<SupplyOutlook, 'on_order' | 'overdue_order' | 'next_arrival' | 'status'>, today: string
): { text: string; late?: string; act?: boolean; none?: boolean }[] {
  if (!s.on_order) return [s.status === 'critical' || s.status === 'order_now' ? { text: 'Order now', act: true } : { text: 'Nothing', none: true }]
  const late = s.overdue_order
  const next = s.next_arrival
  const rest = s.on_order - (late?.qty ?? 0) - (next?.qty ?? 0)
  const lines: { text: string; late?: string; act?: boolean }[] = []
  if (late) lines.push({ text: `${qtyText(late.qty)},`, late: lateText(late.date, today) })
  if (next) lines.push({ text: `${qtyText(next.qty)} ${next.confirmed ? 'due' : 'expected'} ${dayLabel(next.date)}` })
  if (rest > 0.001) lines.push({ text: `${qtyText(rest)} ${late || next ? 'more' : 'on order'}` })
  // What's coming still leaves it at or below the min.
  if (s.status === 'order_now') lines.push({ text: 'Order more', act: true })
  return lines
}
