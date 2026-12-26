/**
 * How a supply's status reads on screen, one way everywhere: the Overview, the Supplies
 * tab and a supply's page all use these. The status itself is decided in
 * utils/supplyMath.ts (assessSupply); this only words it.
 */
import { dayLabel, daysBetween } from './supplyMath'
import type { Supply, SupplyOutlook, SupplyStatus } from '../composables/useSupplyData'

export const qtyText = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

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

/** The line under a supply's name: "0 of 120 pair · min 52 · 82 on order, 10 days late". */
export function statusLine(s: SupplyOutlook, today: string): string {
  const parts = [s.on_hand == null ? `max ${qtyText(s.max_qty)} ${s.uom}` : `${qtyText(s.on_hand)} of ${qtyText(s.max_qty)} ${s.uom}`, `min ${qtyText(s.min_qty)}`]
  if (s.on_order || NEEDS_ATTENTION.includes(s.status)) parts.push(onOrderText(s, today))
  // A critical one already says when it's out.
  if (s.runs_out_on && s.status !== 'critical') parts.push(`runs out ${dayLabel(s.runs_out_on)}`)
  return parts.join(' · ')
}

/** The bar under a supply: on hand as a share of max, and where the min sits. */
export function stockBar(s: Pick<SupplyOutlook, 'on_hand' | 'min_qty' | 'max_qty' | 'status'>) {
  const max = Math.max(s.max_qty, s.on_hand ?? 0, 1)
  return {
    width: `${Math.min(100, Math.max(0, ((s.on_hand ?? 0) / max) * 100))}%`,
    minAt: `${Math.min(100, (s.min_qty / max) * 100)}%`,
    cls: s.status === 'critical' ? 'bg-red-700' : (s.on_hand ?? 0) <= s.min_qty || s.status === 'order_soon' ? 'bg-orange-600' : 'bg-blue-600',
  }
}
