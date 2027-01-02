/**
 * Supplies Management (docs/SUPPLIES.md): the field rules for vendors and supplies,
 * and the reads, in one place — create and edit go through the same checks, so a
 * value the edit window refuses can't get in through an inline box or vice versa.
 *
 * Everything here is site-scoped: callers pass the site from getSiteFilter (reads) or
 * getWriteSiteId (writes), never a site named in a request body.
 */
import type { AuthUser } from './authorize'
import type { OrderUnit } from '../../utils/supplyMath'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Largest quantity a box takes; numeric(12,2) holds far more, this catches typos. */
const MAX_QTY = 99_999_999
const MAX_PRICE = 9_999_999
const MAX_LEAD_TIME_DAYS = 365

const bad = (message: string) => createError({ statusCode: 400, message })

type Body = Record<string, unknown>

/** Optional or required trimmed text, at most `max` characters; '' and null → null. */
function text(body: Body, key: string, label: string, max: number, required = false): string | null {
  const raw = body[key]
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    if (required) throw bad(`Enter ${label}.`)
    return null
  }
  if (typeof raw !== 'string') throw bad(`${label[0]!.toUpperCase()}${label.slice(1)} must be text.`)
  const v = raw.trim()
  if (v.length > max) throw bad(`${label[0]!.toUpperCase()}${label.slice(1)} can be at most ${max} characters.`)
  return v
}

/** A number with at most `decimals` places in [min, max] (`above` makes min exclusive). */
function num(
  body: Body, key: string, label: string,
  o: { required?: boolean; min?: number; above?: number; max: number; decimals: number }
): number | null {
  const raw = body[key]
  if (raw === undefined || raw === null || raw === '') {
    if (o.required) throw bad(`Enter ${label}.`)
    return null
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw)) throw bad(`${label[0]!.toUpperCase()}${label.slice(1)} must be a number.`)
  const scaled = raw * 10 ** o.decimals
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
    throw bad(o.decimals === 0
      ? `${label[0]!.toUpperCase()}${label.slice(1)} must be a whole number.`
      : `${label[0]!.toUpperCase()}${label.slice(1)} can have at most ${o.decimals} decimal place${o.decimals === 1 ? '' : 's'}.`)
  }
  if (o.above !== undefined && raw <= o.above) throw bad(`${label[0]!.toUpperCase()}${label.slice(1)} must be more than ${o.above}.`)
  if (o.min !== undefined && raw < o.min) throw bad(`${label[0]!.toUpperCase()}${label.slice(1)} can't be below ${o.min}.`)
  if (raw > o.max) throw bad(`${label[0]!.toUpperCase()}${label.slice(1)} can be at most ${o.max.toLocaleString('en-US')}.`)
  return raw
}

function bool(body: Body, key: string): boolean {
  if (typeof body[key] !== 'boolean') throw bad(`${key} must be true or false.`)
  return body[key] as boolean
}

/** Only the keys present in `body` (an edit sends what changed); `create` requires the required ones. */
function pick<T>(body: Body, create: boolean, readers: Record<string, (b: Body) => unknown>, required: string[]): Partial<T> {
  const out: Record<string, unknown> = {}
  for (const [key, read] of Object.entries(readers)) {
    if (key in body || (create && required.includes(key))) out[key] = read(body)
  }
  return out as Partial<T>
}

// ---- Vendors ------------------------------------------------------------------------

export interface VendorFields {
  name: string
  lead_time_days: number | null
  contact_name: string | null
  contact_phone: string | null
  contact_email: string | null
  website: string | null
  account_number: string | null
  notes: string | null
  /** How to order (migration 041): one of the site's list, checked by checkVendorOptions. */
  order_method: string | null
  is_active: boolean
}

export function readVendorFields(raw: unknown, create: boolean): Partial<VendorFields> {
  const body = (raw ?? {}) as Body
  const fields = pick<VendorFields>(body, create, {
    name: (b) => text(b, 'name', 'the vendor name', 80, true),
    lead_time_days: (b) => num(b, 'lead_time_days', 'the lead time', { min: 0, max: MAX_LEAD_TIME_DAYS, decimals: 0 }),
    contact_name: (b) => text(b, 'contact_name', 'the contact name', 120),
    contact_phone: (b) => text(b, 'contact_phone', 'the phone number', 40),
    contact_email: (b) => text(b, 'contact_email', 'the email address', 200),
    website: (b) => text(b, 'website', 'the website', 500),
    account_number: (b) => text(b, 'account_number', 'the account number', 80),
    notes: (b) => text(b, 'notes', 'the notes', 1000),
    order_method: (b) => text(b, 'order_method', 'how to order', 60),
    is_active: (b) => bool(b, 'is_active'),
  }, ['name'])
  if (fields.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.contact_email)) {
    throw bad('The email address doesn\'t look right.')
  }
  return fields
}

/** Another vendor at the site with this name, ignoring case → 409. */
export async function assertVendorNameFree(db: Queryable, siteId: string, name: string, exceptId?: string): Promise<void> {
  const r = await db.query(
    'SELECT name FROM supply_vendors WHERE site_id = $1 AND lower(name) = lower($2) AND ($3::uuid IS NULL OR id <> $3::uuid) LIMIT 1',
    [siteId, name, exceptId ?? null]
  )
  if (r.rows[0]) throw createError({ statusCode: 409, message: `There is already a vendor called "${r.rows[0].name}".` })
}

/** Every vendor at the site, with how many supplies each has (Vendors tab, the supply form's list). */
export async function listVendors(db: Queryable, siteId: string, id?: string) {
  const r = await db.query(
    `SELECT v.id, v.name, v.lead_time_days, v.contact_name, v.contact_phone, v.contact_email,
            v.website, v.account_number, v.notes, v.order_method, v.is_active, v.created_at,
            (SELECT count(*) FROM supplies s WHERE s.vendor_id = v.id)::int AS supply_count,
            (SELECT count(*) FROM supplies s WHERE s.vendor_id = v.id AND s.is_active)::int AS active_supply_count
     FROM supply_vendors v
     WHERE v.site_id = $1 AND ($2::uuid IS NULL OR v.id = $2::uuid)
     ORDER BY v.is_active DESC, lower(v.name)`,
    [siteId, id ?? null]
  )
  return r.rows
}

// ---- Supplies -----------------------------------------------------------------------

export interface SupplyFields {
  vendor_id: string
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
  /** What the vendor sells it by (migration 042): 'uom', or a unit on the site's UofM list. */
  order_unit: OrderUnit
  /** How many of the UofM are in one selling unit; needed unless 'uom'. */
  order_unit_size: number | null
  price: number | null
  /** The site keeps its own min and max: none are suggested (migration 052). */
  own_min_max: boolean
  is_active: boolean
}

const QTY = { min: 0, max: MAX_QTY, decimals: 2 }
const POSITIVE_QTY = { above: 0, max: MAX_QTY, decimals: 2 }

export function readSupplyFields(raw: unknown, create: boolean): Partial<SupplyFields> {
  const body = (raw ?? {}) as Body
  return pick<SupplyFields>(body, create, {
    vendor_id: (b) => {
      if (typeof b.vendor_id !== 'string' || !UUID.test(b.vendor_id)) throw bad('Pick a vendor.')
      return b.vendor_id
    },
    name: (b) => text(b, 'name', 'the supply name', 120, true),
    description: (b) => text(b, 'description', 'the description', 500),
    vendor_part_number: (b) => text(b, 'vendor_part_number', 'the vendor part number', 80),
    sap_part_number: (b) => text(b, 'sap_part_number', 'the SAP part number', 80),
    // Both must also be on the site's own lists — checkSupplyOptions (supplyOptions.ts).
    category: (b) => text(b, 'category', 'the category', 60),
    uom: (b) => text(b, 'uom', 'the unit of measure (UofM)', 30, true),
    min_qty: (b) => num(b, 'min_qty', 'the min', { ...QTY, required: true }),
    max_qty: (b) => num(b, 'max_qty', 'the max', { ...QTY, required: true }),
    daily_usage: (b) => num(b, 'daily_usage', 'the daily usage', QTY),
    moq: (b) => num(b, 'moq', 'the MoQ', POSITIVE_QTY),
    case_pack: (b) => num(b, 'case_pack', 'the case size', POSITIVE_QTY),
    pallet_cases: (b) => num(b, 'pallet_cases', 'the cases per pallet', { above: 0, max: 100_000, decimals: 0 }),
    // 'uom', or a unit on the site's UofM list — checkSupplyOptions (supplyOptions.ts).
    order_unit: (b) => text(b, 'order_unit', 'what the vendor sells it by', 30, true),
    order_unit_size: (b) => num(b, 'order_unit_size', 'the size of the selling unit', POSITIVE_QTY),
    price: (b) => num(b, 'price', 'the price', { min: 0, max: MAX_PRICE, decimals: 4 }),
    own_min_max: (b) => bool(b, 'own_min_max'),
    is_active: (b) => bool(b, 'is_active'),
  }, ['vendor_id', 'name', 'uom', 'min_qty', 'max_qty'])
}

/** Min can't be over max — checked on the merged row, since an edit may send only one of them. */
export function assertMinMax(min: number, max: number): void {
  if (min > max) throw bad(`The min (${min.toLocaleString('en-US')}) can't be more than the max (${max.toLocaleString('en-US')}).`)
}

/**
 * The selling unit, settled on the merged row: its own UofM is stored as 'uom' (with no
 * size), any other unit needs its size (042's CHECK, said plainly). Returns the two
 * columns to save.
 */
export function settlePackaging(p: { uom: string; order_unit: OrderUnit; order_unit_size: number | null }): { order_unit: OrderUnit; order_unit_size: number | null } {
  if (p.order_unit === 'uom' || p.order_unit.toLowerCase() === p.uom.toLowerCase()) return { order_unit: 'uom', order_unit_size: null }
  if (p.order_unit_size == null) throw bad(`To order it by the ${p.order_unit}, enter how many ${p.uom} are in a ${p.order_unit}.`)
  return { order_unit: p.order_unit, order_unit_size: p.order_unit_size }
}

/** The vendor a supply names must be at the writer's site. */
export async function assertVendorAtSite(db: Queryable, siteId: string, vendorId: string): Promise<void> {
  const r = await db.query('SELECT 1 FROM supply_vendors WHERE id = $1 AND site_id = $2', [vendorId, siteId])
  if (!r.rows.length) throw bad("That vendor isn't one of this site's vendors.")
}

export async function assertSupplyNameFree(db: Queryable, siteId: string, name: string, exceptId?: string): Promise<void> {
  const r = await db.query(
    'SELECT name FROM supplies WHERE site_id = $1 AND lower(name) = lower($2) AND ($3::uuid IS NULL OR id <> $3::uuid) LIMIT 1',
    [siteId, name, exceptId ?? null]
  )
  if (r.rows[0]) throw createError({ statusCode: 409, message: `There is already a supply called "${r.rows[0].name}".` })
}

/**
 * The site's supplies with their vendor's name. numeric columns come back from pg as
 * strings, so they are cast to float8 here — the page gets numbers.
 */
export async function listSupplies(db: Queryable, siteId: string, id?: string) {
  const r = await db.query(
    `SELECT s.id, s.vendor_id, v.name AS vendor_name, s.name, s.description, s.vendor_part_number,
            s.sap_part_number, s.category, s.uom,
            s.min_qty::float8 AS min_qty, s.max_qty::float8 AS max_qty, s.daily_usage::float8 AS daily_usage,
            s.moq::float8 AS moq, s.case_pack::float8 AS case_pack, s.pallet_cases, s.order_unit,
            s.order_unit_size::float8 AS order_unit_size, s.price::float8 AS price,
            s.own_min_max, s.is_active, s.created_at, s.updated_at
     FROM supplies s JOIN supply_vendors v ON v.id = s.vendor_id
     WHERE s.site_id = $1 AND ($2::uuid IS NULL OR s.id = $2::uuid)
     ORDER BY s.is_active DESC, lower(s.name)`,
    [siteId, id ?? null]
  )
  return r.rows
}

// ---- History ------------------------------------------------------------------------

/** The supply fields whose every change is kept (supply_changes, migration 031) — price too, since vendors raise it. */
export const TRACKED_SUPPLY_FIELDS = ['min_qty', 'max_qty', 'daily_usage', 'price', 'is_active'] as const

const stored = (v: unknown): string | null => (v === null || v === undefined ? null : String(v))

/**
 * Record each tracked field that changed between `before` and `after`. Call inside the
 * transaction that makes the change, so a change is never saved without its record.
 */
export async function logSupplyChanges(
  db: Queryable, siteId: string, supplyId: string, actor: AuthUser,
  before: Record<string, unknown>, after: Record<string, unknown>
): Promise<void> {
  for (const field of TRACKED_SUPPLY_FIELDS) {
    if (!(field in after)) continue
    const from = stored(before[field])
    const to = stored(after[field])
    if (from === to) continue
    await db.query(
      `INSERT INTO supply_changes (site_id, supply_id, field, old_value, new_value, changed_by, changed_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [siteId, supplyId, field, from, to, actor.id, actor.full_name || actor.email]
    )
  }
}

// The field readers above, for the count and order routes (server/utils/supplyCounts.ts,
// supplyOrders.ts), so a quantity or a note is checked the same way everywhere.
export { text as readTextField, num as readNumberField, bad as badRequest, MAX_QTY, MAX_PRICE }
