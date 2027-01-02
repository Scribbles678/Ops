/**
 * Orders and receiving (docs/SUPPLIES.md, phase 4; migration 032). An order goes to one
 * vendor; each line keeps the price paid. Deliveries are recorded as receipts, line by
 * line and dated, so a partial delivery leaves the rest open. Every change to the
 * ETA the vendor confirmed is kept. An order is never deleted: one that won't arrive (or
 * not in full) is CLOSED with a reason, and a delivery typed wrong is CORRECTED with a
 * reason — the wrong entry stays on record, voided, and nothing counts it (every read of
 * supply_receipts must say `voided_at IS NULL`). Every action goes into the change log.
 */
import type { AuthUser } from './authorize'
import { readNumberField, readTextField, badRequest, MAX_QTY, MAX_PRICE, UUID } from './supplies'
import { isCalendarDate } from '../../utils/localDate'
import { dayLabel, addDaysISO, addWorkingDays, planningLeadTime, type SiteDays } from '../../utils/supplyMath'
import { countSchedule } from './supplyCounts'
import { logSupplyActivity, orderName, dateText, qtyText, moneyText, listText } from './supplyLog'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

const actorName = (u: AuthUser) => u.full_name || u.email
type Body = Record<string, unknown>

/** An order can be dated this far back: a typo in the year would otherwise read as a year-long lead time. */
const ORDER_BACKDATE_DAYS = 90

/** The page's own id for one press of a button, so a save repeated after a lost reply is recorded once. */
const requestId = (b: Body): string | null => (typeof b.request_id === 'string' && UUID.test(b.request_id) ? b.request_id : null)

/** The order this press of the button already made, if it did. */
export async function orderOfRequest(db: Queryable, siteId: string, b: Body): Promise<string | null> {
  const request = requestId(b)
  if (!request) return null
  return (await db.query('SELECT id FROM supply_orders WHERE site_id = $1 AND request_id = $2', [siteId, request])).rows[0]?.id ?? null
}

/** A calendar date field: 'YYYY-MM-DD', or null when it may be empty. */
function dateField(b: Body, key: string, label: string, required = false): string | null {
  const v = b[key]
  if (v === undefined || v === null || v === '') {
    if (required) throw badRequest(`Enter ${label}.`)
    return null
  }
  if (!isCalendarDate(v)) throw badRequest(`${label[0]!.toUpperCase()}${label.slice(1)} must be a date.`)
  return v
}

export interface LeadTime { days: number; basis: 'recent' | 'vendor' | 'assumed'; recent: number[] }

/** Each vendor's planning lead time (utils/supplyMath.ts planningLeadTime). */
export async function vendorLeadTimes(db: Queryable, siteId: string, days: SiteDays): Promise<Map<string, LeadTime>> {
  const vendors = (await db.query('SELECT id, lead_time_days FROM supply_vendors WHERE site_id = $1', [siteId])).rows
  const received = (await db.query(
    `SELECT vendor_id, ordered_on::text, received_on::text FROM supply_orders
     WHERE site_id = $1 AND received_on IS NOT NULL ORDER BY received_on DESC, ordered_on DESC`,
    [siteId]
  )).rows
  return new Map(vendors.map((v) => [
    v.id as string,
    planningLeadTime(received.filter((o) => o.vendor_id === v.id), v.lead_time_days ?? null, days),
  ]))
}

/** How far an order has got. */
export type OrderStatus = 'open' | 'partial' | 'received' | 'closed'

/**
 * The site's orders, newest first — each with its lines (ordered, received, price paid),
 * its deliveries, its arrival-date changes, and, while it's open, when it should land
 * (`eta`: the date the vendor confirmed, else its order date + the vendor's planning lead
 * time) and whether that day has passed (`overdue`). This is the only place that decides
 * an order is late: the Overview, the calendars and the Orders tab all read it. `open`:
 * every one still open; `past`: those received or closed, ordered in the last year; or the
 * given `ids`, whatever their state. `plan`: the working days and lead times, when the
 * caller already has them.
 */
export async function listOrders(
  db: Queryable, siteId: string, today: string, which: 'open' | 'past' | { ids: string[] },
  plan?: { days: SiteDays; leads: Map<string, LeadTime> }
) {
  const ids_ = typeof which === 'object' ? which.ids : null
  const orders = (await db.query(
    `SELECT o.id, o.vendor_id, v.name AS vendor_name, v.contact_name, v.contact_phone, o.ordered_on::text, o.po_number,
            o.confirmed_arrival::text, o.notes, o.received_on::text, o.closed_on::text, o.closed_reason,
            o.closed_by_name, o.created_by_name, o.created_at
     FROM supply_orders o JOIN supply_vendors v ON v.id = o.vendor_id
     WHERE o.site_id = $1 AND CASE
       WHEN $2::uuid[] IS NOT NULL THEN o.id = ANY($2::uuid[])
       WHEN $3 THEN o.received_on IS NULL AND o.closed_on IS NULL
       ELSE (o.received_on IS NOT NULL OR o.closed_on IS NOT NULL) AND o.ordered_on >= ($4::date - 365) END
     ORDER BY o.ordered_on DESC, o.created_at DESC`,
    [siteId, ids_, which === 'open', today]
  )).rows
  if (!orders.length) return []
  const ids = orders.map((o) => o.id)
  const lines = (await db.query(
    `SELECT l.id, l.order_id, l.supply_id, s.name AS supply_name, s.uom, s.case_pack::float8 AS case_pack, s.pallet_cases,
            s.order_unit, s.order_unit_size::float8 AS order_unit_size, s.vendor_part_number, s.sap_part_number,
            l.qty_ordered::float8 AS qty_ordered, l.not_coming_qty::float8 AS not_coming_qty, l.price_paid::float8 AS price_paid,
            COALESCE((SELECT sum(r.qty) FROM supply_receipts r WHERE r.line_id = l.id AND r.voided_at IS NULL), 0)::float8 AS qty_received
     FROM supply_order_lines l JOIN supplies s ON s.id = l.supply_id
     WHERE l.order_id = ANY($1::uuid[]) ORDER BY lower(s.name)`,
    [ids]
  )).rows
  const receipts = (await db.query(
    `SELECT r.id, l.order_id, r.line_id, r.qty::float8 AS qty, r.received_on::text, r.received_by_name
     FROM supply_receipts r JOIN supply_order_lines l ON l.id = r.line_id
     WHERE l.order_id = ANY($1::uuid[]) AND r.voided_at IS NULL ORDER BY r.received_on, r.created_at`,
    [ids]
  )).rows
  const by = (rows: any[]) => {
    const m = new Map<string, any[]>()
    for (const r of rows) m.set(r.order_id, [...(m.get(r.order_id) ?? []), r])
    return m
  }
  const changes = (await db.query(
    `SELECT order_id, old_date::text, new_date::text, changed_by_name, changed_at
     FROM supply_order_date_changes WHERE order_id = ANY($1::uuid[]) ORDER BY changed_at`,
    [ids]
  )).rows
  const [linesOf, receiptsOf, changesOf] = [by(lines), by(receipts), by(changes)]
  // Only an open order without a date needs the vendor's lead time.
  const undated = orders.some((o) => !o.confirmed_arrival && !o.received_on && !o.closed_on)
  const days = plan?.days ?? (undated ? (await countSchedule(db, siteId)).days : undefined)
  const leads = plan?.leads ?? (undated ? await vendorLeadTimes(db, siteId, days!) : undefined)
  return orders.map((o) => {
    const mine = linesOf.get(o.id) ?? []
    const anyReceived = mine.some((l) => l.qty_received > 0)
    const status: OrderStatus = o.closed_on ? 'closed' : o.received_on ? 'received' : anyReceived ? 'partial' : 'open'
    const isOpen = status === 'open' || status === 'partial'
    const confirmed = o.confirmed_arrival as string | null
    const lead = leads?.get(o.vendor_id)?.days
    const eta = !isOpen ? null : confirmed ?? (lead != null ? addWorkingDays(o.ordered_on, lead, days) : null)
    return {
      ...o,
      status,
      eta,
      eta_kind: confirmed ? 'confirmed' as const : 'estimated' as const,
      overdue: !!eta && eta < today,
      lines: mine,
      deliveries: receiptsOf.get(o.id) ?? [],
      date_changes: changesOf.get(o.id) ?? [],
      // Ordered value at the prices paid; lines without a price aren't guessed at.
      total: mine.reduce((t, l) => t + (l.price_paid == null ? 0 : l.qty_ordered * l.price_paid), 0),
      unpriced_lines: mine.filter((l) => l.price_paid == null).length,
    }
  })
}

/** The order, locked, with whether it's still open; 404 when it isn't this site's. */
async function lockOrder(db: Queryable, siteId: string, orderId: string) {
  if (!UUID.test(orderId)) throw createError({ statusCode: 404, message: 'Order not found' })
  const o = (await db.query(
    `SELECT o.id, o.ordered_on::text, o.confirmed_arrival::text, o.received_on, o.closed_on, o.po_number, o.notes, o.created_at::date::text AS entered_on,
            v.name AS vendor_name
     FROM supply_orders o JOIN supply_vendors v ON v.id = o.vendor_id
     WHERE o.id = $1 AND o.site_id = $2 FOR UPDATE OF o`,
    [orderId, siteId]
  )).rows[0]
  if (!o) throw createError({ statusCode: 404, message: 'Order not found' })
  return { ...o, open: !o.received_on && !o.closed_on }
}

async function logDateChange(db: Queryable, siteId: string, orderId: string, user: AuthUser, from: string | null, to: string | null) {
  if (from === to) return
  await db.query(
    `INSERT INTO supply_order_date_changes (site_id, order_id, old_date, new_date, changed_by, changed_by_name)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [siteId, orderId, from, to, user.id, actorName(user)]
  )
}

/**
 * Mark the order received once every line has arrived in full, on the day of its latest
 * delivery — deliveries can be entered out of order.
 */
async function completeIfReceived(db: Queryable, orderId: string): Promise<boolean> {
  const r = await db.query(
    `UPDATE supply_orders o
     SET received_on = (SELECT max(r.received_on) FROM supply_receipts r JOIN supply_order_lines l ON l.id = r.line_id
                        WHERE l.order_id = o.id AND r.voided_at IS NULL),
         updated_at = now()
     WHERE o.id = $1 AND o.received_on IS NULL AND o.closed_on IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM supply_order_lines l
         WHERE l.order_id = o.id
           AND COALESCE((SELECT sum(r.qty) FROM supply_receipts r WHERE r.line_id = l.id AND r.voided_at IS NULL), 0) < l.qty_ordered)`,
    [orderId]
  )
  return !!r.rowCount
}

/** `from`: the day it's being recorded — today, or for an order already here the day it was entered. */
function checkOrderDate(orderedOn: string, today: string, from = today) {
  if (orderedOn > today) throw badRequest("The order date can't be after today.")
  if (orderedOn < addDaysISO(from, -ORDER_BACKDATE_DAYS)) throw badRequest(`The order date can't be more than ${ORDER_BACKDATE_DAYS} days before it was entered here. Check the year.`)
}

/**
 * Place an order: a vendor, the day it was placed (today or earlier), optional PO number,
 * confirmed ETA and notes, and lines for that vendor's active supplies — each with a
 * quantity and the price paid (the supply's current price unless one is given). A
 * confirmed ETA given now is the first entry in the order's date history. Its supplies
 * come off To order (supplySuggestions.ts), so nothing is ordered twice; `fromToOrder`
 * when this is To order being placed. The same `request_id` again returns the order it
 * already made.
 */
export async function createOrder(
  db: Queryable, siteId: string, user: AuthUser, today: string, body: unknown, opts: { fromToOrder?: boolean } = {}
): Promise<string> {
  const b = (body ?? {}) as Body
  const request = requestId(b)
  const made = await orderOfRequest(db, siteId, b)
  if (made) return made
  if (typeof b.vendor_id !== 'string' || !UUID.test(b.vendor_id)) throw badRequest('Pick a vendor.')
  const vendor = (await db.query(
    'SELECT name, is_active FROM supply_vendors WHERE id = $1 AND site_id = $2', [b.vendor_id, siteId]
  )).rows[0]
  if (!vendor) throw badRequest("That vendor isn't one of this site's vendors.")
  if (!vendor.is_active) throw badRequest('That vendor is inactive. Reactivate it to order from it.')

  const orderedOn = dateField(b, 'ordered_on', 'the order date', true)!
  checkOrderDate(orderedOn, today)
  const arrival = dateField(b, 'confirmed_arrival', 'the confirmed ETA')
  if (arrival && arrival < orderedOn) throw badRequest("The ETA can't be before the order date.")
  const po = readTextField(b, 'po_number', 'the PO number', 80)
  const notes = readTextField(b, 'notes', 'the notes', 1000)

  if (!Array.isArray(b.lines) || !b.lines.length) throw badRequest('Add at least one supply to the order.')
  const supplies = new Map<string, { price: number | null; name: string; uom: string }>(
    (await db.query(
      `SELECT id, name, uom, price::float8 AS price FROM supplies
       WHERE site_id = $1 AND vendor_id = $2 AND is_active`,
      [siteId, b.vendor_id]
    )).rows.map((r) => [r.id, { price: r.price, name: r.name, uom: r.uom }])
  )
  const seen = new Set<string>()
  const lines = b.lines.map((raw) => {
    const l = (raw ?? {}) as Body
    if (typeof l.supply_id !== 'string' || !supplies.has(l.supply_id)) {
      throw badRequest("Each line must be one of this vendor's active supplies.")
    }
    if (seen.has(l.supply_id)) throw badRequest(`${supplies.get(l.supply_id)!.name} is on the order twice.`)
    seen.add(l.supply_id)
    const qty = readNumberField(l, 'qty_ordered', `the quantity for ${supplies.get(l.supply_id)!.name}`, { above: 0, max: MAX_QTY, decimals: 2, required: true })
    const price = 'price_paid' in l
      ? readNumberField(l, 'price_paid', `the price for ${supplies.get(l.supply_id)!.name}`, { min: 0, max: MAX_PRICE, decimals: 4 })
      : supplies.get(l.supply_id)!.price
    return { supply_id: l.supply_id, qty: qty!, price }
  })

  const id = (await db.query(
    `INSERT INTO supply_orders (site_id, vendor_id, ordered_on, po_number, confirmed_arrival, notes, created_by, created_by_name, request_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [siteId, b.vendor_id, orderedOn, po, arrival, notes, user.id, actorName(user), request]
  ).catch((e: any) => {
    // The same press, twice at once: the other one is recording it.
    if (e?.constraint === 'supply_orders_request_key') throw createError({ statusCode: 409, message: 'This order was already placed. Reload to see it.' })
    throw e
  })).rows[0].id
  await db.query(
    `INSERT INTO supply_order_lines (site_id, order_id, supply_id, qty_ordered, price_paid)
     SELECT $1, $2, unnest($3::uuid[]), unnest($4::numeric[]), unnest($5::numeric[])`,
    [siteId, id, lines.map((l) => l.supply_id), lines.map((l) => l.qty), lines.map((l) => l.price)]
  )
  if (arrival) await logDateChange(db, siteId, id, user, null, arrival)

  const total = lines.reduce((t, l) => t + (l.price == null ? 0 : l.qty * l.price), 0)
  const what = lines.map((l) => `${supplies.get(l.supply_id)!.name} ${qtyText(l.qty)} ${supplies.get(l.supply_id)!.uom}`)
  await logSupplyActivity(db, {
    siteId, actor: user, area: 'order', action: 'add', entityId: id,
    summary: `Placed an order with ${vendor.name}${po ? ` (PO ${po})` : ''} on ${dayLabel(orderedOn)}${opts.fromToOrder ? ' from To order' : ''}: ${listText(what)}`
      + `${total ? ` — ${total.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}` : ''}${arrival ? `; confirmed ETA ${dayLabel(arrival)}` : ''}`,
  })

  // Now on order: off To order. Ordered by hand, say so for any that were waiting there.
  const cleared = (await db.query(
    `DELETE FROM supply_order_suggestions g USING supplies s
     WHERE g.site_id = $1 AND g.supply_id = ANY($2::uuid[]) AND s.id = g.supply_id
     RETURNING s.name, g.dismissed_at`,
    [siteId, lines.map((l) => l.supply_id)]
  )).rows.filter((r) => !r.dismissed_at)
  if (cleared.length && !opts.fromToOrder) {
    await logSupplyActivity(db, {
      siteId, actor: user, area: 'order', action: 'delete', entityId: id,
      summary: `Took ${listText(cleared.map((r) => r.name))} off To order — on this ${vendor.name} order instead`,
    })
  }
  return id
}

/**
 * Change an order: its date, PO number, confirmed ETA (each change kept), notes, and a
 * line's quantity or price paid. A received order can still have its prices corrected
 * to the invoice; a closed one is locked. A line sent with `not_coming` loses what hasn't arrived:
 * it stops counting as on the way, and the order keeps how much that was (migration 054).
 * Returns the supplies that lost something that way.
 */
export async function updateOrder(db: Queryable, siteId: string, user: AuthUser, orderId: string, today: string, body: unknown): Promise<string[]> {
  const o = await lockOrder(db, siteId, orderId)
  if (o.closed_on) throw createError({ statusCode: 409, message: 'This order is closed, so it can no longer be changed.' })
  const b = (body ?? {}) as Body
  const sets: string[] = []
  const params: unknown[] = [orderId, siteId]
  const set = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`) }
  // What changed, for the change log.
  const changed: string[] = []
  const dropped: string[] = []

  if ('ordered_on' in b) {
    const on = dateField(b, 'ordered_on', 'the order date', true)!
    if (on !== o.ordered_on) {
      checkOrderDate(on, today, o.entered_on)
      const first = (await db.query(
        `SELECT min(r.received_on)::text AS d FROM supply_receipts r JOIN supply_order_lines l ON l.id = r.line_id
         WHERE l.order_id = $1 AND r.voided_at IS NULL`, [orderId]
      )).rows[0]?.d as string | null
      if (first && on > first) throw badRequest(`Part of it arrived on ${dayLabel(first)}, so it can't have been ordered after that.`)
      set('ordered_on', on)
      changed.push(`order date ${dayLabel(o.ordered_on)} → ${dayLabel(on)}`)
      o.ordered_on = on
    }
  }
  if ('po_number' in b) {
    const po = readTextField(b, 'po_number', 'the PO number', 80)
    set('po_number', po)
    if ((po ?? null) !== (o.po_number ?? null)) changed.push(`PO ${o.po_number || 'none'} → ${po || 'none'}`)
  }
  if ('notes' in b) {
    const notes = readTextField(b, 'notes', 'the notes', 1000)
    set('notes', notes)
    if ((notes ?? null) !== (o.notes ?? null)) changed.push(notes ? `notes now "${notes.length > 80 ? `${notes.slice(0, 79)}…` : notes}"` : 'notes removed')
  }
  if ('confirmed_arrival' in b) {
    if (!o.open) throw badRequest('This order has arrived; its ETA is no longer needed.')
    const arrival = dateField(b, 'confirmed_arrival', 'the confirmed ETA')
    if (arrival && arrival < o.ordered_on) throw badRequest("The ETA can't be before the order date.")
    set('confirmed_arrival', arrival)
    await logDateChange(db, siteId, orderId, user, o.confirmed_arrival, arrival)
    if (arrival !== o.confirmed_arrival) changed.push(`confirmed ETA ${dateText(o.confirmed_arrival)} → ${dateText(arrival)}`)
  }
  if (sets.length) {
    await db.query(`UPDATE supply_orders SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 AND site_id = $2`, params)
  }

  if (b.lines !== undefined) {
    if (!Array.isArray(b.lines)) throw badRequest('lines must be a list.')
    for (const raw of b.lines) {
      const l = (raw ?? {}) as Body
      if (typeof l.id !== 'string' || !UUID.test(l.id)) throw badRequest('Each line needs its id.')
      const line = (await db.query(
        `SELECT l.supply_id, l.qty_ordered::float8 AS qty_ordered, l.price_paid::float8 AS price_paid, s.name, s.uom,
                COALESCE((SELECT sum(r.qty) FROM supply_receipts r WHERE r.line_id = l.id AND r.voided_at IS NULL), 0)::float8 AS received
         FROM supply_order_lines l JOIN supplies s ON s.id = l.supply_id
         WHERE l.id = $1 AND l.order_id = $2`,
        [l.id, orderId]
      )).rows[0]
      if (!line) throw badRequest("That line isn't on this order.")
      const lineSets: string[] = []
      const lp: unknown[] = [l.id]
      if (l.not_coming === true) {
        if (!o.open) throw badRequest('This order has arrived; nothing is still to come.')
        const rest = Math.round((line.qty_ordered - line.received) * 100) / 100
        if (rest <= 0) throw createError({ statusCode: 409, message: `All of ${line.name} has already arrived.` })
        lp.push(rest)
        lineSets.push(`qty_ordered = qty_ordered - $${lp.length}`, `not_coming_qty = not_coming_qty + $${lp.length}`)
        changed.push(`${qtyText(rest)} ${line.uom} of ${line.name} not coming`)
        dropped.push(line.supply_id)
      } else if ('qty_ordered' in l) {
        if (!o.open) throw badRequest("This order has arrived; its quantities can't change.")
        const qty = readNumberField(l, 'qty_ordered', `the quantity for ${line.name}`, { above: 0, max: MAX_QTY, decimals: 2, required: true })!
        if (qty < line.received) throw badRequest(`${line.name}: ${line.received} already arrived, so the quantity can't be less.`)
        lp.push(qty)
        // Coming after all: ordering more again takes it off what wasn't.
        lineSets.push(`qty_ordered = $${lp.length}`, `not_coming_qty = GREATEST(0, not_coming_qty - GREATEST(0, $${lp.length} - qty_ordered))`)
        if (qty !== line.qty_ordered) changed.push(`${line.name} quantity ${qtyText(line.qty_ordered)} → ${qtyText(qty)}`)
      }
      if ('price_paid' in l) {
        const price = readNumberField(l, 'price_paid', `the price for ${line.name}`, { min: 0, max: MAX_PRICE, decimals: 4 })
        lp.push(price)
        lineSets.push(`price_paid = $${lp.length}`)
        if ((price ?? null) !== (line.price_paid ?? null)) changed.push(`${line.name} price paid ${moneyText(line.price_paid)} → ${moneyText(price)}`)
      }
      if (lineSets.length) await db.query(`UPDATE supply_order_lines SET ${lineSets.join(', ')} WHERE id = $1`, lp)
    }
    if (dropped.length && !(await db.query(
      `SELECT 1 FROM supply_order_lines l WHERE l.order_id = $1
         AND (l.qty_ordered > 0 OR EXISTS (SELECT 1 FROM supply_receipts r WHERE r.line_id = l.id AND r.voided_at IS NULL)) LIMIT 1`, [orderId]
    )).rows[0]) throw badRequest('That would leave nothing on this order. Cancel the order instead.')
    // Lowering an open line to what has already arrived can complete the order.
    if (o.open && await completeIfReceived(db, orderId)) changed.push('now received in full')
  }
  if (changed.length) {
    await logSupplyActivity(db, { siteId, actor: user, area: 'order', action: 'edit', entityId: orderId, summary: `Edited ${orderName(o)}: ${changed.join('; ')}` })
  }
  return dropped
}

/**
 * Record a delivery: the day it came (not after today, not before the order) and how much
 * of each line. More than the rest of a line is allowed (vendors over-ship); the order is
 * marked received when every line has arrived in full. The same `request_id` again changes
 * nothing. Each line may say what the page showed as already `received`: if someone else
 * has recorded a delivery since, nothing is saved and the message says so.
 */
export async function receiveOrder(db: Queryable, siteId: string, user: AuthUser, orderId: string, today: string, body: unknown) {
  const o = await lockOrder(db, siteId, orderId)
  const request = requestId((body ?? {}) as Body)
  if (request && (await db.query(
    'SELECT 1 FROM supply_receipts r JOIN supply_order_lines l ON l.id = r.line_id WHERE l.order_id = $1 AND r.request_id = $2 LIMIT 1', [orderId, request]
  )).rows[0]) return
  if (!o.open) throw createError({ statusCode: 409, message: o.closed_on ? 'This order is closed.' : 'This order has already arrived in full.' })
  const b = (body ?? {}) as Body
  const on = dateField(b, 'received_on', 'the date it arrived', true)!
  if (on > today) throw badRequest("The arrival date can't be after today.")
  if (on < o.ordered_on) throw badRequest("It can't have arrived before it was ordered.")
  if (!Array.isArray(b.lines) || !b.lines.length) throw badRequest('Enter how much of each supply arrived.')

  const lineRows = new Map<string, { supply_id: string; name: string; uom: string; received: number }>(
    (await db.query(
      `SELECT l.id, l.supply_id, s.name, s.uom,
              COALESCE((SELECT sum(r.qty) FROM supply_receipts r WHERE r.line_id = l.id AND r.voided_at IS NULL), 0)::float8 AS received
       FROM supply_order_lines l JOIN supplies s ON s.id = l.supply_id WHERE l.order_id = $1`,
      [orderId]
    )).rows.map((r) => [r.id, r])
  )
  const arrived: string[] = []
  for (const raw of b.lines) {
    const l = (raw ?? {}) as Body
    const line = typeof l.line_id === 'string' ? lineRows.get(l.line_id) : undefined
    if (!line) throw badRequest("That line isn't on this order.")
    if (typeof l.received === 'number' && Math.abs(l.received - line.received) > 0.005) {
      throw createError({ statusCode: 409, message: `Someone else recorded a delivery on this order a moment ago (${line.name}: ${qtyText(line.received)} ${line.uom} so far). Check it, then record yours if it's a different one.` })
    }
    const qty = readNumberField(l, 'qty', `the amount of ${line.name}`, { min: 0, max: MAX_QTY, decimals: 2 })
    if (!qty) continue // 0 or empty: none of this one in this delivery
    arrived.push(`${line.name} ${qtyText(qty)} ${line.uom}`)
    await db.query(
      `INSERT INTO supply_receipts (site_id, line_id, supply_id, qty, received_on, received_by, received_by_name, request_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [siteId, l.line_id, line.supply_id, qty, on, user.id, actorName(user), request]
    )
  }
  if (!arrived.length) throw badRequest('Enter how much of at least one supply arrived.')
  const full = await completeIfReceived(db, orderId)
  await logSupplyActivity(db, {
    siteId, actor: user, area: 'order', action: 'receive', entityId: orderId,
    summary: `Recorded a delivery on ${dayLabel(on)} for ${orderName(o)}: ${listText(arrived)} — ${full ? 'received in full' : 'the rest stays open'}`,
  })
}

/**
 * Correct one line of a delivery that was typed wrong: a new amount (0 = it never came)
 * and/or day, with a reason. The wrong entry is voided, not erased, and the right one
 * takes its place — recorded at the same moment as the first, so the stock still knows
 * whether it came before or after that day's count (moved to a later day, it's recorded
 * now: the old moment would put it before that day's count). A received order opens again if it no
 * longer has everything; a closed one stays closed.
 */
export async function correctDelivery(db: Queryable, siteId: string, user: AuthUser, orderId: string, receiptId: string, today: string, body: unknown) {
  const o = await lockOrder(db, siteId, orderId)
  if (!UUID.test(receiptId)) throw createError({ statusCode: 404, message: 'Delivery not found' })
  const r = (await db.query(
    `SELECT r.id, r.line_id, r.supply_id, r.qty::float8 AS qty, r.received_on::text, r.received_by, r.received_by_name, r.created_at, r.voided_at, s.name, s.uom
     FROM supply_receipts r JOIN supply_order_lines l ON l.id = r.line_id JOIN supplies s ON s.id = r.supply_id
     WHERE r.id = $1 AND l.order_id = $2 AND r.site_id = $3`,
    [receiptId, orderId, siteId]
  )).rows[0]
  if (!r) throw createError({ statusCode: 404, message: 'Delivery not found' })
  if (r.voided_at) throw createError({ statusCode: 409, message: 'This delivery was already corrected. Reload to see it.' })
  const b = (body ?? {}) as Body
  const qty = readNumberField(b, 'qty', `the amount of ${r.name}`, { min: 0, max: MAX_QTY, decimals: 2, required: true })!
  const on = 'received_on' in b ? dateField(b, 'received_on', 'the date it arrived', true)! : r.received_on as string
  if (on > today) throw badRequest("The arrival date can't be after today.")
  if (on < o.ordered_on) throw badRequest("It can't have arrived before it was ordered.")
  if (qty === r.qty && on === r.received_on) throw badRequest('Nothing to change: enter the right amount or day.')
  const reason = readTextField(b, 'reason', 'what was wrong', 500, true)

  await db.query(
    'UPDATE supply_receipts SET voided_at = now(), voided_by = $2, voided_by_name = $3, void_reason = $4 WHERE id = $1',
    [r.id, user.id, actorName(user), reason]
  )
  if (qty) {
    await db.query(
      `INSERT INTO supply_receipts (site_id, line_id, supply_id, qty, received_on, received_by, received_by_name, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [siteId, r.line_id, r.supply_id, qty, on, r.received_by, r.received_by_name, on > r.received_on ? new Date() : r.created_at]
    )
  }
  await db.query('UPDATE supply_orders SET received_on = NULL, updated_at = now() WHERE id = $1', [orderId])
  const full = await completeIfReceived(db, orderId)
  const days = on === r.received_on ? '' : `, arrived ${dayLabel(on)} not ${dayLabel(r.received_on)}`
  await logSupplyActivity(db, {
    siteId, actor: user, area: 'order', action: 'edit', entityId: orderId,
    summary: `Corrected the ${dayLabel(r.received_on)} delivery on ${orderName(o)}: ${r.name} ${qtyText(r.qty)} → ${qtyText(qty)} ${r.uom}${days} — "${reason}"${o.received_on && !full ? '. The order is open again' : ''}`,
  })
}

/** Close an open order — cancelled, or the rest won't come — with a reason. Locked after. Returns the supplies that were still to come. */
export async function closeOrder(db: Queryable, siteId: string, user: AuthUser, orderId: string, today: string, body: unknown): Promise<string[]> {
  const o = await lockOrder(db, siteId, orderId)
  if (!o.open) throw createError({ statusCode: 409, message: o.closed_on ? 'This order is already closed.' : 'This order has already arrived in full.' })
  const reason = readTextField((body ?? {}) as Body, 'reason', 'why it is being closed', 500, true)
  await db.query(
    `UPDATE supply_orders SET closed_on = $3, closed_reason = $4, closed_by = $5, closed_by_name = $6, updated_at = now()
     WHERE id = $1 AND site_id = $2`,
    [orderId, siteId, today, reason, user.id, actorName(user)]
  )
  await logSupplyActivity(db, { siteId, actor: user, area: 'order', action: 'close', entityId: orderId, summary: `Closed ${orderName(o)}: "${reason}"` })
  return (await db.query(
    `SELECT l.supply_id FROM supply_order_lines l WHERE l.order_id = $1
       AND COALESCE((SELECT sum(r.qty) FROM supply_receipts r WHERE r.line_id = l.id AND r.voided_at IS NULL), 0) < l.qty_ordered`, [orderId]
  )).rows.map((r) => r.supply_id as string)
}
