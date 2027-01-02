/**
 * The Supplies change log (migration 034; docs/SUPPLIES.md → Change log): every action
 * in Supplies Management — vendors, supplies, the dropdown lists, settings, counts,
 * orders and deliveries — with who did it and a sentence a supervisor can read as is.
 *
 * Call `logSupplyActivity` INSIDE the transaction that makes the change, with that
 * transaction's client, so an action and its entry can never come apart. The sentence
 * is written here, once, at write time: the log must still read correctly after the
 * supply, vendor or name it mentions has changed or gone. The sentence builders below
 * are the only place a Supplies log sentence is composed.
 */
import type { AuthUser } from './authorize'
import { dayLabel } from '../../utils/supplyMath'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

export type SupplyLogArea = 'supply' | 'vendor' | 'count' | 'order' | 'settings' | 'request'
export type SupplyLogAction = 'add' | 'edit' | 'delete' | 'complete' | 'receive' | 'close' | 'order' | 'decline'

export async function logSupplyActivity(
  db: Queryable,
  e: { siteId: string; actor: AuthUser; area: SupplyLogArea; action: SupplyLogAction; entityId?: string | null; summary: string }
): Promise<void> {
  const summary = e.summary.length > 2000 ? `${e.summary.slice(0, 1999)}…` : e.summary
  await db.query(
    `INSERT INTO supply_log (site_id, actor_id, actor_name, area, action, entity_id, summary)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [e.siteId, e.actor.id, e.actor.full_name || e.actor.email, e.area, e.action, e.entityId ?? null, summary]
  )
}

// ---- Formatting -----------------------------------------------------------------------

export const qtyText = (n: number | null | undefined) =>
  n == null ? 'not set' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })
export const moneyText = (n: number | null | undefined) =>
  n == null ? 'no price' : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 })
const clip = (s: string, n = 80) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}
const textOrNone = (v: unknown) => (v == null || v === '' ? 'none' : `"${clip(String(v))}"`)
/** "a, b and c", or the first few and "and N more". */
export const listText = (items: string[], max = 6) => {
  const shown = items.slice(0, max)
  const more = items.length - shown.length
  if (more > 0) return `${shown.join(', ')} and ${more} more`
  return shown.length <= 1 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`
}

type Formatter = (v: any) => string
/** "label old → new" for each field that changed; `after` holds only the fields sent. */
function changedFields(before: Record<string, unknown>, after: Record<string, unknown>, fields: Record<string, [string, Formatter]>) {
  const out: string[] = []
  for (const [key, [label, fmt]] of Object.entries(fields)) {
    if (!(key in after)) continue
    const from = before[key] ?? null
    const to = after[key] ?? null
    if (String(from) === String(to)) continue
    out.push(`${label} ${fmt(from)} → ${fmt(to)}`)
  }
  return out
}

// ---- Supplies ---------------------------------------------------------------------------

const SUPPLY_FIELDS: Record<string, [string, Formatter]> = {
  name: ['name', textOrNone],
  description: ['description', textOrNone],
  vendor_part_number: ['vendor part #', textOrNone],
  sap_part_number: ['SAP part #', textOrNone],
  category: ['category', textOrNone],
  uom: ['UofM', textOrNone],
  min_qty: ['min', qtyText],
  max_qty: ['max', qtyText],
  daily_usage: ['daily usage', qtyText],
  moq: ['MoQ', qtyText],
  case_pack: ['case size', qtyText],
  pallet_cases: ['cases per pallet', qtyText],
  order_unit: ['sold by', (v) => (v == null || v === 'uom' ? 'the UofM' : `the ${v}`)],
  order_unit_size: ['UofM per selling unit', qtyText],
  price: ['price', moneyText],
  own_min_max: ['keep our own min and max', (v) => (v ? 'yes' : 'no')],
}

export const supplyAddedText = (s: { name: string; vendor_name: string; uom: string; min_qty: number; max_qty: number; price: number | null }) =>
  `Added supply "${s.name}" (${s.vendor_name}, ${s.uom}; min ${qtyText(s.min_qty)}, max ${qtyText(s.max_qty)}${s.price != null ? `, ${moneyText(s.price)}` : ''})`

/** null when nothing changed. Vendor names are passed in, since the row holds ids. */
export function supplyEditedText(
  before: Record<string, any>, after: Record<string, unknown>, vendorNames: { from: string; to: string } | null
): string | null {
  const parts = changedFields(before, after, SUPPLY_FIELDS)
  if (vendorNames && vendorNames.from !== vendorNames.to) parts.unshift(`vendor ${vendorNames.from} → ${vendorNames.to}`)
  const active = 'is_active' in after && after.is_active !== before.is_active
    ? (after.is_active ? 'Reactivated' : 'Deactivated') : null
  if (!parts.length) return active ? `${active} supply "${before.name}"` : null
  return `${active ? `${active} and edited` : 'Edited'} supply "${before.name}": ${parts.join(', ')}`
}

// ---- Vendors -----------------------------------------------------------------------------

const VENDOR_FIELDS: Record<string, [string, Formatter]> = {
  name: ['name', textOrNone],
  lead_time_days: ['lead time', (v) => (v == null ? 'not set' : `${v} day${Number(v) === 1 ? '' : 's'}`)],
  contact_name: ['contact', textOrNone],
  contact_phone: ['phone', textOrNone],
  contact_email: ['email', textOrNone],
  website: ['website', textOrNone],
  account_number: ['account #', textOrNone],
  notes: ['notes', textOrNone],
  order_method: ['how to order', textOrNone],
}

export function vendorEditedText(before: Record<string, any>, after: Record<string, unknown>): string | null {
  const parts = changedFields(before, after, VENDOR_FIELDS)
  const active = 'is_active' in after && after.is_active !== before.is_active
    ? (after.is_active ? 'Reactivated' : 'Deactivated') : null
  if (!parts.length) return active ? `${active} vendor ${before.name}` : null
  return `${active ? `${active} and edited` : 'Edited'} vendor ${before.name}: ${parts.join(', ')}`
}

// ---- Orders -------------------------------------------------------------------------------

/** "the Uline order of Mon Oct 26 (PO 4411)" */
export const orderName = (o: { vendor_name: string; ordered_on: string; po_number?: string | null }) =>
  `the ${o.vendor_name} order of ${dayLabel(o.ordered_on)}${o.po_number ? ` (PO ${o.po_number})` : ''}`

export const dateText = (d: string | null | undefined) => (d ? dayLabel(d) : 'none')
