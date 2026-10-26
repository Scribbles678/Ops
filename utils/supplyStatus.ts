/**
 * How a supply's status reads on screen — the calendar's Needs attention panel, the
 * Supplies tab's status list and a supply's page all use these, so a status is worded
 * and colored one way everywhere. The status itself is decided in utils/supplyMath.ts
 * (assessSupply); this only words it.
 */
import { dayLabel, daysBetween } from './supplyMath'
import type { SupplyOutlook, SupplyStatus } from '../composables/useSupplyData'

export const qtyText = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** The badge: short label and Tailwind classes (status colors are never reused for anything else). */
export function statusBadge(s: Pick<SupplyOutlook, 'status' | 'order_by' | 'unknown_reason' | 'on_hand' | 'min_qty'>): { label: string; cls: string; icon: 'warn' | 'clock' | 'check' | 'none' } {
  switch (s.status) {
    case 'critical': return { label: 'Critical', cls: 'bg-red-100 text-red-800', icon: 'warn' }
    case 'order_now': return { label: 'Order now', cls: 'bg-orange-100 text-orange-800', icon: 'clock' }
    case 'on_order': return { label: s.on_hand != null && s.on_hand < s.min_qty ? 'Below min · on order' : 'On order', cls: 'bg-gray-100 text-gray-800', icon: 'none' }
    case 'order_soon': return { label: `Order by ${dayLabel(s.order_by!).split(',')[0]}`, cls: 'bg-orange-100 text-orange-800', icon: 'clock' }
    case 'ok': return { label: 'OK', cls: 'bg-green-100 text-green-800', icon: 'check' }
    default: return { label: s.unknown_reason === 'no_count' ? 'Not counted yet' : 'No daily usage', cls: 'bg-gray-100 text-gray-700', icon: 'none' }
  }
}

/** Which statuses the Needs attention panel lists. */
export const NEEDS_ATTENTION: SupplyStatus[] = ['critical', 'order_now', 'on_order', 'order_soon']

const leadText = (s: SupplyOutlook) =>
  s.lead_time.basis === 'recent' ? `vendor's slowest recent order: ${s.lead_time.days} days`
    : s.lead_time.basis === 'vendor' ? `vendor lead time: ${s.lead_time.days} days`
      : `lead time not set — planning with ${s.lead_time.days} days`

/** The one-line reason under a supply's name, e.g. "34 roll · min 40 · delivery 2 days overdue · runs out Mon, Nov 2". */
export function statusLine(s: SupplyOutlook, today: string): string {
  const parts: string[] = []
  if (s.on_hand != null) parts.push(`${qtyText(s.on_hand)} ${s.uom}`)
  parts.push(`min ${qtyText(s.min_qty)}`)
  const arriving = s.next_arrival
    ? `${qtyText(s.next_arrival.qty)} ${s.next_arrival.confirmed ? 'confirmed for' : 'expected'} ${dayLabel(s.next_arrival.date)}`
    : null
  const overdue = s.overdue_order
    ? `delivery ${daysBetween(s.overdue_order.date, today)} day${daysBetween(s.overdue_order.date, today) === 1 ? '' : 's'} overdue`
    : null
  switch (s.status) {
    case 'critical':
      parts.push(overdue ?? arriving ?? 'nothing on order')
      if (s.runs_out_on) parts.push(`runs out ${dayLabel(s.runs_out_on)}`)
      break
    case 'order_now':
      parts.push(overdue ?? (s.on_order ? arriving ?? 'on order' : 'not on order'))
      if (s.below_min_on) parts.push(`below min ${s.below_min_on <= today ? 'now' : dayLabel(s.below_min_on)}`)
      break
    case 'on_order':
      if (arriving) parts.push(arriving)
      break
    case 'order_soon':
      parts.push(leadText(s), `order by ${dayLabel(s.order_by!)}`)
      break
    case 'ok':
      if (arriving) parts.push(arriving)
      if (s.runs_out_on) parts.push(`runs out ${dayLabel(s.runs_out_on)}`)
      break
    default:
      parts.push(s.unknown_reason === 'no_count' ? 'not counted yet' : 'no daily usage set, so it can\'t be projected')
  }
  return parts.join(' · ')
}

/** The bar under a supply: on hand as a share of max, and where the min sits. */
export function stockBar(s: Pick<SupplyOutlook, 'on_hand' | 'min_qty' | 'max_qty' | 'status'>) {
  const max = Math.max(s.max_qty, s.on_hand ?? 0, 1)
  return {
    width: `${Math.min(100, Math.max(0, ((s.on_hand ?? 0) / max) * 100))}%`,
    minAt: `${Math.min(100, (s.min_qty / max) * 100)}%`,
    cls: s.status === 'critical' ? 'bg-red-600' : s.status === 'order_now' || s.status === 'order_soon' || (s.on_hand ?? 0) < s.min_qty ? 'bg-orange-600' : 'bg-blue-600',
  }
}
