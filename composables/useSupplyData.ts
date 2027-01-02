/**
 * The site's vendors and supplies (docs/SUPPLIES.md), shared by the Supplies page's
 * tabs: the Supplies tab's vendor picker reads the same list the Vendors tab edits.
 * The lists live outside the components, so switching tabs keeps them.
 */
import type { SupplyOptionKind } from '~/utils/supplyOptions'
import type { OrderUnit } from '~/utils/supplyMath'

export interface SupplyVendor {
  id: string
  name: string
  lead_time_days: number | null
  contact_name: string | null
  contact_phone: string | null
  contact_email: string | null
  website: string | null
  account_number: string | null
  notes: string | null
  /** How to order (migration 041), one of the site's list; null = not set. */
  order_method: string | null
  is_active: boolean
  supply_count: number
  active_supply_count: number
}

export interface Supply {
  id: string
  vendor_id: string
  vendor_name: string
  name: string
  description: string | null
  vendor_part_number: string | null
  sap_part_number: string | null
  category: string | null
  uom: string
  min_qty: number
  max_qty: number
  daily_usage: number | null
  /** In the selling unit (order_unit). */
  moq: number | null
  /** How many of the UofM are in a case. */
  case_pack: number | null
  /** How many cases are in a pallet (migration 042). */
  pallet_cases: number | null
  /** What the vendor sells it by (migration 042): 'uom' (its own UofM) or a unit on the site's UofM list. */
  order_unit: OrderUnit
  /** How many of the UofM are in one selling unit; null when sold by the UofM. */
  order_unit_size: number | null
  price: number | null
  /** The site keeps its own min and max for it: none are suggested (migration 052). */
  own_min_max: boolean
  is_active: boolean
  updated_at: string
}

/** A recorded change to min, max, daily usage, price or active (supply_changes). */
export interface SupplyChange {
  id: string
  field: 'min_qty' | 'max_qty' | 'daily_usage' | 'price' | 'is_active'
  old_value: string | null
  new_value: string | null
  changed_by_name: string | null
  changed_at: string
}

/** A weekly count in the list (server/utils/supplyCounts.ts listCounts). */
export interface SupplyCountSummary {
  id: string
  due_date: string
  count_date: string
  started_by_name: string | null
  started_at: string
  finished_by_name: string | null
  finished_at: string | null
  /** The day every supply was counted; null = under way, or its week ended with some never counted. */
  finished_on: string | null
  late_reason: string | null
  /** The last day it was still on time (the due day, or the next working day when the site was closed). */
  on_time_until: string
  lines: number
  counted: number
  off: number
  /** Supplies whose number was changed after `on_time_until`. */
  corrected: number
}

/** One change to a counted number, made after the count could still be on time (server/utils/supplyCounts.ts lateChanges). */
export interface SupplyCountChange {
  id: string
  /** null: it had been cleared. */
  from_qty: number | null
  /** null: cleared. */
  to_qty: number | null
  /** "I counted it again", not a typo. */
  recounted: boolean
  changed_on: string
  changed_at: string
  changed_by_name: string
}

export interface SupplyCountLine {
  /** null until this week's first number starts the count. */
  id: string | null
  supply_id: string
  supply_name: string
  uom: string
  vendor_id: string
  vendor_name: string
  order_method: string | null
  price: number | null
  min_qty: number
  max_qty: number
  case_pack: number | null
  pallet_cases: number | null
  order_unit: OrderUnit
  order_unit_size: number | null
  expected_qty: number | null
  counted_qty: number | null
  changes: SupplyCountChange[]
  note: string | null
  counted_at: string | null
  /** The site's date the line was first counted (the On time / Late badge); a correction doesn't move it. */
  first_counted_on: string | null
  /** The day the amount was true: the same, unless it was counted again on a later day. */
  stock_on: string | null
  /** A delivery has come on top of this count, so a changed number may be a recount. */
  delivered_since: boolean
  counted_by_name: string | null
  /** What this count put on To order for it (in the UofM), still waiting there; null = nothing. */
  to_order_qty: number | null
}

/** One count with its lines. id is null for this week's while nobody has entered a number. */
export type SupplyCount = Omit<SupplyCountSummary, 'id' | 'lines' | 'counted' | 'off' | 'corrected'> & { id: string | null; lines: SupplyCountLine[] }

/** An order (server/utils/supplyOrders.ts listOrders). */
export interface SupplyOrder {
  id: string
  vendor_id: string
  vendor_name: string
  contact_name: string | null
  contact_phone: string | null
  ordered_on: string
  po_number: string | null
  confirmed_arrival: string | null
  notes: string | null
  received_on: string | null
  closed_on: string | null
  closed_reason: string | null
  closed_by_name: string | null
  created_by_name: string | null
  status: 'open' | 'partial' | 'received' | 'closed'
  /** While it's open: the confirmed date, else an estimate from the vendor's lead time. */
  eta: string | null
  eta_kind: 'confirmed' | 'estimated'
  /** `eta` has passed and it isn't all here. */
  overdue: boolean
  total: number
  unpriced_lines: number
  lines: {
    id: string
    supply_id: string
    supply_name: string
    uom: string
    /** Less what isn't coming after all: 0 when none of it is. */
    qty_ordered: number
    /** Taken off after it was ordered (migration 054). */
    not_coming_qty: number
    vendor_part_number: string | null
    sap_part_number: string | null
    price_paid: number | null
    qty_received: number
    case_pack: number | null
    pallet_cases: number | null
    order_unit: OrderUnit
    order_unit_size: number | null
  }[]
  /** What arrived, line by line, oldest first. */
  deliveries: { id: string; line_id: string; qty: number; received_on: string; received_by_name: string | null }[]
  date_changes: { old_date: string | null; new_date: string | null; changed_by_name: string | null; changed_at: string }[]
}

/** A line on To order: what the weekly count suggests ordering (server/utils/supplySuggestions.ts). */
export interface SupplyToOrder {
  id: string
  supply_id: string
  supply_name: string
  uom: string
  vendor_id: string
  vendor_name: string
  vendor_active: boolean
  order_method: string | null
  website: string | null
  account_number: string | null
  contact_email: string | null
  vendor_notes: string | null
  min_qty: number
  max_qty: number
  moq: number | null
  case_pack: number | null
  pallet_cases: number | null
  order_unit: OrderUnit
  order_unit_size: number | null
  price: number | null
  vendor_part_number: string | null
  sap_part_number: string | null
  /** The count it came from (or the estimate, when `estimated`); null once that count was cleared. */
  counted_qty: number | null
  /** Put here from the estimate between two counts, not by a count. */
  estimated: boolean
  /** Put here by hand before it reached its min, because its vendor is being ordered from. */
  early: boolean
  on_order_qty: number
  /** In the UofM. */
  suggested_qty: number
  /** What will be ordered, in the UofM. */
  qty: number
  adjusted_by_name: string | null
  adjusted_at: string | null
  dismissed_by_name: string | null
  dismissed_at: string | null
  /** The day it runs out if only what's already on the way comes; null when that can't be told. */
  runs_out_on: string | null
  count_due_date: string | null
  /** The count (with what's on order) is no longer at or below min — a line changed by hand stays, flagged. */
  above_min: boolean
}

/** A supply that runs out before the next count's order could come; `qty` (in the UofM) is what ordering it now would be. */
export interface RunsOutSoon {
  supply_id: string
  supply_name: string
  vendor_name: string
  uom: string
  order_unit: OrderUnit
  order_unit_size: number | null
  on_hand: number
  on_order: number
  min_qty: number
  runs_out_on: string
  qty: number
}
/** Where this week's count and its orders stand (server/utils/supplyWeek.ts). */
export interface OrderWeek {
  /** The latest count. `current`: false once the next one is due and hasn't been started. */
  count: { finished_on: string | null; finished_by_name: string | null; left: number; current: boolean } | null
  due: string
  /** Placed since that count began. */
  orders: SupplyOrder[]
  /** How many vendors this week's orders go to, and how many of those are done. */
  vendors: number
  ordered: number
  /** What still waits has waited too long. */
  overdue: boolean
}
/** An order already placed that comes after a supply runs out; `date` is when it's due. */
export interface TooLateOrder {
  supply_id: string
  supply_name: string
  vendor_name: string
  contact_name: string | null
  contact_phone: string | null
  order_id: string
  date: string
  overdue: boolean
  runs_out_on: string
  out_now: boolean
}
export interface ToOrderList {
  lines: SupplyToOrder[]
  week: OrderWeek
  runs_out_soon: RunsOutSoon[]
  too_late: TooLateOrder[]
  /** By open order: what runs out first if it doesn't come. */
  first_out: Record<string, { supply_name: string; runs_out_on: string }>
}

/** One choice in the site's UofM or Category dropdown (supply_options), with how many supplies use it. */
export interface SupplyOption {
  id: string
  kind: SupplyOptionKind
  name: string
  sort_order: number
  used: number
}

/** How urgent a supply is (utils/supplyMath.ts assessSupply; 'unknown' = never counted or no daily usage). */
export type SupplyStatus = 'critical' | 'order_now' | 'on_order' | 'order_soon' | 'ok' | 'unknown'

/** A vendor's wait from ordering to delivery (utils/supplyMath.ts planningLeadTime). */
export interface LeadTime { days: number; basis: 'recent' | 'vendor' | 'assumed'; recent: number[] }

/** Where a supply stands and is heading (server/utils/supplyOutlook.ts). */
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
  own_min_max: boolean
  moq: number | null
  order_unit: OrderUnit
  order_unit_size: number | null
  last_count: { qty: number; date: string } | null
  received_since: number
  on_hand: number | null
  on_order: number
  next_arrival: { date: string; qty: number; confirmed: boolean; order_id: string } | null
  overdue_order: { order_id: string; date: string; qty: number; confirmed: boolean } | null
  /** The order that comes after it runs out, or is late while it does. */
  too_late_order: { order_id: string; date: string; overdue: boolean } | null
  lead_time: LeadTime
  below_min_on: string | null
  runs_out_on: string | null
  below_min_no_delivery: string | null
  runs_out_no_delivery: string | null
  runs_out_working_days: number | null
  /** Working days what's on hand lasts, not counting what's coming; 0 when out. */
  lasts_days: number | null
  /** When on hand + on order comes down to min: the day to order by. */
  order_by: string | null
  status: SupplyStatus
  unknown_reason: 'no_count' | 'no_usage' | null
}

/** An open order and when it should land (the calendar, the Coming in panel). */
export interface OpenOrderOutlook {
  id: string
  vendor_id: string
  vendor_name: string
  po_number: string | null
  ordered_on: string
  created_by_name: string | null
  status: 'open' | 'partial'
  eta: string | null
  eta_kind: 'confirmed' | 'estimated'
  overdue: boolean
  moved_from: string | null
  /** When the ETA last moved (an instant). */
  moved_at: string | null
  lines: { supply_id: string; supply_name: string; uom: string; remaining: number }[]
}

export interface Outlook {
  today: string
  work_days: number[]
  closed_days: string[]
  /** What one bar of the battery on Stock stands for. */
  weeks_per_bar: number
  supplies: SupplyOutlook[]
  open_orders: OpenOrderOutlook[]
  /** By vendor id. */
  lead_times: Record<string, LeadTime>
}

/** A purchase request (migration 040; server/utils/supplyRequests.ts). */
export interface PurchaseRequest {
  id: string
  item: string
  link: string | null
  quantity: number
  price_each: number | null
  need_by: string
  reason: string
  status: 'submitted' | 'ordered' | 'received' | 'declined'
  ordered_on: string | null
  expected_on: string | null
  received_on: string | null
  declined_on: string | null
  decline_reason: string | null
  requested_by: string | null
  requested_by_name: string
  /** Who it's for (migration 044); null on requests made before. */
  requested_for: string | null
  team_name: string | null
  handled_by_name: string | null
  created_at: string
  /** The site's date it was asked (created_at in its team's time zone). */
  asked_on: string
}

const vendors = ref<SupplyVendor[]>([])
const supplies = ref<Supply[]>([])
const supplyOptions = ref<Record<SupplyOptionKind, SupplyOption[]>>({ uom: [], category: [], order_method: [] })
const outlook = ref<Outlook | null>(null)
/** Goes up when a Supplies setting changes (the count day, the working days), so tabs showing it reload. */
const settingsVersion = ref(0)
/** Goes up when a purchase request changes, so the calendar and the requests tab agree. */
const requestsVersion = ref(0)

export const useSupplyData = () => {
  const loadVendors = async () => {
    vendors.value = await $fetch<SupplyVendor[]>('/api/supply-vendors')
  }
  const loadSupplies = async () => {
    supplies.value = await $fetch<Supply[]>('/api/supplies')
  }
  const loadOptions = async () => {
    supplyOptions.value = await $fetch<Record<SupplyOptionKind, SupplyOption[]>>('/api/supply-options')
  }
  const loadOutlook = async () => {
    outlook.value = await $fetch<Outlook>('/api/supply-outlook')
  }
  return {
    vendors, supplies, supplyOptions, outlook, settingsVersion, requestsVersion,
    loadVendors, loadSupplies, loadOptions, loadOutlook,
  }
}
