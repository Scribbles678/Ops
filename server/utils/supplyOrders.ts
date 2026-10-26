/**
 * Orders and receiving (docs/SUPPLIES.md, phase 4; migration 032). An order goes to one
 * vendor; each line keeps the price paid. Deliveries are recorded as receipts, line by
 * line and dated, so a partial delivery leaves the rest open. Every change to the
 * ETA the vendor confirmed is kept. An order is never deleted: one that won't arrive (or
 * not in full) is CLOSED with a reason. Every action goes into the Supplies change log.
 */
import type { AuthUser } from './authorize'
import { readNumberField, readTextField, badRequest, MAX_QTY, MAX_PRICE, UUID } from './supplies'
import { isCalendarDate } from '../../utils/localDate'
import { dayLabel } from '../../utils/supplyMath'
import { logSupplyActivity, orderName, dateText, qtyText, moneyText, listText } from './supplyLog'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

const actorName = (u: AuthUser) => u.full_name || u.email
type Body = Record<string, unknown>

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

/** How far an order has got. */
export type OrderStatus = 'open' | 'partial' | 'received' | 'closed'

/**
 * The site's orders: every one still open, plus those received or closed in the last
 * year, newest first — each with its lines (ordered, received, price paid), its
 * arrival-date changes, and whether it's overdue (confirmed date passed, not all here).
 */
export async function listOrders(db: Queryable, siteId: string, today: string, id?: string, onlyIds?: string[]) {
  // One order by id, the given ids (the calendar's month), or the usual list.
  const orders = (await db.query(
    `SELECT o.id, o.vendor_id, v.name AS vendor_name, o.ordered_on::text, o.po_number,
            o.confirmed_arrival::text, o.notes, o.received_on::text, o.closed_on::text, o.closed_reason,
            o.closed_by_name, o.created_by_name, o.created_at
     FROM supply_orders o JOIN supply_vendors v ON v.id = o.vendor_id
     WHERE o.site_id = $1 AND ($2::uuid IS NULL OR o.id = $2::uuid) AND ($4::uuid[] IS NULL OR o.id = ANY($4::uuid[]))
       AND (($2::uuid IS NOT NULL) OR ($4::uuid[] IS NOT NULL) OR (o.received_on IS NULL AND o.closed_on IS NULL) OR o.ordered_on >= ($3::date - 365))
     ORDER BY o.ordered_on DESC, o.created_at DESC`,
    [siteId, id ?? null, today, onlyIds ?? null]
  )).rows
  if (!orders.length) return []
  const ids = orders.map((o) => o.id)
  const lines = (await db.query(
    `SELECT l.id, l.order_id, l.supply_id, s.name AS supply_name, s.uom,
            l.qty_ordered::float8 AS qty_ordered, l.price_paid::float8 AS price_paid,
            COALESCE((SELECT sum(r.qty) FROM supply_receipts r WHERE r.line_id = l.id), 0)::float8 AS qty_received
     FROM supply_order_lines l JOIN supplies s ON s.id = l.supply_id
     WHERE l.order_id = ANY($1::uuid[]) ORDER BY lower(s.name)`,
    [ids]
  )).rows
  const changes = (await db.query(
    `SELECT order_id, old_date::text, new_date::text, changed_by_name, changed_at
     FROM supply_order_date_changes WHERE order_id = ANY($1::uuid[]) ORDER BY changed_at`,
    [ids]
  )).rows
  return orders.map((o) => {
    const mine = lines.filter((l) => l.order_id === o.id)
    const anyReceived = mine.some((l) => l.qty_received > 0)
    const status: OrderStatus = o.closed_on ? 'closed' : o.received_on ? 'received' : anyReceived ? 'partial' : 'open'
    const isOpen = status === 'open' || status === 'partial'
    return {
      ...o,
      status,
      overdue: isOpen && o.confirmed_arrival != null && o.confirmed_arrival < today,
      lines: mine,
      date_changes: changes.filter((c) => c.order_id === o.id),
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
    `SELECT o.id, o.ordered_on::text, o.confirmed_arrival::text, o.received_on, o.closed_on, o.po_number, o.notes,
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
 * Mark the order received once every line has arrived in full: on `on` (the delivery
 * that completed it), or, with null, the date of its last delivery.
 */
async function completeIfReceived(db: Queryable, orderId: string, on: string | null): Promise<boolean> {
  const r = await db.query(
    `UPDATE supply_orders o
     SET received_on = COALESCE($2::date, (SELECT max(r.received_on) FROM supply_receipts r
                                            JOIN supply_order_lines l ON l.id = r.line_id WHERE l.order_id = o.id)),
         updated_at = now()
     WHERE o.id = $1 AND o.received_on IS NULL AND o.closed_on IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM supply_order_lines l
         WHERE l.order_id = o.id
           AND COALESCE((SELECT sum(r.qty) FROM supply_receipts r WHERE r.line_id = l.id), 0) < l.qty_ordered)`,
    [orderId, on]
  )
  return !!r.rowCount
}

/**
 * Place an order: a vendor, the day it was placed (today or earlier), optional PO number,
 * confirmed ETA and notes, and lines for that vendor's active supplies — each with a
 * quantity and the price paid (the supply's current price unless one is given). A
 * confirmed ETA given now is the first entry in the order's date history. Its supplies
 * come off To order (supplySuggestions.ts), so nothing is ordered twice; `fromToOrder`
 * when this is To order being placed.
 */
export async function createOrder(
  db: Queryable, siteId: string, user: AuthUser, today: string, body: unknown, opts: { fromToOrder?: boolean } = {}
): Promise<string> {
  const b = (body ?? {}) as Body
  if (typeof b.vendor_id !== 'string' || !UUID.test(b.vendor_id)) throw badRequest('Pick a vendor.')
  const vendor = (await db.query(
    'SELECT name, is_active FROM supply_vendors WHERE id = $1 AND site_id = $2', [b.vendor_id, siteId]
  )).rows[0]
  if (!vendor) throw badRequest("That vendor isn't one of this site's vendors.")
  if (!vendor.is_active) throw badRequest('That vendor is inactive. Reactivate it to order from it.')

  const orderedOn = dateField(b, 'ordered_on', 'the order date', true)!
  if (orderedOn > today) throw badRequest("The order date can't be after today.")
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
    `INSERT INTO supply_orders (site_id, vendor_id, ordered_on, po_number, confirmed_arrival, notes, created_by, created_by_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [siteId, b.vendor_id, orderedOn, po, arrival, notes, user.id, actorName(user)]
  )).rows[0].id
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
 * Change an order: PO number, confirmed ETA (each change kept), notes, and a line's
 * quantity or price paid. A received order can still have its prices corrected
 * to the invoice; a closed one is locked.
 */
export async function updateOrder(db: Queryable, siteId: string, user: AuthUser, orderId: string, body: unknown) {
  const o = await lockOrder(db, siteId, orderId)
  if (o.closed_on) throw createError({ statusCode: 409, message: 'This order is closed, so it can no longer be changed.' })
  const b = (body ?? {}) as Body
  const sets: string[] = []
  const params: unknown[] = [orderId, siteId]
  const set = (col: string, v: unknown) => { params.push(v); sets.push(`${col} = $${params.length}`) }
  // What changed, for the change log.
  const changed: string[] = []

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
        `SELECT l.qty_ordered::float8 AS qty_ordered, l.price_paid::float8 AS price_paid, s.name,
                COALESCE((SELECT sum(r.qty) FROM supply_receipts r WHERE r.line_id = l.id), 0)::float8 AS received
         FROM supply_order_lines l JOIN supplies s ON s.id = l.supply_id
         WHERE l.id = $1 AND l.order_id = $2`,
        [l.id, orderId]
      )).rows[0]
      if (!line) throw badRequest("That line isn't on this order.")
      const lineSets: string[] = []
      const lp: unknown[] = [l.id]
      if ('qty_ordered' in l) {
        if (!o.open) throw badRequest("This order has arrived; its quantities can't change.")
        const qty = readNumberField(l, 'qty_ordered', `the quantity for ${line.name}`, { above: 0, max: MAX_QTY, decimals: 2, required: true })!
        if (qty < line.received) throw badRequest(`${line.name}: ${line.received} already arrived, so the quantity can't be less.`)
        lp.push(qty)
        lineSets.push(`qty_ordered = $${lp.length}`)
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
    // Lowering an open line to what has already arrived can complete the order.
    if (o.open && await completeIfReceived(db, orderId, null)) changed.push('now received in full')
  }
  if (changed.length) {
    await logSupplyActivity(db, { siteId, actor: user, area: 'order', action: 'edit', entityId: orderId, summary: `Edited ${orderName(o)}: ${changed.join('; ')}` })
  }
}

/**
 * Record a delivery: the day it came (not after today, not before the order) and how much
 * of each line. More than the rest of a line is allowed (vendors over-ship); the order is
 * marked received when every line has arrived in full.
 */
export async function receiveOrder(db: Queryable, siteId: string, user: AuthUser, orderId: string, today: string, body: unknown) {
  const o = await lockOrder(db, siteId, orderId)
  if (!o.open) throw createError({ statusCode: 409, message: o.closed_on ? 'This order is closed.' : 'This order has already arrived in full.' })
  const b = (body ?? {}) as Body
  const on = dateField(b, 'received_on', 'the date it arrived', true)!
  if (on > today) throw badRequest("The arrival date can't be after today.")
  if (on < o.ordered_on) throw badRequest("It can't have arrived before it was ordered.")
  if (!Array.isArray(b.lines) || !b.lines.length) throw badRequest('Enter how much of each supply arrived.')

  const lineRows = new Map<string, { supply_id: string; name: string; uom: string }>(
    (await db.query(
      `SELECT l.id, l.supply_id, s.name, s.uom FROM supply_order_lines l JOIN supplies s ON s.id = l.supply_id WHERE l.order_id = $1`,
      [orderId]
    )).rows.map((r) => [r.id, { supply_id: r.supply_id, name: r.name, uom: r.uom }])
  )
  const arrived: string[] = []
  for (const raw of b.lines) {
    const l = (raw ?? {}) as Body
    const line = typeof l.line_id === 'string' ? lineRows.get(l.line_id) : undefined
    if (!line) throw badRequest("That line isn't on this order.")
    const qty = readNumberField(l, 'qty', `the amount of ${line.name}`, { min: 0, max: MAX_QTY, decimals: 2 })
    if (!qty) continue // 0 or empty: none of this one in this delivery
    arrived.push(`${line.name} ${qtyText(qty)} ${line.uom}`)
    await db.query(
      `INSERT INTO supply_receipts (site_id, line_id, supply_id, qty, received_on, received_by, received_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [siteId, l.line_id, line.supply_id, qty, on, user.id, actorName(user)]
    )
  }
  if (!arrived.length) throw badRequest('Enter how much of at least one supply arrived.')
  const full = await completeIfReceived(db, orderId, on)
  await logSupplyActivity(db, {
    siteId, actor: user, area: 'order', action: 'receive', entityId: orderId,
    summary: `Recorded a delivery on ${dayLabel(on)} for ${orderName(o)}: ${listText(arrived)} — ${full ? 'received in full' : 'the rest stays open'}`,
  })
}

/** Close an open order — cancelled, or the rest won't come — with a reason. Locked after. */
export async function closeOrder(db: Queryable, siteId: string, user: AuthUser, orderId: string, today: string, body: unknown) {
  const o = await lockOrder(db, siteId, orderId)
  if (!o.open) throw createError({ statusCode: 409, message: o.closed_on ? 'This order is already closed.' : 'This order has already arrived in full.' })
  const reason = readTextField((body ?? {}) as Body, 'reason', 'why it is being closed', 500, true)
  await db.query(
    `UPDATE supply_orders SET closed_on = $3, closed_reason = $4, closed_by = $5, closed_by_name = $6, updated_at = now()
     WHERE id = $1 AND site_id = $2`,
    [orderId, siteId, today, reason, user.id, actorName(user)]
  )
  await logSupplyActivity(db, { siteId, actor: user, area: 'order', action: 'close', entityId: orderId, summary: `Closed ${orderName(o)}: "${reason}"` })
}
