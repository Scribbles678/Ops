/**
 * Supplies → Reports (docs/SUPPLIES.md phase 5): the four essentials Michael approved,
 * month by month for a year, from the section's own records.
 *
 *   1. Ran out / below min — from each supply's estimated level day by day
 *      (utils/supplyMath.ts levelHistory: counts, deliveries, planning usage): working days
 *      at zero and below min, and which supplies. Supplies with no daily usage can't be
 *      estimated between counts, so for them only a count that found zero or below min counts.
 *   2. Weekly counts on time — each count due in the month: on time, late (and how many
 *      lines were counted after the due day), in progress, or missed (no count that week).
 *   3. Deliveries on time, by vendor — orders received in full that month against their
 *      confirmed ETA (the last one, and the first), how many had the ETA moved, and how
 *      many arrived with no ETA ever given.
 *   4. Spend — what arrived × the price paid, by vendor and by category, and the year's
 *      price increases (supply_changes, field price).
 */
import { countSchedule } from './supplyCounts'
import { addDaysISO, levelHistory, isSupplyWorkingDay, weekStart, monthGrid, WEEKDAY_NAMES } from '../../utils/supplyMath'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const round2 = (n: number) => Math.round(n * 100) / 100

export async function supplyReports(db: Queryable, siteId: string, today: string, year: number) {
  const { weekday, workDays } = await countSchedule(db, siteId)
  const yearStart = `${year}-01-01`
  const yearEnd = `${year}-12-31`
  const until = today < yearEnd ? today : yearEnd
  const lastMonth = until < yearStart ? 0 : Number(until.slice(5, 7))
  const months = Array.from({ length: lastMonth }, (_, i) => ({ key: `${year}-${String(i + 1).padStart(2, '0')}`, label: MONTHS[i]! }))
  const monthOf = (d: string) => d.slice(0, 7)

  // ---- 1. Ran out / below min ---------------------------------------------------------
  const supplies = (await db.query(
    `SELECT s.id, s.name, s.min_qty::float8 AS min_qty, s.daily_usage::float8 AS daily_usage
     FROM supplies s WHERE s.site_id = $1`, [siteId]
  )).rows
  const countRows = (await db.query(
    `SELECT l.supply_id, COALESCE(l.first_counted_on, c.count_date)::text AS date, l.counted_qty::float8 AS qty
     FROM supply_count_lines l JOIN supply_counts c ON c.id = l.count_id
     WHERE l.site_id = $1 AND l.counted_qty IS NOT NULL AND COALESCE(l.first_counted_on, c.count_date) <= $2`,
    [siteId, until]
  )).rows
  const receiptRows = (await db.query(
    `SELECT supply_id, received_on::text AS date, qty::float8 AS qty FROM supply_receipts WHERE site_id = $1 AND received_on <= $2`,
    [siteId, until]
  )).rows
  const stock = months.map((m) => ({ month: m.key, label: m.label, ran_out: [] as { name: string; days: number }[], below_min: [] as { name: string; days: number }[] }))
  for (const s of supplies) {
    const counts = countRows.filter((c) => c.supply_id === s.id)
    if (!counts.length) continue
    if (s.daily_usage != null) {
      const levels = levelHistory({
        from: yearStart, to: until, counts, receipts: receiptRows.filter((r) => r.supply_id === s.id), dailyUsage: s.daily_usage, workDays,
      })
      for (const row of stock) {
        const inMonth = levels.filter((l) => monthOf(l.date) === row.month && isSupplyWorkingDay(l.date, workDays))
        const zero = inMonth.filter((l) => l.level <= 0).length
        const below = inMonth.filter((l) => l.level < s.min_qty).length
        if (zero) row.ran_out.push({ name: s.name, days: zero })
        if (below) row.below_min.push({ name: s.name, days: below })
      }
    } else {
      for (const c of counts.filter((x) => x.date >= yearStart)) {
        const row = stock.find((r) => r.month === monthOf(c.date))
        if (!row) continue
        if (c.qty <= 0 && !row.ran_out.some((x) => x.name === s.name)) row.ran_out.push({ name: s.name, days: 0 })
        if (c.qty < s.min_qty && !row.below_min.some((x) => x.name === s.name)) row.below_min.push({ name: s.name, days: 0 })
      }
    }
  }
  for (const row of stock) {
    row.ran_out.sort((a, b) => b.days - a.days)
    row.below_min.sort((a, b) => b.days - a.days)
  }

  // ---- 2. Weekly counts on time ---------------------------------------------------------
  const counts = (await db.query(
    `SELECT c.id, c.due_date::text, c.finished_on::text, c.finished_at,
            count(*) FILTER (WHERE l.first_counted_on > c.due_date)::int AS late_lines
     FROM supply_counts c LEFT JOIN supply_count_lines l ON l.count_id = c.id
     WHERE c.site_id = $1 AND c.due_date BETWEEN $2::date - 7 AND $3
     GROUP BY c.id ORDER BY c.due_date`,
    [siteId, yearStart, yearEnd]
  )).rows
  const firstDue = (await db.query('SELECT min(due_date)::text AS d FROM supply_counts WHERE site_id = $1', [siteId])).rows[0]?.d as string | null
  const countsByMonth = months.map((m) => {
    const grid = monthGrid(m.key)
    const mine = counts.filter((c) => monthOf(c.due_date) === m.key)
    const missed: string[] = []
    for (let monday = grid.start; monday <= grid.end; monday = addDaysISO(monday, 7)) {
      const due = addDaysISO(monday, (weekday + 6) % 7)
      if (monthOf(due) !== m.key || due >= today || !firstDue || due < firstDue) continue
      if (!counts.some((c) => weekStart(c.due_date) === monday)) missed.push(due)
    }
    const done = mine.filter((c) => c.finished_at)
    return {
      month: m.key,
      label: m.label,
      due: mine.length + missed.length,
      on_time: done.filter((c) => c.finished_on <= c.due_date).length,
      late: done.filter((c) => c.finished_on > c.due_date).map((c) => ({ due_date: c.due_date, finished_on: c.finished_on, late_lines: c.late_lines })),
      in_progress: mine.filter((c) => !c.finished_at).length,
      missed,
    }
  })

  // ---- 3. Deliveries on time, by vendor ---------------------------------------------------
  const delivered = (await db.query(
    `SELECT o.id, v.name AS vendor, o.received_on::text, o.confirmed_arrival::text AS eta,
            (SELECT new_date::text FROM supply_order_date_changes d WHERE d.order_id = o.id AND d.old_date IS NULL ORDER BY changed_at LIMIT 1) AS first_eta,
            (SELECT count(*) FROM supply_order_date_changes d WHERE d.order_id = o.id AND d.old_date IS NOT NULL)::int AS moves
     FROM supply_orders o JOIN supply_vendors v ON v.id = o.vendor_id
     WHERE o.site_id = $1 AND o.received_on BETWEEN $2 AND $3`,
    [siteId, yearStart, until]
  )).rows
  const tally = (rows: any[]) => ({
    received: rows.length,
    on_time: rows.filter((r) => r.eta && r.received_on <= r.eta).length,
    late: rows.filter((r) => r.eta && r.received_on > r.eta).length,
    on_time_first_eta: rows.filter((r) => r.first_eta && r.received_on <= r.first_eta).length,
    moved: rows.filter((r) => r.moves > 0).length,
    no_eta: rows.filter((r) => !r.eta).length,
  })
  const vendorNames = [...new Set(delivered.map((r) => r.vendor as string))].sort((a, b) => a.localeCompare(b))
  const deliveries = {
    by_vendor: vendorNames.map((name) => ({ vendor: name, ...tally(delivered.filter((r) => r.vendor === name)) })),
    by_month: months.map((m) => ({ month: m.key, label: m.label, ...tally(delivered.filter((r) => monthOf(r.received_on) === m.key)) })),
    total: tally(delivered),
  }

  // ---- 4. Spend ------------------------------------------------------------------------------
  const spendRows = (await db.query(
    `SELECT r.received_on::text AS date, v.name AS vendor, COALESCE(s.category, 'No category') AS category,
            r.qty::float8 AS qty, l.price_paid::float8 AS price
     FROM supply_receipts r
     JOIN supply_order_lines l ON l.id = r.line_id
     JOIN supply_orders o ON o.id = l.order_id
     JOIN supply_vendors v ON v.id = o.vendor_id
     JOIN supplies s ON s.id = r.supply_id
     WHERE r.site_id = $1 AND r.received_on BETWEEN $2 AND $3`,
    [siteId, yearStart, until]
  )).rows
  const group = (key: 'vendor' | 'category') => {
    const names = [...new Set(spendRows.map((r) => r[key] as string))].sort((a, b) => a.localeCompare(b))
    return names.map((name) => {
      const mine = spendRows.filter((r) => r[key] === name)
      const by = months.map((m) => round2(mine.filter((r) => monthOf(r.date) === m.key && r.price != null).reduce((t, r) => t + r.qty * r.price, 0)))
      return { name, months: by, total: round2(by.reduce((t, x) => t + x, 0)), unpriced: mine.filter((r) => r.price == null).length }
    }).sort((a, b) => b.total - a.total)
  }
  const monthTotals = months.map((m) => round2(spendRows.filter((r) => monthOf(r.date) === m.key && r.price != null).reduce((t, r) => t + r.qty * r.price, 0)))
  const increases = (await db.query(
    `SELECT s.name AS supply, v.name AS vendor, c.old_value::numeric::float8 AS old_price, c.new_value::numeric::float8 AS new_price,
            c.changed_at, c.changed_by_name
     FROM supply_changes c JOIN supplies s ON s.id = c.supply_id JOIN supply_vendors v ON v.id = s.vendor_id
     WHERE c.site_id = $1 AND c.field = 'price' AND c.old_value IS NOT NULL AND c.new_value IS NOT NULL
       AND c.new_value::numeric > c.old_value::numeric AND c.changed_at >= $2::date AND c.changed_at < ($3::date + 1)
     ORDER BY c.changed_at DESC`,
    [siteId, yearStart, until]
  )).rows

  const years = (await db.query(
    `SELECT DISTINCT extract(year FROM d)::int AS y FROM (
       SELECT due_date AS d FROM supply_counts WHERE site_id = $1
       UNION ALL SELECT ordered_on FROM supply_orders WHERE site_id = $1) x ORDER BY 1 DESC`,
    [siteId]
  )).rows.map((r) => r.y as number)

  return {
    year,
    years: years.length ? [...new Set([Number(today.slice(0, 4)), ...years])].sort((a, b) => b - a) : [Number(today.slice(0, 4))],
    today,
    count_day: WEEKDAY_NAMES[weekday],
    months,
    stock,
    counts: countsByMonth,
    deliveries,
    spend: {
      by_vendor: group('vendor'),
      by_category: group('category'),
      month_totals: monthTotals,
      total: round2(monthTotals.reduce((t, x) => t + x, 0)),
      unpriced: spendRows.filter((r) => r.price == null).length,
      increases: increases.map((i) => ({
        ...i,
        pct: i.old_price > 0 ? Math.round(((i.new_price - i.old_price) / i.old_price) * 1000) / 10 : null,
      })),
    },
  }
}
