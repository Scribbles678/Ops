/**
 * The Supplies calendars' entries, in one place (docs/SUPPLIES.md): the coordinator's
 * and supervisors' Calendar tab (components/supplies/CalendarTab.vue) and the Team
 * Leads' "What's coming in" (pages/purchase-requests.vue) draw the same deliveries the
 * same way, through components/supplies/MonthGrid.vue. Each entry carries what its
 * details window shows.
 */
import { dayLabel } from './supplyMath'
import { qtyText } from './supplyStatus'
import type { OpenOrderOutlook } from '../composables/useSupplyData'

export type Tone = 'count' | 'late' | 'due_count' | 'order' | 'received' | 'due' | 'overdue' | 'request'

export const TONE: Record<Tone, string> = {
  count: 'bg-blue-600 text-white',
  late: 'border border-orange-600 bg-orange-100 text-orange-900',
  due_count: 'border border-blue-600 bg-white text-blue-900',
  order: 'bg-violet-100 text-violet-900',
  received: 'bg-green-100 text-green-900',
  due: 'border border-gray-500 bg-white text-gray-800',
  overdue: 'border border-red-600 bg-red-100 text-red-900',
  request: 'border border-gray-400 bg-gray-100 text-gray-900',
}

export const ICON = {
  check: 'M5 13l4 4L19 7',
  clock: 'M12 7v5l3 3M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  warn: 'M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z',
  doc: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  truck: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z',
  tag: 'M7 7h.01M7 3h5a2 2 0 011.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z',
  clipboard: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
}
export type IconKey = keyof typeof ICON

export type LegendKey = 'count_done' | 'count_late' | 'order' | 'received' | 'due' | 'overdue' | 'request_need' | 'request_due'
export const LEGEND: Record<LegendKey, { label: string; cls: string }> = {
  count_done: { label: 'Weekly count done', cls: 'border-blue-600 bg-blue-600' },
  count_late: { label: 'Count late or missed', cls: 'border-orange-600 bg-orange-100' },
  order: { label: 'Order placed', cls: 'border-violet-600 bg-violet-100' },
  received: { label: 'Delivery received', cls: 'border-green-600 bg-green-100' },
  due: { label: 'Delivery due (ETA)', cls: 'border-gray-500 bg-white' },
  overdue: { label: 'Delivery overdue', cls: 'border-red-600 bg-red-100' },
  request_need: { label: 'Purchase request needed by', cls: 'border-gray-400 bg-gray-100' },
  request_due: { label: 'Purchase request due', cls: 'border-gray-400 bg-gray-100' },
}

export interface CalEvent {
  key: string
  date: string
  tone: Tone
  dashed?: boolean
  icon: IconKey
  title: string
  detail: string
  // The details window
  dialogTitle: string
  status?: string
  statusCls?: string
  facts: [string, string][]
  lines: string[]
  note?: [string, string]
  href?: string | null
  /** [label, route] for a link in the details window. */
  link?: [string, string]
}

/** "2026-10-27" → "Tue 27" (the calendar's short day). */
export const shortDayLabel = (iso: string) => dayLabel(iso).replace(/^(\w+), \w+ (\d+)$/, '$1 $2')
/** The local day of an instant, worded like dayLabel ("Fri, Oct 23"). */
export const localDay = (instant: string) => new Date(instant).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
/** "October 2026" for 'YYYY-MM'. */
export const monthLabel = (month: string) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Where an open order stands: overdue, not confirmed yet, moved, or confirmed. */
export function orderStatusText(o: OpenOrderOutlook): string {
  if (o.overdue) return o.eta_kind === 'confirmed' ? `Confirmed for ${dayLabel(o.eta!)} · not here yet` : `Expected by ${dayLabel(o.eta!)} (lead time) · no ETA from the vendor`
  if (o.eta_kind === 'estimated') return o.eta ? `Not confirmed yet · ordered ${dayLabel(o.ordered_on)}` : `No ETA · ordered ${dayLabel(o.ordered_on)}`
  if (o.moved_from) return `Confirmed · moved from ${dayLabel(o.moved_from)}${o.moved_at ? ` on ${localDay(o.moved_at)}` : ''}`
  return 'Confirmed'
}

/** A delivery still due (or overdue), on its ETA. */
export function dueEvent(o: OpenOrderOutlook, link?: [string, string]): CalEvent {
  const what = o.lines.length === 1 ? o.lines[0]!.supply_name : `${o.lines.length} supplies`
  return {
    key: `due-${o.id}`, date: o.eta!, tone: o.overdue ? 'overdue' : 'due', dashed: !o.overdue && o.eta_kind === 'estimated', icon: o.overdue ? 'warn' : 'truck',
    title: `${o.overdue ? 'Overdue' : 'Due'} · ${o.vendor_name}`,
    detail: o.overdue ? (o.eta_kind === 'confirmed' ? 'ETA was today, not here' : 'Expected by now, no ETA') : o.eta_kind === 'estimated' ? 'Not confirmed yet' : o.moved_from ? `Moved from ${shortDayLabel(o.moved_from)}` : what,
    dialogTitle: `${o.vendor_name} order`,
    status: orderStatusText(o), statusCls: o.overdue ? 'text-red-800' : o.eta_kind === 'estimated' ? 'text-orange-800' : 'text-gray-700',
    facts: [
      ['Ordered', `${dayLabel(o.ordered_on)}${o.created_by_name ? ` by ${o.created_by_name}` : ''}`],
      ...(o.po_number ? [['PO', o.po_number] as [string, string]] : []),
      ['ETA', `${dayLabel(o.eta!)}${o.eta_kind === 'estimated' ? ' (estimated from the vendor\'s lead time)' : ' (confirmed)'}`],
    ],
    lines: o.lines.map((l) => `${l.supply_name}: ${qtyText(l.remaining)} ${l.uom} still due`),
    link,
  }
}

/** A delivery that came: on the day it arrived, against the order's ETA. */
export interface Delivery {
  date: string
  order_id: string
  vendor_name: string
  /** The order's confirmed ETA, if one was given. */
  eta: string | null
  /** Only part of the order had arrived by then. */
  part: boolean
  by: string | null
  lines: { supply_name: string; uom: string; qty: number }[]
}
export function receivedEvent(d: Delivery, link?: [string, string]): CalEvent {
  const late = !!d.eta && d.date > d.eta
  return {
    key: `recv-${d.date}-${d.order_id}`, date: d.date, tone: 'received', icon: 'truck',
    title: d.part ? 'Received (part)' : 'Received', detail: d.vendor_name,
    dialogTitle: `Received ${dayLabel(d.date)}`,
    status: d.eta ? (late ? `After the ETA of ${dayLabel(d.eta)}` : 'By the ETA') : undefined,
    statusCls: late ? 'text-orange-800' : 'text-emerald-700',
    facts: [['Vendor', d.vendor_name], ...(d.by ? [['Recorded by', d.by] as [string, string]] : []), ['Order', d.part ? 'part of it — the rest stays open' : 'complete']],
    lines: d.lines.map((l) => `${l.supply_name}: ${qtyText(l.qty)} ${l.uom}`),
    link,
  }
}
