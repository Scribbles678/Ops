/**
 * To order (docs/SUPPLIES.md; migration 043; Michael, Oct 25): the weekly count builds
 * the week's orders. Saving a count at or below a supply's min suggests ordering it back
 * up to max, less what's already on order, in whole selling units (utils/supplyMath.ts
 * suggestOrder). Suggestions wait on the Orders tab by vendor; the coordinator can change
 * a quantity (logged, and kept even if the count is corrected), take a line off (and put
 * it back), then place the vendor's order — which becomes an ordinary order
 * (supplyOrders.ts createOrder) and clears the vendor's suggestions. One row per supply:
 * the latest count's. Between counts only a supply that runs out before the next count's order
 * could come is offered (runsOutSoon) and added by a press, marked estimated, and early when it
 * is still above its min. Everything goes into the Supplies change log.
 */
import type { AuthUser } from './authorize'
import { readNumberField, readTextField, badRequest, MAX_QTY, UUID } from './supplies'
import { logSupplyActivity, qtyText } from './supplyLog'
import { createOrder, orderOfRequest } from './supplyOrders'
import { buildOutlook } from './supplyOutlook'
import { countSchedule } from './supplyCounts'
import { orderWeek } from './supplyWeek'
import { suggestOrder, suggestEarly, addWorkingDays, nextWeekdayAfter, orderQtyText, inCount, PLACING_DAYS, type Packaging } from '../../utils/supplyMath'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

const actorName = (u: AuthUser) => u.full_name || u.email

/** What's still to arrive on open orders (placed, not received in full, not closed), per supply. */
export async function onOrderBySupply(db: Queryable, siteId: string, supplyIds: string[]): Promise<Map<string, number>> {
  if (!supplyIds.length) return new Map()
  const rows = (await db.query(
    `SELECT l.supply_id, sum(GREATEST(l.qty_ordered - COALESCE(r.got, 0), 0))::float8 AS qty
     FROM supply_order_lines l
     JOIN supply_orders o ON o.id = l.order_id
     LEFT JOIN (SELECT line_id, sum(qty) AS got FROM supply_receipts WHERE site_id = $1 AND voided_at IS NULL GROUP BY line_id) r ON r.line_id = l.id
     WHERE o.site_id = $1 AND o.received_on IS NULL AND o.closed_on IS NULL AND l.supply_id = ANY($2::uuid[])
     GROUP BY l.supply_id`,
    [siteId, supplyIds]
  )).rows
  return new Map(rows.map((r) => [r.supply_id, r.qty]))
}

/** What has been delivered on top of a count line's amount (utils/supplyMath.ts inCount). */
async function arrivedSince(db: Queryable, siteId: string, countId: string, supplyId: string): Promise<number> {
  const count = (await db.query(
    `SELECT COALESCE(stock_on, first_counted_on)::text AS date, extract(epoch FROM stock_at)::float8 AS at, 0 AS qty
     FROM supply_count_lines WHERE count_id = $1 AND supply_id = $2`, [countId, supplyId]
  )).rows[0]
  if (!count?.date) return 0
  return (await db.query(
    `SELECT received_on::text AS date, extract(epoch FROM created_at)::float8 AS at, qty::float8 AS qty
     FROM supply_receipts WHERE site_id = $1 AND supply_id = $2 AND received_on >= $3 AND voided_at IS NULL`, [siteId, supplyId, count.date]
  )).rows.filter((r: any) => !inCount(r, count)).reduce((t, r) => t + r.qty, 0)
}

const SUPPLY_COLUMNS = `s.id, s.name, s.uom, s.is_active, s.min_qty::float8 AS min_qty, s.max_qty::float8 AS max_qty,
  s.moq::float8 AS moq, s.case_pack::float8 AS case_pack, s.pallet_cases, s.order_unit,
  s.order_unit_size::float8 AS order_unit_size, v.name AS vendor_name`

type SupplyRow = Packaging & { id: string; name: string; is_active: boolean; min_qty: number; max_qty: number; moq: number | null; vendor_name: string }

/** "counted 20, min 24, max 72, 10 on order" */
const basisText = (counted: number, s: SupplyRow, onOrder: number) =>
  `counted ${qtyText(counted)}, min ${qtyText(s.min_qty)}, max ${qtyText(s.max_qty)}${onOrder ? `, ${qtyText(onOrder)} already on order` : ''}`

/**
 * A count line was saved with a new amount: suggest, re-work, or take off the supply's
 * To order line. Called inside the count save's transaction. Returns what the count line
 * now has on To order (in the UofM), or null.
 *
 * - Same count, line changed by hand: the quantity stays; only its basis is updated (the
 *   Orders tab flags it if the count is now above min). Taken off by hand: stays off.
 * - Same count, not touched: follows the corrected count, or comes off if it's no longer
 *   needed.
 * - A newer count replaces a suggestion left from an earlier one, whatever was done to it.
 * - One added from the estimate since the count stays when an old number is only corrected
 *   (`fresh` false); a first count or a recount decides again.
 * - One added early (still above its min) stays early as long as it fits under max.
 *
 * What has arrived since the supply was counted counts as here: until Dec 2026 fixing a
 * typo after the delivery had come suggested the whole order again.
 */
export async function suggestFromCount(
  db: Queryable, siteId: string, user: AuthUser, countId: string, supplyId: string, counted: number | null, fresh: boolean
): Promise<number | null> {
  const s = (await db.query(
    `SELECT ${SUPPLY_COLUMNS} FROM supplies s JOIN supply_vendors v ON v.id = s.vendor_id WHERE s.id = $1 AND s.site_id = $2`,
    [supplyId, siteId]
  )).rows[0] as SupplyRow | undefined
  if (!s) return null
  const row = (await db.query(
    `SELECT id, count_id, qty::float8 AS qty, suggested_qty::float8 AS suggested_qty, adjusted_at, dismissed_at, estimated, early
     FROM supply_order_suggestions WHERE site_id = $1 AND supply_id = $2 FOR UPDATE`,
    [siteId, supplyId]
  )).rows[0]
  if (row?.estimated && !fresh) return row.dismissed_at ? null : row.qty
  const arrived = counted == null ? 0 : await arrivedSince(db, siteId, countId, supplyId)
  const onOrder = Math.round(((await onOrderBySupply(db, siteId, [supplyId])).get(supplyId) ?? 0) * 100 + arrived * 100) / 100
  const needed = counted == null || !s.is_active ? null
    : suggestOrder({ ...s, counted, onOrder, min: s.min_qty, max: s.max_qty, moq: s.moq })
  const early = !needed && counted != null && s.is_active && row?.early && !row.dismissed_at
    ? suggestEarly({ ...s, counted, onOrder, max: s.max_qty, moq: s.moq }) : null
  const sug = needed ?? early
  const log = (action: 'add' | 'edit' | 'delete', summary: string) =>
    logSupplyActivity(db, { siteId, actor: user, area: 'order', action, entityId: supplyId, summary })
  const why = counted == null ? 'its count was cleared'
    : !s.is_active ? 'it is inactive'
    : counted > s.min_qty ? `the count is now ${qtyText(counted)}, above min ${qtyText(s.min_qty)}`
    : `${qtyText(onOrder)} ${arrived ? 'on order or delivered since' : 'already on order'} covers it`

  if (row && row.count_id === countId) {
    if (row.dismissed_at) {
      if (!sug) await db.query('DELETE FROM supply_order_suggestions WHERE id = $1', [row.id])
      else await db.query('UPDATE supply_order_suggestions SET counted_qty = $2, on_order_qty = $3, updated_at = now() WHERE id = $1', [row.id, counted, onOrder])
      return null
    }
    if (row.adjusted_at) {
      await db.query(
        `UPDATE supply_order_suggestions SET counted_qty = $2, on_order_qty = $3, suggested_qty = COALESCE($4, suggested_qty), early = $5, updated_at = now() WHERE id = $1`,
        [row.id, counted, onOrder, sug?.qty ?? null, !!early]
      )
      return row.qty
    }
    if (!sug) {
      await db.query('DELETE FROM supply_order_suggestions WHERE id = $1', [row.id])
      await log('delete', `Took ${s.name} off To order — ${why}`)
      return null
    }
    await db.query(
      `UPDATE supply_order_suggestions SET counted_qty = $2, on_order_qty = $3, suggested_qty = $4, qty = $4, early = $5, updated_at = now() WHERE id = $1`,
      [row.id, counted, onOrder, sug.qty, !!early]
    )
    if (sug.qty !== row.qty) {
      await log('edit', `To order: ${s.name} now ${orderQtyText(sug.qty, s)} from ${s.vendor_name}, was ${orderQtyText(row.qty, s)} — count corrected (${basisText(counted!, s, onOrder)})`)
    }
    return sug.qty
  }

  // No suggestion yet, or one left from an earlier count: this count decides.
  if (!sug) {
    if (row && !row.dismissed_at) {
      await db.query('DELETE FROM supply_order_suggestions WHERE id = $1', [row.id])
      await log('delete', `Took ${s.name} off To order — ${why} on the newer count`)
    } else if (row) {
      await db.query('DELETE FROM supply_order_suggestions WHERE id = $1', [row.id])
    }
    return null
  }
  await db.query(
    `INSERT INTO supply_order_suggestions (site_id, supply_id, count_id, counted_qty, on_order_qty, suggested_qty, qty, early)
     VALUES ($1, $2, $3, $4, $5, $6, $6, $7)
     ON CONFLICT (site_id, supply_id) DO UPDATE SET
       count_id = EXCLUDED.count_id, counted_qty = EXCLUDED.counted_qty, on_order_qty = EXCLUDED.on_order_qty,
       suggested_qty = EXCLUDED.suggested_qty, qty = EXCLUDED.qty,
       estimated = false, early = EXCLUDED.early, adjusted_by = NULL, adjusted_by_name = NULL, adjusted_at = NULL, dismissed_by_name = NULL, dismissed_at = NULL,
       updated_at = now()`,
    [siteId, supplyId, countId, counted, onOrder, sug.qty, !!early]
  )
  await log('add', `To order: ${orderQtyText(sug.qty, s)} of ${s.name} from ${s.vendor_name} (${basisText(counted!, s, onOrder)})`)
  return sug.qty
}

type Outlook = Awaited<ReturnType<typeof buildOutlook>>

/**
 * The To order list: every suggestion for an active supply, by vendor then supply, taken-off ones
 * included (flagged), each with the day it runs out if only what's already on the way comes
 * (`runs_out_on`, the outlook's; null when that can't be told).
 */
export async function listSuggestions(db: Queryable, siteId: string, today: string, outlook?: Outlook) {
  const lines = (await db.query(
    `SELECT g.id, g.supply_id, s.name AS supply_name, s.uom, s.vendor_id, v.name AS vendor_name, v.is_active AS vendor_active,
            v.order_method, v.website, v.account_number, v.contact_email, v.notes AS vendor_notes, s.min_qty::float8 AS min_qty, s.max_qty::float8 AS max_qty, s.moq::float8 AS moq,
            s.case_pack::float8 AS case_pack, s.pallet_cases, s.order_unit, s.order_unit_size::float8 AS order_unit_size,
            s.price::float8 AS price,
            s.vendor_part_number, s.sap_part_number,
            g.counted_qty::float8 AS counted_qty, g.on_order_qty::float8 AS on_order_qty,
            g.suggested_qty::float8 AS suggested_qty, g.qty::float8 AS qty,
            g.estimated, g.early, g.adjusted_by_name, g.adjusted_at, g.dismissed_by_name, g.dismissed_at,
            c.due_date::text AS count_due_date,
            NOT g.early AND (g.counted_qty IS NULL OR g.counted_qty + g.on_order_qty > s.min_qty) AS above_min
     FROM supply_order_suggestions g
     JOIN supplies s ON s.id = g.supply_id
     JOIN supply_vendors v ON v.id = s.vendor_id
     LEFT JOIN supply_counts c ON c.id = g.count_id
     WHERE g.site_id = $1 AND s.is_active
     ORDER BY lower(v.name), lower(s.name)`,
    [siteId]
  )).rows
  if (!lines.length) return []
  const runsOut = new Map((outlook ?? await buildOutlook(db, siteId, today)).supplies.map((s) => [s.id, s.runs_out_on]))
  return lines.map((l) => ({ ...l, runs_out_on: runsOut.get(l.supply_id) ?? null }))
}

/**
 * Supplies that have come down to their min since they were counted, by the estimate, and
 * aren't on To order: what the status list calls Order now that no count has put there.
 */
export async function reachedMin(db: Queryable, siteId: string, today: string, outlook?: Outlook) {
  const onList = new Set((await db.query('SELECT supply_id FROM supply_order_suggestions WHERE site_id = $1', [siteId])).rows.map((r) => r.supply_id as string))
  const { supplies } = outlook ?? await buildOutlook(db, siteId, today)
  return supplies
    .filter((s) => s.on_hand != null && !onList.has(s.id) && Math.round((s.on_hand + s.on_order) * 100) / 100 <= s.min_qty)
    .map((s) => ({ supply_id: s.id, supply_name: s.name, vendor_name: s.vendor_name, uom: s.uom, on_hand: s.on_hand!, on_order: s.on_order, min_qty: s.min_qty }))
}

/**
 * Supplies that run out before an order from the next count could arrive, aren't on To order and
 * have no order that comes too late (that is said already): the one thing that can't wait for the
 * count. Everything else does (Michael, Jan 2 2027). `qty`: what ordering it now would be.
 */
export async function runsOutSoon(db: Queryable, siteId: string, today: string, outlook?: Outlook) {
  const onList = new Set((await db.query('SELECT supply_id FROM supply_order_suggestions WHERE site_id = $1', [siteId])).rows.map((r) => r.supply_id as string))
  const { weekday, days } = await countSchedule(db, siteId)
  const nextCount = nextWeekdayAfter(today, weekday)
  const { supplies } = outlook ?? await buildOutlook(db, siteId, today)
  return supplies.flatMap((s) => {
    if (s.on_hand == null || !s.runs_out_on || s.too_late_order || onList.has(s.id)) return []
    if (s.runs_out_on >= addWorkingDays(nextCount, s.lead_time.days + PLACING_DAYS, days)) return []
    const order = suggestOrder({ ...s, case_pack: null, pallet_cases: null, counted: s.on_hand, onOrder: s.on_order, min: Infinity, max: s.max_qty })
    if (!order) return []
    return [{
      supply_id: s.id, supply_name: s.name, vendor_name: s.vendor_name, uom: s.uom, order_unit: s.order_unit, order_unit_size: s.order_unit_size,
      on_hand: s.on_hand, on_order: s.on_order, min_qty: s.min_qty, runs_out_on: s.runs_out_on, qty: order.qty,
    }]
  }).sort((a, b) => a.runs_out_on.localeCompare(b.runs_out_on) || a.supply_name.localeCompare(b.supply_name))
}

/** Orders already placed that come too late for a supply (the outlook's too_late_order), the first to run out on top, with who to call. */
async function tooLate(db: Queryable, siteId: string, outlook: Outlook) {
  const late = outlook.supplies.filter((s) => s.too_late_order)
  if (!late.length) return []
  const contacts = new Map((await db.query('SELECT id, contact_name, contact_phone FROM supply_vendors WHERE site_id = $1', [siteId])).rows.map((v) => [v.id as string, v]))
  return late
    .map((s) => ({
      supply_id: s.id, supply_name: s.name, vendor_name: s.vendor_name, ...s.too_late_order!, runs_out_on: s.runs_out_on!, out_now: s.on_hand! <= 0,
      contact_name: contacts.get(s.vendor_id)?.contact_name as string | null, contact_phone: contacts.get(s.vendor_id)?.contact_phone as string | null,
    }))
    .sort((a, b) => a.runs_out_on.localeCompare(b.runs_out_on) || a.supply_name.localeCompare(b.supply_name))
}

/** The supply on each open order that runs out first if the order doesn't come, by order id. */
function firstOut(outlook: Outlook) {
  const out = new Map(outlook.supplies.map((s) => [s.id, s.runs_out_no_delivery]))
  return Object.fromEntries(outlook.open_orders.flatMap((o) => {
    const [first] = o.lines.map((l) => ({ supply_name: l.supply_name, runs_out_on: out.get(l.supply_id) ?? null }))
      .filter((l) => l.runs_out_on).sort((a, b) => a.runs_out_on!.localeCompare(b.runs_out_on!))
    return first ? [[o.id, first]] : []
  }))
}

/** The whole Orders tab's advice: To order, where the week's orders stand, what can't wait for the next count, orders that come too late, and what each open order is needed for first. */
export async function toOrderView(db: Queryable, siteId: string, today: string) {
  const outlook = await buildOutlook(db, siteId, today)
  return {
    lines: await listSuggestions(db, siteId, today, outlook),
    week: await orderWeek(db, siteId, today),
    runs_out_soon: await runsOutSoon(db, siteId, today, outlook),
    too_late: await tooLate(db, siteId, outlook),
    first_out: firstOut(outlook),
  }
}

/**
 * Put supplies on To order from the estimate: those asked for that are at or below min, or with
 * `soon` run out before the next count's order could come, and not there already. `why` goes in
 * the change log. Returns how many were added.
 */
export async function suggestFromEstimate(db: Queryable, siteId: string, user: AuthUser, today: string, supplyIds: string[], why: string, soon = false): Promise<number> {
  const outlook = await buildOutlook(db, siteId, today)
  const wanted = new Map([
    ...await reachedMin(db, siteId, today, outlook),
    ...(soon ? await runsOutSoon(db, siteId, today, outlook) : []),
  ].filter((r) => supplyIds.includes(r.supply_id)).map((r) => [r.supply_id, r]))
  if (!wanted.size) return 0
  const rows = (await db.query(
    `SELECT ${SUPPLY_COLUMNS} FROM supplies s JOIN supply_vendors v ON v.id = s.vendor_id WHERE s.site_id = $1 AND s.id = ANY($2::uuid[])`,
    [siteId, [...wanted.keys()]]
  )).rows as SupplyRow[]
  let added = 0
  for (const s of rows) {
    const w = wanted.get(s.id)!
    const sug = suggestOrder({ ...s, counted: w.on_hand, onOrder: w.on_order, min: Infinity, max: s.max_qty, moq: s.moq })
    if (!sug) continue
    const early = sug.position > s.min_qty
    const r = await db.query(
      `INSERT INTO supply_order_suggestions (site_id, supply_id, counted_qty, on_order_qty, suggested_qty, qty, estimated, early)
       VALUES ($1, $2, $3, $4, $5, $5, true, $6) ON CONFLICT (site_id, supply_id) DO NOTHING`,
      [siteId, s.id, w.on_hand, w.on_order, sug.qty, early]
    )
    if (!r.rowCount) continue
    added++
    await logSupplyActivity(db, {
      siteId, actor: user, area: 'order', action: 'add', entityId: s.id,
      summary: `To order: ${orderQtyText(sug.qty, s)} of ${s.name} from ${s.vendor_name} — ${why} (estimated ${qtyText(w.on_hand)}, min ${qtyText(s.min_qty)}, max ${qtyText(s.max_qty)}${w.on_order ? `, ${qtyText(w.on_order)} already on order` : ''})`,
    })
  }
  return added
}

async function lockSuggestion(db: Queryable, siteId: string, id: string) {
  if (!UUID.test(id)) throw createError({ statusCode: 404, message: 'Not on To order' })
  const row = (await db.query(
    `SELECT g.id, g.supply_id, g.qty::float8 AS qty, g.suggested_qty::float8 AS suggested_qty, g.adjusted_at, g.dismissed_at,
            ${SUPPLY_COLUMNS}
     FROM supply_order_suggestions g JOIN supplies s ON s.id = g.supply_id JOIN supply_vendors v ON v.id = s.vendor_id
     WHERE g.id = $1 AND g.site_id = $2 FOR UPDATE OF g`,
    [id, siteId]
  )).rows[0]
  if (!row) throw createError({ statusCode: 404, message: "That supply isn't on To order any more." })
  // SUPPLY_COLUMNS' s.id would shadow g.id; keep the suggestion's.
  return { ...row, id } as SupplyRow & { id: string; supply_id: string; qty: number; suggested_qty: number; adjusted_at: string | null; dismissed_at: string | null }
}

/**
 * Change a To order line: `qty` (in the UofM; the page converts from cases or pallets) —
 * logged with the suggestion it replaces, and kept if the count is corrected; setting it
 * back to the suggestion makes it the suggestion again — or `dismissed` true / false to
 * take it off or put it back.
 */
export async function updateSuggestion(db: Queryable, siteId: string, user: AuthUser, id: string, body: unknown) {
  const g = await lockSuggestion(db, siteId, id)
  const b = (body ?? {}) as Record<string, unknown>
  const log = (action: 'edit' | 'delete', summary: string) =>
    logSupplyActivity(db, { siteId, actor: user, area: 'order', action, entityId: g.supply_id, summary })

  if ('dismissed' in b) {
    if (typeof b.dismissed !== 'boolean') throw badRequest('dismissed must be true or false.')
    if (b.dismissed && !g.dismissed_at) {
      await db.query(`UPDATE supply_order_suggestions SET dismissed_at = now(), dismissed_by_name = $2, updated_at = now() WHERE id = $1`, [id, actorName(user)])
      await log('delete', `Took ${g.name} off To order by hand (it was ${orderQtyText(g.qty, g)} from ${g.vendor_name})`)
    } else if (!b.dismissed && g.dismissed_at) {
      await db.query(`UPDATE supply_order_suggestions SET dismissed_at = NULL, dismissed_by_name = NULL, updated_at = now() WHERE id = $1`, [id])
      await log('edit', `Put ${g.name} back on To order: ${orderQtyText(g.qty, g)} from ${g.vendor_name}`)
    }
    return
  }
  if (!('qty' in b)) throw badRequest('Nothing to change.')
  if (g.dismissed_at) throw badRequest(`${g.name} is off To order. Put it back first.`)
  const qty = readNumberField(b, 'qty', `the quantity of ${g.name}`, { above: 0, max: MAX_QTY, decimals: 2, required: true })!
  if (qty === g.qty) return
  const backToSuggested = qty === g.suggested_qty
  await db.query(
    `UPDATE supply_order_suggestions
     SET qty = $2, adjusted_by = $3, adjusted_by_name = $4, adjusted_at = CASE WHEN $5 THEN NULL ELSE now() END, updated_at = now()
     WHERE id = $1`,
    [id, qty, backToSuggested ? null : user.id, backToSuggested ? null : actorName(user), backToSuggested]
  )
  await log('edit', `Changed To order for ${g.name} (${g.vendor_name}) from ${orderQtyText(g.qty, g)} to ${orderQtyText(qty, g)}`
    + (backToSuggested ? ' — back to the suggestion' : ` — the count suggested ${orderQtyText(g.suggested_qty, g)}`))
}

/**
 * Place a vendor's To order: its lines (not those taken off) become one ordinary order,
 * dated today, with an optional PO number and the day it's expected (`confirmed_arrival`);
 * then the vendor's suggestions are cleared.
 * `expected` is what the page showed ({ suggestion id: quantity }): if anything differs —
 * a box that hadn't saved, someone else's change — nothing is ordered and the message
 * says so. Returns the order's id.
 */
export async function placeSuggestions(db: Queryable, siteId: string, user: AuthUser, today: string, body: unknown): Promise<string> {
  const b = (body ?? {}) as Record<string, unknown>
  // The same press again, after a lost reply: the order it made.
  const made = await orderOfRequest(db, siteId, b)
  if (made) return made
  if (typeof b.vendor_id !== 'string' || !UUID.test(b.vendor_id)) throw badRequest('Pick a vendor.')
  const po = readTextField(b, 'po_number', 'the PO number', 80)
  const lines = (await db.query(
    `SELECT g.id, g.supply_id, g.qty::float8 AS qty
     FROM supply_order_suggestions g JOIN supplies s ON s.id = g.supply_id
     WHERE g.site_id = $1 AND s.vendor_id = $2 AND s.is_active AND g.dismissed_at IS NULL
     FOR UPDATE OF g`,
    [siteId, b.vendor_id]
  )).rows
  if (!lines.length) throw createError({ statusCode: 409, message: 'Nothing from this vendor is on To order any more. Reload to see the list.' })
  if (b.expected && typeof b.expected === 'object') {
    const seen = b.expected as Record<string, unknown>
    if (Object.keys(seen).length !== lines.length || lines.some((l) => seen[l.id] !== l.qty)) {
      throw createError({ statusCode: 409, message: 'To order has changed since you looked. Nothing was ordered: check the quantities and place it again.' })
    }
  }
  const orderId = await createOrder(db, siteId, user, today, {
    vendor_id: b.vendor_id, ordered_on: today, confirmed_arrival: b.confirmed_arrival, po_number: po, request_id: b.request_id,
    lines: lines.map((l) => ({ supply_id: l.supply_id, qty_ordered: l.qty })),
  }, { fromToOrder: true })
  // Lines taken off for this vendor are done with too.
  await db.query(
    `DELETE FROM supply_order_suggestions g USING supplies s
     WHERE g.site_id = $1 AND s.id = g.supply_id AND s.vendor_id = $2`,
    [siteId, b.vendor_id]
  )
  return orderId
}
