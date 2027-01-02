/**
 * The Supplies calendars' entries, in one place (docs/SUPPLIES.md): the coordinator's
 * and supervisors' Overview (components/supplies/OverviewTab.vue) and the Team Leads'
 * "What's coming in" (pages/purchase-requests.vue) draw the same deliveries the same way,
 * through components/supplies/MonthGrid.vue. Each entry carries what its
 * details window shows.
 */
import { dayLabel, daysBetween, orderQtyText } from './supplyMath'
import { qtyText } from './supplyStatus'
import { countText, money } from './supplyFormat'
import type { OpenOrderOutlook, SupplyOrder } from '../composables/useSupplyData'

/**
 * How an entry looks. Plain text is done, an outline is still to come, a fill is late, so what
 * needs someone stands out in a full month; every entry says what it is in words, so there is no
 * color key (Michael, Dec 28 2026: eight colors before).
 */
export type Tone = 'done' | 'due' | 'due_count' | 'late' | 'overdue'

export const TONE: Record<Tone, string> = {
  done: 'text-gray-700 hover:underline',
  due: 'border border-gray-500 bg-white text-gray-800',
  due_count: 'border border-blue-600 bg-white text-blue-900',
  late: 'border border-orange-600 bg-orange-100 text-orange-900',
  overdue: 'border border-red-600 bg-red-100 text-red-900',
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

const byline = (name: string | null) => (name ? ` by ${name}` : '')

/** Where an open order stands: late, no date from the vendor yet, moved, or on its date. */
export function orderStatusText(o: OpenOrderOutlook): string {
  if (o.overdue) return o.eta_kind === 'confirmed' ? `Expected ${dayLabel(o.eta!)}, not here yet` : `No date from the vendor; it usually takes until ${dayLabel(o.eta!)}`
  if (o.eta_kind === 'estimated') return o.eta ? `No date yet, probably ${dayLabel(o.eta)}` : 'No date yet'
  if (o.moved_from) return `Moved from ${dayLabel(o.moved_from)}`
  return 'Confirmed by the vendor'
}

/** A delivery still due (or late), on the day it's expected. */
export function dueEvent(o: OpenOrderOutlook, link?: [string, string]): CalEvent {
  return {
    key: `due-${o.id}`, date: o.eta!, tone: o.overdue ? 'overdue' : 'due', dashed: !o.overdue && o.eta_kind === 'estimated', icon: o.overdue ? 'warn' : 'truck',
    title: o.overdue ? 'Late' : 'Expected', detail: o.vendor_name,
    dialogTitle: `${o.vendor_name} order`,
    status: orderStatusText(o), statusCls: o.overdue ? 'text-red-800' : o.eta_kind === 'estimated' ? 'text-orange-800' : 'text-gray-700',
    facts: [
      ['Ordered', `${dayLabel(o.ordered_on)}${byline(o.created_by_name)}`],
      ...(o.po_number ? [['PO', o.po_number] as [string, string]] : []),
    ],
    lines: o.lines.map((l) => `${l.supply_name}: ${qtyText(l.remaining)} ${l.uom} still due`),
    link,
  }
}

/** A delivery that came, on the day it arrived. */
export interface Delivery {
  date: string
  order_id: string
  vendor_name: string
  /** The day the vendor gave for it, if any. */
  eta: string | null
  /** Only part of the order had arrived by then. */
  part: boolean
  by: string | null
  lines: { supply_name: string; uom: string; qty: number }[]
}
export function receivedEvent(d: Delivery, link?: [string, string]): CalEvent {
  const late = d.eta && d.date > d.eta ? daysBetween(d.eta, d.date) : 0
  return {
    key: `recv-${d.date}-${d.order_id}`, date: d.date, tone: 'done', icon: 'truck',
    title: 'Received', detail: d.vendor_name,
    dialogTitle: `Received ${dayLabel(d.date)}`,
    status: d.eta ? (late ? `${countText(late, 'day')} late` : 'On time') : undefined,
    statusCls: late ? 'text-orange-800' : 'text-green-800',
    facts: [['Vendor', d.vendor_name], ...(d.by ? [['Recorded by', d.by] as [string, string]] : []), ['Order', d.part ? 'Part of it; the rest is still due' : 'Complete']],
    lines: d.lines.map((l) => `${l.supply_name}: ${qtyText(l.qty)} ${l.uom}`),
    link,
  }
}

// ---- The Overview's month (GET /api/supply-calendar) -------------------------------------------

export interface CalendarCount {
  id: string; due_date: string; on_time_until: string; count_date: string; started_at: string; started_by_name: string | null
  finished_at: string | null; finished_on: string | null; finished_by_name: string | null; late_reason: string | null
  /** Its week ended with supplies never counted. */
  ended: boolean
  lines: number; counted: number; below_min: number; over_max: number; late_lines: number
}
export interface CalendarMonth {
  month: string; today: string; grid: { first: string; last: string; start: string; end: string }
  work_days: number[]; closed_days: string[]; count_weekday: number; next_due_date: string; active_supplies: number
  counts: CalendarCount[]; missed: string[]; upcoming: string[]
  placed: { date: string; order_id: string }[]
  deliveries: Delivery[]
  orders: SupplyOrder[]
  requests: { id: string; item: string; quantity: number; need_by: string; status: string; requested_by_name: string; requested_for: string | null; team_name: string | null; ordered_on: string | null; expected_on: string | null }[]
}

const TO_ORDERS: [string, string] = ['Open Orders', '/supplies?tab=orders&view=on-the-way']
const TO_HISTORY: [string, string] = ['Open History', '/supplies?tab=orders&view=history']
const TO_COUNT: [string, string] = ['Open the count', '/supplies?tab=count']

function countEvent(k: CalendarCount, today: string): CalEvent {
  const facts: [string, string][] = [
    ['Due', dayLabel(k.due_date)],
    ['Counted', `${k.counted} of ${k.lines}${k.late_lines ? `, ${k.late_lines} late` : ''}`],
    ['Found', `${k.below_min} below min, ${k.over_max} over max`],
    [k.finished_on ? 'Finished' : 'Started', k.finished_on ? `${dayLabel(k.finished_on)}${byline(k.finished_by_name)}` : `${dayLabel(k.count_date)}${byline(k.started_by_name)}`],
  ]
  const base = { key: `count-${k.id}`, dialogTitle: `Weekly count due ${dayLabel(k.due_date)}`, facts, lines: [], link: ['Open this count', `/supplies?tab=count&count=${k.id}`] as [string, string] }
  if (k.ended) return { ...base, date: k.due_date, tone: 'late', icon: 'warn', title: `Count: ${k.counted} of ${k.lines}`, detail: '', status: 'Not finished', statusCls: 'text-orange-800' }
  if (!k.finished_on) {
    const late = today > k.on_time_until
    return { ...base, date: k.due_date, tone: late ? 'late' : 'due_count', icon: 'clock', title: `Count: ${k.counted} of ${k.lines}`, detail: '', status: late ? 'Under way, past its due day' : 'Under way', statusCls: late ? 'text-orange-800' : 'text-blue-800' }
  }
  const late = k.finished_on > k.on_time_until ? daysBetween(k.on_time_until, k.finished_on) : 0
  return {
    ...base, date: k.finished_on, tone: late ? 'late' : 'done', icon: late ? 'clock' : 'check', title: late ? 'Count done late' : '✓ Count done', detail: '',
    status: late ? `${countText(late, 'day')} late` : 'On time', statusCls: late ? 'text-orange-800' : 'text-green-800',
    note: k.late_reason ? ['Reason given:', k.late_reason] : undefined,
  }
}

const orderFacts = (o: SupplyOrder): [string, string][] => [
  ['Ordered', `${dayLabel(o.ordered_on)}${byline(o.created_by_name)}`],
  ...(o.po_number ? [['PO', o.po_number] as [string, string]] : []),
  ['Total', money(o.total)],
  ['Now', o.status === 'received' ? `Received ${dayLabel(o.received_on!)}` : o.status === 'closed' ? `Canceled ${dayLabel(o.closed_on!)}` : o.confirmed_arrival ? `Expected ${dayLabel(o.confirmed_arrival)}` : 'No date yet'],
]

/** Everything on the Overview's calendar: counts, orders placed, deliveries come and due, requests needed. */
export function monthEvents(c: CalendarMonth, openOrders: OpenOrderOutlook[]): CalEvent[] {
  const out: CalEvent[] = c.counts.map((k) => countEvent(k, c.today))
  for (const d of c.missed) {
    out.push({ key: `missed-${d}`, date: d, tone: 'late', icon: 'warn', title: 'Count missed', detail: '', dialogTitle: `Weekly count due ${dayLabel(d)}`, status: 'No count was taken that week.', statusCls: 'text-orange-800', facts: [], lines: [] })
  }
  for (const d of c.upcoming) {
    const late = d < c.today
    out.push({ key: `upcoming-${d}`, date: d, tone: late ? 'late' : 'due_count', dashed: true, icon: 'clipboard', title: late ? 'Count not started' : 'Count due', detail: '', dialogTitle: `Weekly count due ${dayLabel(d)}`, facts: [['Supplies to count', String(c.active_supplies)]], lines: [], link: TO_COUNT })
  }
  // Orders placed: one entry a day.
  const byId = new Map(c.orders.map((o) => [o.id, o]))
  for (const d of new Set(c.placed.map((p) => p.date))) {
    const orders = c.placed.filter((p) => p.date === d).map((p) => byId.get(p.order_id)).filter((o): o is SupplyOrder => !!o)
    if (!orders.length) continue
    out.push({
      key: `placed-${d}`, date: d, tone: 'done', icon: 'doc', title: countText(orders.length, 'order placed', 'orders placed'), detail: '',
      dialogTitle: orders.length === 1 ? `${orders[0]!.vendor_name} order` : `Ordered ${dayLabel(d)}`,
      facts: orders.length === 1 ? orderFacts(orders[0]!) : [],
      lines: orders.length === 1 ? orders[0]!.lines.map((l) => `${l.supply_name}: ${l.qty_ordered ? orderQtyText(l.qty_ordered, l) : 'not coming'}`) : orders.map((o) => `${o.vendor_name}${o.po_number ? ` (PO ${o.po_number})` : ''}: ${countText(o.lines.length, 'supply', 'supplies')}, ${money(o.total)}`),
      link: TO_ORDERS,
    })
  }
  for (const d of c.deliveries) out.push(receivedEvent(d, byId.get(d.order_id)?.status === 'received' || byId.get(d.order_id)?.status === 'closed' ? TO_HISTORY : TO_ORDERS))
  for (const o of openOrders) if (o.eta && o.eta >= c.grid.start && o.eta <= c.grid.end) out.push(dueEvent(o, TO_ORDERS))
  for (const r of c.requests) {
    out.push({
      key: `req-${r.id}`, date: r.need_by, tone: r.need_by < c.today ? 'overdue' : 'due', icon: 'tag', title: 'Needed', detail: r.item, dialogTitle: r.item,
      status: r.status === 'ordered' ? `Ordered ${dayLabel(r.ordered_on!)}${r.expected_on ? `, expected ${dayLabel(r.expected_on)}` : ''}` : 'New, not ordered yet',
      statusCls: r.status === 'ordered' ? 'text-gray-800' : 'text-blue-800',
      facts: [['How many', qtyText(r.quantity)], ['Needed by', dayLabel(r.need_by)], ...(r.requested_for ? [['For', r.requested_for] as [string, string]] : []), ['Asked by', `${r.requested_by_name}${r.team_name ? ` (${r.team_name})` : ''}`]],
      lines: [], link: ['Open Requests', '/supplies?tab=orders&view=requests'],
    })
  }
  return out
}
