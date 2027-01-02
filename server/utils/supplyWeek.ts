/**
 * Where this week's orders stand (docs/SUPPLIES.md → Orders): the latest count, and for each
 * vendor it put on To order whether the order has been placed. The coordinator buys on the
 * vendors' websites and in Ariba, where nobody else can look, so this is what supervisors and
 * managers go by. The line on the Overview and on To order both read it (utils/supplyStatus.ts
 * weekText), so they can't disagree.
 */
import { countWeek } from './supplyCounts'
import { listOrders } from './supplyOrders'
import { addWorkingDays, countOnTimeUntil } from '../../utils/supplyMath'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

/** Working days after the count that a vendor still waiting for its order reads "Not ordered yet". */
const ORDER_WITHIN_DAYS = 2

export async function orderWeek(db: Queryable, siteId: string, today: string) {
  const { latest, count, due, days } = await countWeek(db, siteId, today)
  const waiting = (await db.query(
    `SELECT DISTINCT s.vendor_id FROM supply_order_suggestions g JOIN supplies s ON s.id = g.supply_id
     WHERE g.site_id = $1 AND s.is_active AND g.dismissed_at IS NULL`, [siteId]
  )).rows.map((r) => r.vendor_id as string)
  if (!latest) return { count: null, due, orders: [], vendors: waiting.length, ordered: 0, overdue: false }

  const info = (await db.query(
    `SELECT c.finished_by_name, (SELECT count(*)::int FROM supply_count_lines l WHERE l.count_id = c.id AND l.counted_qty IS NULL) AS left
     FROM supply_counts c WHERE c.id = $1`, [latest.id]
  )).rows[0]
  // Placed since that count began, by hand too; a canceled one isn't placed.
  const ids = (await db.query(
    'SELECT id FROM supply_orders WHERE site_id = $1 AND ordered_on >= $2 AND closed_on IS NULL', [siteId, latest.count_date]
  )).rows.map((r) => r.id as string)
  const orders = ids.length ? await listOrders(db, siteId, today, { ids }) : []
  const placed = new Set(orders.map((o) => o.vendor_id as string))
  return {
    count: {
      finished_on: latest.finished_on as string | null,
      finished_by_name: info.finished_by_name as string | null,
      left: info.left as number,
      /** False once the next count is due and hasn't been started. */
      current: !!count,
    },
    due,
    orders,
    vendors: new Set([...waiting, ...placed]).size,
    /** Vendors ordered from with nothing left waiting. */
    ordered: [...placed].filter((v) => !waiting.includes(v)).length,
    /** What still waits has waited too long. */
    overdue: today >= addWorkingDays(latest.finished_on ?? countOnTimeUntil(latest.due_date, days), ORDER_WITHIN_DAYS, days),
  }
}
