/**
 * The weekly count (docs/SUPPLIES.md; migrations 032 and 034). One count per site per
 * due date (the site's count day, which a Supervisor sets); a line per active supply,
 * with what was expected — as of the day it is counted — and what was counted. There is no Start and no Finish step: the
 * first number starts the week's count, and it is COMPLETE once every line is counted. It
 * stays correctable until the next count starts, which locks it as it is: complete, or
 * with supplies never counted. `finished_on` is the day it was complete, null if it never
 * was; `finished_at` only says it is no longer the one under way. Every start, save and completion goes into the
 * Supplies change log. The arithmetic is utils/supplyMath.ts; this file is the reads
 * and writes.
 */
import type { AuthUser } from './authorize'
import { readNumberField, readTextField, badRequest, MAX_QTY, UUID } from './supplies'
import { logSupplyActivity, qtyText, listText } from './supplyLog'
import { suggestFromCount } from './supplySuggestions'
import {
  countDueDate, countOnTimeUntil, isCountOver, expectedOnHand, isFarOff, dayLabel, nextWeekdayAfter, firstWeekdayOnOrAfter,
  addDaysISO, WEEKDAY_NAMES, COUNT_WEEKDAY, DEFAULT_WORK_DAYS, BAR_WEEKS, DEFAULT_BAR_WEEKS, weeksText, type SiteDays, type StockCount, type StockReceipt,
} from '../../utils/supplyMath'
import { isCalendarDate } from '../../utils/localDate'
import { teamTimeZone } from './teamTime'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

const actorName = (u: AuthUser) => u.full_name || u.email

export interface CountSummary {
  id: string
  due_date: string
  count_date: string
  started_by_name: string | null
  started_at: string
  finished_by_name: string | null
  finished_at: string | null
  finished_on: string | null
  late_reason: string | null
  /** The last day it was still on time: the due day, or the next working day when the site was closed (countOnTimeUntil). */
  on_time_until: string
  lines: number
  counted: number
  /** Lines far from what was expected (utils/supplyMath.ts isFarOff). */
  off: number
}

// ---- The site's count day and working days (Supplies → Settings) ---------------------------

/**
 * The site's count weekday, the first due date on it after a change, and the days the
 * site works: its weekdays (migration 039) less its closed days (045). Usage happens on
 * those only. And what one bar of the battery on Stock stands for (046).
 */
export async function countSchedule(db: Queryable, siteId: string): Promise<{ weekday: number; from: string | null; days: SiteDays; weeksPerBar: number }> {
  const r = (await db.query(
    `SELECT supply_count_weekday AS weekday, supply_count_day_from::text AS day_from, supply_work_days AS work_days,
            supply_weeks_per_bar::float8 AS weeks_per_bar,
            ARRAY(SELECT day::text FROM supply_closed_days d WHERE d.site_id = sites.id ORDER BY day) AS closed
     FROM sites WHERE id = $1`, [siteId]
  )).rows[0]
  return {
    weekday: r?.weekday ?? COUNT_WEEKDAY,
    from: r?.day_from ?? null,
    days: {
      weekdays: (r?.work_days as number[] | undefined)?.map(Number).sort() ?? [...DEFAULT_WORK_DAYS],
      closed: r?.closed ?? [],
    },
    weeksPerBar: r?.weeks_per_bar ?? DEFAULT_BAR_WEEKS,
  }
}

type CountRow = { id: string; due_date: string; count_date: string; finished_at: string | null; finished_on: string | null }

/**
 * Where the site's weekly count stands today: the day this week's is `due`, the `count` for
 * it (null = nobody has entered a number yet, or the week of the last one is over), the
 * `latest` one there is, and when the `next` not yet started is due.
 */
export async function countWeek(db: Queryable, siteId: string, today: string) {
  const schedule = await countSchedule(db, siteId)
  const due = countDueDate(today, schedule.weekday, schedule.from)
  const latest = (await db.query(
    `SELECT id, due_date::text, count_date::text, finished_at, finished_on::text FROM supply_counts
     WHERE site_id = $1 ORDER BY due_date DESC LIMIT 1`, [siteId]
  )).rows[0] as CountRow | undefined
  const count = latest && !isCountOver(latest, due, today) ? latest : null
  return {
    ...schedule, latest: latest ?? null, count,
    due: count?.due_date ?? due,
    next: latest && latest.due_date >= due ? nextWeekdayAfter(latest.due_date, schedule.weekday) : due,
  }
}

/** How far back a closed day can be added (a holiday remembered after the fact), and how far ahead. */
const CLOSED_DAY_BACK = 60
const CLOSED_DAY_AHEAD = 730

/** The settings window's view: the count day, the next due date, the working days, what a battery bar stands for, and whether this person may change them. */
export async function countSettings(db: Queryable, siteId: string, today: string, canEdit: boolean) {
  const { weekday, days, weeksPerBar, next } = await countWeek(db, siteId, today)
  return {
    count_weekday: weekday,
    count_day: WEEKDAY_NAMES[weekday],
    // The next count not yet started: this period's, or the one after the last count.
    next_due_date: next,
    work_days: days.weekdays,
    weeks_per_bar: weeksPerBar,
    closed_days: (await db.query(
      'SELECT day::text, name FROM supply_closed_days WHERE site_id = $1 AND day >= $2 ORDER BY day', [siteId, addDaysISO(today, -CLOSED_DAY_BACK)]
    )).rows as { day: string; name: string }[],
    can_edit: canEdit,
  }
}

const dayList = (days: number[]) => [...days].sort().map((d) => WEEKDAY_NAMES[d]!.slice(0, 3)).join(', ')

/**
 * A Supervisor changes the site's settings: the count day, the working days, what one bar of
 * the battery on Stock stands for (`weeks_per_bar`, only how the list looks), and the closed days (`add_closed_day: { day, name }` or `remove_closed_day: 'YYYY-MM-DD'`).
 *
 * The count day takes effect from the next such day on the calendar (today, if today is
 * that day): until then that is the count due, so no count becomes late because the day
 * moved. A count already started keeps its due date. The working and closed days change
 * every projection from now on; past counts keep the expected amounts they were given.
 */
export async function saveSupplySettings(db: Queryable, siteId: string, user: AuthUser, today: string, body: unknown) {
  const b = (body ?? {}) as Record<string, unknown>
  if (!['count_weekday', 'work_days', 'weeks_per_bar', 'add_closed_day', 'remove_closed_day'].some((k) => k in b)) throw badRequest('Nothing to change.')
  const before = (await db.query(
    'SELECT supply_count_weekday AS weekday, supply_work_days AS work_days, supply_weeks_per_bar::float8 AS weeks_per_bar FROM sites WHERE id = $1 FOR UPDATE', [siteId]
  )).rows[0]
  if (!before) throw createError({ statusCode: 404, message: 'Site not found' })

  if ('count_weekday' in b) {
    const v = b.count_weekday
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 6) throw badRequest('Pick the day counts are due.')
    if (before.weekday !== v) {
      const from = firstWeekdayOnOrAfter(today, v)
      await db.query('UPDATE sites SET supply_count_weekday = $2, supply_count_day_from = $3 WHERE id = $1', [siteId, v, from])
      await logSupplyActivity(db, {
        siteId, actor: user, area: 'settings', action: 'edit',
        summary: `Changed the weekly count day from ${WEEKDAY_NAMES[before.weekday]} to ${WEEKDAY_NAMES[v]} — the first count on the new day is due ${dayLabel(from)}`,
      })
    }
  }

  if ('work_days' in b) {
    const v = b.work_days
    if (!Array.isArray(v) || !v.length || v.some((d) => typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > 6)) {
      throw badRequest('Pick at least one day the site works.')
    }
    const days = [...new Set(v as number[])].sort()
    const was = (before.work_days as number[]).map(Number).sort()
    if (days.join() !== was.join()) {
      await db.query('UPDATE sites SET supply_work_days = $2 WHERE id = $1', [siteId, days])
      await logSupplyActivity(db, {
        siteId, actor: user, area: 'settings', action: 'edit',
        summary: `Changed the days the site works from ${dayList(was)} to ${dayList(days)}`,
      })
    }
  }

  if ('weeks_per_bar' in b) {
    const v = b.weeks_per_bar
    if (typeof v !== 'number' || !BAR_WEEKS.includes(v)) throw badRequest('Pick how much stock one bar stands for.')
    if (before.weeks_per_bar !== v) {
      await db.query('UPDATE sites SET supply_weeks_per_bar = $2 WHERE id = $1', [siteId, v])
      await logSupplyActivity(db, {
        siteId, actor: user, area: 'settings', action: 'edit',
        summary: `Changed one bar of the stock battery from ${weeksText(before.weeks_per_bar)} to ${weeksText(v)}`,
      })
    }
  }

  if ('add_closed_day' in b) {
    const c = (b.add_closed_day ?? {}) as Record<string, unknown>
    if (typeof c.day !== 'string' || !isCalendarDate(c.day)) throw badRequest('Pick the day the site is closed.')
    if (c.day < addDaysISO(today, -CLOSED_DAY_BACK) || c.day > addDaysISO(today, CLOSED_DAY_AHEAD)) {
      throw badRequest('Pick a day from the last two months or the next two years.')
    }
    const name = readTextField(c, 'name', 'a name for the closed day', 60, true)
    const added = await db.query(
      `INSERT INTO supply_closed_days (site_id, day, name, created_by, created_by_name) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (site_id, day) DO NOTHING`,
      [siteId, c.day, name, user.id, actorName(user)]
    )
    if (!added.rowCount) throw createError({ statusCode: 409, message: `${dayLabel(c.day)} is already a closed day.` })
    await logSupplyActivity(db, { siteId, actor: user, area: 'settings', action: 'add', summary: `Added a closed day: ${dayLabel(c.day)} (${name})` })
  }
  if ('remove_closed_day' in b) {
    if (typeof b.remove_closed_day !== 'string' || !isCalendarDate(b.remove_closed_day)) throw badRequest('Pick the closed day to remove.')
    const gone = (await db.query('DELETE FROM supply_closed_days WHERE site_id = $1 AND day = $2 RETURNING name', [siteId, b.remove_closed_day])).rows[0]
    if (gone) await logSupplyActivity(db, { siteId, actor: user, area: 'settings', action: 'delete', summary: `Removed the closed day ${dayLabel(b.remove_closed_day)} (${gone.name})` })
  }
}

// ---- Reads ---------------------------------------------------------------------------------

/** The site's counts, newest first, with how far along each is. */
export async function listCounts(db: Queryable, siteId: string, limit = 26): Promise<CountSummary[]> {
  const counts = (await db.query(
    `SELECT id, due_date::text, count_date::text, started_by_name, started_at, finished_by_name,
            finished_at, finished_on::text, late_reason
     FROM supply_counts WHERE site_id = $1 ORDER BY due_date DESC LIMIT $2`,
    [siteId, limit]
  )).rows
  if (!counts.length) return []
  const { days } = await countSchedule(db, siteId)
  const lines = (await db.query(
    `SELECT l.count_id, l.expected_qty::float8 AS expected, l.counted_qty::float8 AS counted, s.max_qty::float8 AS max
     FROM supply_count_lines l JOIN supplies s ON s.id = l.supply_id WHERE l.count_id = ANY($1::uuid[])`,
    [counts.map((c) => c.id)]
  )).rows
  const withDay = counts.map((c) => ({ ...c, on_time_until: countOnTimeUntil(c.due_date, days) }))
  const changes = await lateChanges(db, siteId, withDay)
  return withDay.map((c) => {
    const mine = lines.filter((l) => l.count_id === c.id)
    return {
      ...c,
      lines: mine.length,
      counted: mine.filter((l) => l.counted != null).length,
      off: mine.filter((l) => isFarOff(l.expected, l.counted, l.max)).length,
      corrected: new Set(changes.filter((x) => x.count_id === c.id).map((x) => x.supply_id)).size,
    }
  })
}

/**
 * The numbers changed after the last day their count was on time (each count's
 * `on_time_until`), oldest first: what Past counts shows as corrected. A change on the day the
 * supply itself was first counted isn't one, so a late supply's typo fixed on the spot stays out.
 */
async function lateChanges(db: Queryable, siteId: string, counts: { id: string; on_time_until: string }[]) {
  return (await db.query(
    `SELECT x.id, x.count_id, x.supply_id, x.from_qty::float8 AS from_qty, x.to_qty::float8 AS to_qty,
            x.recounted, x.changed_on::text, x.changed_at, x.changed_by_name
     FROM supply_count_changes x
     JOIN supply_count_lines l ON l.count_id = x.count_id AND l.supply_id = x.supply_id
     JOIN unnest($2::uuid[], $3::date[]) AS c(id, until) ON c.id = x.count_id
     WHERE x.site_id = $1 AND x.changed_on > GREATEST(c.until, l.first_counted_on)
     ORDER BY x.changed_at`,
    [siteId, counts.map((c) => c.id), counts.map((c) => c.on_time_until)]
  )).rows
}

/** A delivery has come on top of count line `l`: a changed number may then be a recount (the page asks). */
const DELIVERED_SINCE = `EXISTS (SELECT 1 FROM supply_receipts r WHERE r.supply_id = l.supply_id AND r.site_id = l.site_id AND r.voided_at IS NULL
    AND (r.received_on > l.stock_on OR (r.received_on = l.stock_on AND r.created_at > l.stock_at)))`

/** What a count line shows of its supply and its vendor. */
const LINE_SUPPLY = `s.id AS supply_id, s.name AS supply_name, s.uom, v.id AS vendor_id, v.name AS vendor_name, v.order_method,
            s.min_qty::float8 AS min_qty, s.max_qty::float8 AS max_qty, s.price::float8 AS price,
            s.case_pack::float8 AS case_pack, s.pallet_cases, s.order_unit, s.order_unit_size::float8 AS order_unit_size`

/**
 * This week's count: the one under way or done, or the same sheet still empty (`id` null)
 * when nobody has entered a number. Reading it starts nothing.
 */
export async function getThisWeeksCount(db: Queryable, siteId: string, today: string) {
  const { count, due, days } = await countWeek(db, siteId, today)
  if (count) return getCount(db, siteId, count.id)
  const lines = (await db.query(
    `SELECT NULL AS id, ${LINE_SUPPLY}, NULL AS expected_qty, NULL AS counted_qty, NULL AS note, NULL AS counted_at, NULL AS first_counted_on,
            NULL AS stock_on, NULL AS counted_by_name, false AS delivered_since, NULL AS to_order_qty, '[]'::json AS changes
     FROM supplies s JOIN supply_vendors v ON v.id = s.vendor_id
     WHERE s.site_id = $1 AND s.is_active
     ORDER BY lower(v.name), lower(s.name)`, [siteId]
  )).rows
  return {
    id: null, due_date: due, count_date: null, started_by_name: null, started_at: null, finished_by_name: null,
    finished_at: null, finished_on: null, late_reason: null, on_time_until: countOnTimeUntil(due, days), lines,
  }
}

/** One count with its lines, grouped by the page by vendor (sorted vendor, then supply). */
export async function getCount(db: Queryable, siteId: string, countId: string) {
  const count = (await db.query(
    `SELECT id, due_date::text, count_date::text, started_by_name, started_at, finished_by_name,
            finished_at, finished_on::text, late_reason
     FROM supply_counts WHERE id = $1 AND site_id = $2`,
    [countId, siteId]
  )).rows[0]
  if (!count) throw createError({ statusCode: 404, message: 'Count not found' })
  const lines = (await db.query(
    `SELECT l.id, ${LINE_SUPPLY},
            l.expected_qty::float8 AS expected_qty, l.counted_qty::float8 AS counted_qty,
            -- Written before Dec 2026, when a count far off had to be explained.
            l.note, l.counted_at, l.first_counted_on::text, COALESCE(l.stock_on, l.first_counted_on)::text AS stock_on, up.full_name AS counted_by_name,
            ${DELIVERED_SINCE} AS delivered_since,
            g.qty::float8 AS to_order_qty
     FROM supply_count_lines l
     JOIN supplies s ON s.id = l.supply_id
     JOIN supply_vendors v ON v.id = s.vendor_id
     LEFT JOIN user_profiles up ON up.id = l.counted_by
     -- What this count put on To order for the supply (supplySuggestions.ts), still waiting there.
     LEFT JOIN supply_order_suggestions g ON g.site_id = l.site_id AND g.supply_id = l.supply_id
                                         AND g.count_id = l.count_id AND g.dismissed_at IS NULL
     WHERE l.count_id = $1 AND l.site_id = $2
     ORDER BY lower(v.name), lower(s.name)`,
    [countId, siteId]
  )).rows
  const { days } = await countSchedule(db, siteId)
  const on_time_until = countOnTimeUntil(count.due_date, days)
  const changes = await lateChanges(db, siteId, [{ id: count.id, on_time_until }])
  for (const l of lines) l.changes = changes.filter((x) => x.supply_id === l.supply_id)
  return { ...count, on_time_until, lines }
}

/** How many supplies are on the count, and how many are still to count: all that stops it being complete. */
async function whatsLeft(db: Queryable, countId: string): Promise<{ lines: number; toCount: number }> {
  return (await db.query(
    'SELECT count(*)::int AS lines, (count(*) FILTER (WHERE counted_qty IS NULL))::int AS "toCount" FROM supply_count_lines WHERE count_id = $1', [countId]
  )).rows[0]
}
const leftText = ({ toCount }: { toCount: number }) => `${toCount} suppl${toCount === 1 ? 'y' : 'ies'} still to count`

/**
 * What each supply should be on `onDate`: the last number counted for it before the count due
 * `due`, plus what arrived since, less the planning usage (utils/supplyMath.ts
 * expectedOnHand). null when there's no earlier count or no usage.
 */
async function expectedAmounts(
  db: Queryable, siteId: string, supplies: { id: string; daily_usage: number | null }[], due: string, onDate: string, days: SiteDays
): Promise<(number | null)[]> {
  const ids = supplies.map((s) => s.id)
  const last = new Map<string, StockCount>(
    (await db.query(
      `SELECT DISTINCT ON (l.supply_id) l.supply_id, l.counted_qty::float8 AS qty,
              COALESCE(l.stock_on, l.first_counted_on, c.count_date)::text AS date, extract(epoch FROM l.stock_at)::float8 AS at
       FROM supply_count_lines l JOIN supply_counts c ON c.id = l.count_id
       WHERE l.site_id = $1 AND l.supply_id = ANY($2::uuid[]) AND c.due_date < $3 AND l.counted_qty IS NOT NULL
       ORDER BY l.supply_id, c.due_date DESC`,
      [siteId, ids, due]
    )).rows.map((r) => [r.supply_id, { qty: r.qty, date: r.date, at: r.at }])
  )
  const receipts = new Map<string, StockReceipt[]>()
  const earliest = [...last.values()].map((c) => c.date).sort()[0]
  if (earliest) {
    for (const r of (await db.query(
      `SELECT supply_id, received_on::text AS date, qty::float8 AS qty, extract(epoch FROM created_at)::float8 AS at
       FROM supply_receipts
       WHERE site_id = $1 AND supply_id = ANY($2::uuid[]) AND received_on BETWEEN $3 AND $4 AND voided_at IS NULL`,
      [siteId, ids, earliest, onDate]
    )).rows) receipts.set(r.supply_id, [...(receipts.get(r.supply_id) ?? []), r])
  }
  return supplies.map((s) => expectedOnHand({
    count: last.get(s.id) ?? null, receipts: receipts.get(s.id) ?? [], dailyUsage: s.daily_usage, onDate, days,
  }))
}

// ---- Start ---------------------------------------------------------------------------------

/**
 * Start this week's count, on the site's count day (utils/supplyMath.ts countDueDate), with
 * a line per active supply and what each is expected to be (last count + received since −
 * planning usage × working days). The first number entered does it (saveCountLine);
 * `startedOn` is the day that number was typed. A count left with supplies to count ends
 * here as it is: what was counted stands, the rest is never filled in later.
 */
async function startCount(db: Queryable, siteId: string, user: AuthUser, today: string, startedOn: string): Promise<CountRow> {
  const { latest, due, days } = await countWeek(db, siteId, today)
  const supplies = (await db.query(
    'SELECT id, daily_usage::float8 AS daily_usage FROM supplies WHERE site_id = $1 AND is_active', [siteId]
  )).rows
  const ids = supplies.map((s) => s.id as string)
  const expected = await expectedAmounts(db, siteId, supplies, due, startedOn, days)

  const ended = latest && await db.query(
    'UPDATE supply_counts SET finished_at = now() WHERE id = $1 AND site_id = $2 AND finished_at IS NULL', [latest.id, siteId]
  )
  if (latest && ended?.rowCount) {
    const left = await whatsLeft(db, latest.id)
    await logSupplyActivity(db, {
      siteId, actor: user, area: 'count', action: 'edit', entityId: latest.id,
      summary: `The count due ${dayLabel(latest.due_date)} ended with ${left.toCount} of ${left.lines} supplies not counted`,
    })
  }
  const count = (await db.query(
    `INSERT INTO supply_counts (site_id, due_date, count_date, started_by, started_by_name)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, due_date::text, count_date::text, finished_at, finished_on::text`,
    [siteId, due, startedOn, user.id, actorName(user)]
  )).rows[0] as CountRow
  await db.query(
    `INSERT INTO supply_count_lines (site_id, count_id, supply_id, expected_qty)
     SELECT $1, $2, unnest($3::uuid[]), unnest($4::numeric[])`,
    [siteId, count.id, ids, expected]
  )
  await logSupplyActivity(db, {
    siteId, actor: user, area: 'count', action: 'add', entityId: count.id,
    summary: `Started the count due ${dayLabel(due)} (${ids.length} suppl${ids.length === 1 ? 'y' : 'ies'})`,
  })
  return count
}

// ---- Keeping the count in progress in step with the supplies ---------------------------------

const namesText = (rows: { name: string }[]) => listText(rows.map((r) => `"${r.name}"`))

/**
 * The count in progress follows the site's active supplies (Michael, Oct 25): a supply
 * added or reactivated after it started gets a line, expected as of the day the count
 * started like the rest; a deactivated one that hasn't been counted comes off, so it
 * can't hold the count open. A counted line always stays, and a complete count is left
 * as it is — new supplies join the next one. Each change is in the change log, and the
 * count then completes itself if nothing is left. What isn't counted yet is expected as
 * of today, so a count spread over several days compares like with like. Called in the
 * same transaction as every write that changes which supplies are active, and when this
 * week's count is opened. One left unfinished when its week ended is not touched.
 */
export async function syncOpenCount(db: Queryable, siteId: string, user: AuthUser, today: string): Promise<void> {
  await db.query('SELECT 1 FROM supply_counts WHERE site_id = $1 AND finished_at IS NULL FOR UPDATE', [siteId])
  const { count: c, days } = await countWeek(db, siteId, today)
  if (!c || c.finished_at) return
  const logLine = (summary: string) => logSupplyActivity(db, { siteId, actor: user, area: 'count', action: 'edit', entityId: c.id, summary })

  const missing = (await db.query(
    `SELECT s.id, s.name, s.daily_usage::float8 AS daily_usage FROM supplies s
     WHERE s.site_id = $1 AND s.is_active
       AND NOT EXISTS (SELECT 1 FROM supply_count_lines l WHERE l.count_id = $2 AND l.supply_id = s.id)
     ORDER BY lower(s.name)`,
    [siteId, c.id]
  )).rows
  if (missing.length) {
    const expected = await expectedAmounts(db, siteId, missing, c.due_date, today, days)
    await db.query(
      `INSERT INTO supply_count_lines (site_id, count_id, supply_id, expected_qty)
       SELECT $1, $2, unnest($3::uuid[]), unnest($4::numeric[])
       ON CONFLICT (count_id, supply_id) DO NOTHING`,
      [siteId, c.id, missing.map((s) => s.id), expected]
    )
    await logLine(`Added ${namesText(missing)} to the count due ${dayLabel(c.due_date)} (added or reactivated after it started)`)
  }

  const waiting = (await db.query(
    `SELECT l.id AS line_id, s.id, s.daily_usage::float8 AS daily_usage FROM supply_count_lines l JOIN supplies s ON s.id = l.supply_id
     WHERE l.count_id = $1 AND l.counted_qty IS NULL AND s.is_active`, [c.id]
  )).rows
  if (waiting.length) {
    const expected = await expectedAmounts(db, siteId, waiting, c.due_date, today, days)
    await db.query(
      `UPDATE supply_count_lines l SET expected_qty = x.expected
       FROM unnest($1::uuid[], $2::numeric[]) AS x(id, expected)
       WHERE l.id = x.id AND l.expected_qty IS DISTINCT FROM x.expected`,
      [waiting.map((w) => w.line_id), expected]
    )
  }

  const dropped = (await db.query(
    `DELETE FROM supply_count_lines l USING supplies s
     WHERE l.count_id = $1 AND l.site_id = $2 AND s.id = l.supply_id AND NOT s.is_active AND l.counted_qty IS NULL
     RETURNING s.name`,
    [c.id, siteId]
  )).rows
  if (dropped.length) {
    await logLine(`Took ${namesText(dropped)} off the count due ${dayLabel(c.due_date)} (deactivated before ${dropped.length === 1 ? 'it was' : 'they were'} counted)`)
  }

  await settleCount(db, siteId, user, today, c)
}

/**
 * A supply being deleted comes off the count in progress first, if it hasn't been counted
 * there — that line holds nothing. Any other count or order still keeps it from deletion.
 */
export async function releaseFromOpenCount(db: Queryable, siteId: string, supplyId: string): Promise<void> {
  await db.query(
    `DELETE FROM supply_count_lines l USING supply_counts c
     WHERE l.supply_id = $1 AND l.site_id = $2 AND c.id = l.count_id AND c.finished_at IS NULL
       AND l.counted_qty IS NULL AND l.note IS NULL`,
    [supplyId, siteId]
  )
}

// ---- Entering counts -------------------------------------------------------------------------

/**
 * The count due `due`, locked, if it can still change: 409 once a newer count has started
 * (that locks it — its numbers are the next count's starting point), or when that week is
 * over and nobody had started it. This week's is started here if this is its first number.
 */
async function editableCount(db: Queryable, siteId: string, user: AuthUser, today: string, due: string, typedAgo: unknown): Promise<CountRow> {
  const find = async () => (await db.query(
    'SELECT id, due_date::text, count_date::text, finished_at, finished_on::text FROM supply_counts WHERE site_id = $1 AND due_date = $2 FOR UPDATE', [siteId, due]
  )).rows[0] as CountRow | undefined
  let c = await find()
  if (!c) {
    // Two people entering the first number at once: one starts the count, the other finds it.
    await db.query('SELECT 1 FROM sites WHERE id = $1 FOR UPDATE', [siteId])
    c = await find()
  }
  const newer = (await db.query(
    'SELECT 1 FROM supply_counts WHERE site_id = $1 AND due_date > $2 LIMIT 1', [siteId, due]
  )).rows[0]
  if (newer) throw createError({ statusCode: 409, message: 'A newer count has started, so this one can no longer be changed.' })
  if (c) return c
  const week = await countWeek(db, siteId, today)
  if (week.count || week.due !== due) throw createError({ statusCode: 409, message: `The week of the count due ${dayLabel(due)} is over. Reload to see this week's.` })
  return startCount(db, siteId, user, today, (await countedWhen(db, user, today, due, typedAgo)).on)
}

/**
 * Mark the count complete once nothing is left, or not complete again when a correction
 * leaves something to do. It is finished on the day its last supply was first counted — a
 * corrected number days later doesn't make an on-time count late — by whoever
 * finished it first. Logged either way.
 */
async function settleCount(db: Queryable, siteId: string, user: AuthUser, today: string, c: { id: string; due_date: string; finished_at: string | null }) {
  const left = await whatsLeft(db, c.id)
  const complete = !left.toCount
  if (complete && !c.finished_at) {
    const r = (await db.query(
      `UPDATE supply_counts SET finished_at = now(), late_reason = NULL,
              finished_on = COALESCE((SELECT max(first_counted_on) FROM supply_count_lines WHERE count_id = $1), $3),
              finished_by = CASE WHEN finished_by_name IS NULL THEN $4 ELSE finished_by END,
              finished_by_name = COALESCE(finished_by_name, $5)
       WHERE id = $1 AND site_id = $2 RETURNING finished_at, finished_on::text, finished_by_name`,
      [c.id, siteId, today, user.id, actorName(user)]
    )).rows[0]
    const { days } = await countSchedule(db, siteId)
    await logSupplyActivity(db, {
      siteId, actor: user, area: 'count', action: 'complete', entityId: c.id,
      summary: `The count due ${dayLabel(c.due_date)} is complete — ${left.lines === 1 ? 'its 1 supply' : `all ${left.lines} supplies`} counted, ${r.finished_on > countOnTimeUntil(c.due_date, days) ? `late (completed ${dayLabel(r.finished_on)})` : 'on time'}`,
    })
    return { finished_at: r.finished_at, finished_on: r.finished_on, finished_by_name: r.finished_by_name }
  }
  if (!complete && c.finished_at) {
    await db.query(
      // Who finished it first stays on record for when it's complete again.
      `UPDATE supply_counts SET finished_at = NULL, finished_on = NULL WHERE id = $1 AND site_id = $2`,
      [c.id, siteId]
    )
    await logSupplyActivity(db, {
      siteId, actor: user, area: 'count', action: 'edit', entityId: c.id,
      summary: `The count due ${dayLabel(c.due_date)} is no longer complete: ${leftText(left)}`,
    })
    return { finished_at: null, finished_on: null, finished_by_name: null }
  }
  const now = (await db.query(
    'SELECT finished_at, finished_on::text, finished_by_name FROM supply_counts WHERE id = $1', [c.id]
  )).rows[0]
  return now as { finished_at: string | null; finished_on: string | null; finished_by_name: string | null }
}

/** How old a number kept on the device through a lost connection may be, and when it counts as sent late. */
const TYPED_AGO_MAX_S = 72 * 3600
const TYPED_AGO_LATE_S = 10 * 60

/**
 * When a number was counted: now, or — when the page kept it through a lost connection and
 * sent it later — when it was typed. The page says how long ago (`typed_ago`, seconds), not
 * at what time, so a tablet with a wrong clock can't date a count. Trusted for three days
 * back, and never before the count started. `on` is that day at the site.
 */
async function countedWhen(db: Queryable, user: AuthUser, today: string, startedOn: string, typedAgo: unknown) {
  const now = { at: new Date(), on: today, sentLater: false }
  if (typeof typedAgo !== 'number' || !(typedAgo > TYPED_AGO_LATE_S && typedAgo <= TYPED_AGO_MAX_S)) return now
  const at = new Date(Date.now() - typedAgo * 1000)
  const on = (await db.query(
    'SELECT ($1::timestamptz AT TIME ZONE $2)::date::text AS d', [at.toISOString(), await teamTimeZone(db, user.team_id!)]
  )).rows[0].d as string
  return on < startedOn ? now : { at, on, sentLater: true }
}

/**
 * Save one supply on the count due `due`: the counted amount (null clears it). The week's
 * first number starts its count. The first save of an amount
 * dates the line twice: first_counted_on (the On time / Late badge, never
 * moved) and stock_on / stock_at (when the amount was true). A later change is either a
 * typing mistake — the stock stays dated as it was — or, with `recount: true`, the supply
 * counted again now. Returns the line and where the count now stands. `was` is what the
 * page showed when it was typed: a number someone else entered since isn't overwritten.
 */
export async function saveCountLine(
  db: Queryable, siteId: string, user: AuthUser, today: string, due: string, supplyId: string, body: unknown
) {
  if (!isCalendarDate(due)) throw badRequest('Pick the count.')
  const known = UUID.test(supplyId) && (await db.query('SELECT 1 FROM supplies WHERE id = $1 AND site_id = $2', [supplyId, siteId])).rows[0]
  if (!known) throw createError({ statusCode: 404, message: 'Supply not found' })
  const b = (body ?? {}) as Record<string, unknown>
  if (!('counted_qty' in b)) throw badRequest('Nothing to change.')
  const counted = readNumberField(b, 'counted_qty', 'the count', { min: 0, max: MAX_QTY, decimals: 2 })
  const c = await editableCount(db, siteId, user, today, due, b.typed_ago)
  const countId = c.id
  const before = (await db.query(
    `SELECT l.id, l.supply_id, l.counted_qty::float8 AS counted_qty, l.expected_qty::float8 AS expected_qty, l.counted_at,
            COALESCE(l.stock_on, l.first_counted_on)::text AS stock_on, l.first_counted_on::text, up.full_name AS counted_by_name,
            s.name, s.uom, s.daily_usage::float8 AS daily_usage
     FROM supply_count_lines l JOIN supplies s ON s.id = l.supply_id LEFT JOIN user_profiles up ON up.id = l.counted_by
     WHERE l.supply_id = $1 AND l.count_id = $2 AND l.site_id = $3`,
    [supplyId, countId, siteId]
  )).rows[0]
  if (!before) throw createError({ statusCode: 404, message: "This supply isn't on the count." })

  // `was`: what the page showed when this was typed. Someone may have counted it since, on
  // another device or while this one had no connection: theirs stands until a person decides.
  if ('was' in b && (b.was ?? null) !== before.counted_qty && counted !== before.counted_qty) {
    const by = before.counted_by_name ? ` by ${before.counted_by_name}` : ''
    throw createError({ statusCode: 409, message: before.counted_qty == null ? 'Its count was cleared meanwhile. Enter yours again if it is right.' : `Counted as ${qtyText(before.counted_qty)}${by} meanwhile. Enter yours again if it is right.` })
  }

  const params: unknown[] = [before.id, countId, siteId, counted, user.id]
  const sets = ['counted_qty = $4', 'counted_by = $5', 'counted_at = now()']
  const when = await countedWhen(db, user, today, c.count_date, b.typed_ago)
  let sentLater = ''
  const recounted = counted != null && before.counted_qty != null && b.recount === true
  if (counted == null) {
    sets.push('stock_on = NULL', 'stock_at = NULL')
  } else {
    sentLater = when.sentLater ? ` (typed ${dayLabel(when.on)}, sent when the connection came back)` : ''
    params.push(when.on)
    const on = `$${params.length}::date`
    sets.push(`first_counted_on = COALESCE(first_counted_on, ${on})`)
    if (before.counted_qty == null || recounted || !before.stock_on) {
      params.push(when.at.toISOString())
      sets.push(`stock_on = ${on}`, `stock_at = $${params.length}::timestamptz`)
      const { days } = await countSchedule(db, siteId)
      params.push((await expectedAmounts(db, siteId, [{ id: before.supply_id, daily_usage: before.daily_usage }], c.due_date, when.on, days))[0] ?? null)
      sets.push(`expected_qty = $${params.length}`)
    }
  }
  const line = (await db.query(
    `UPDATE supply_count_lines l SET ${sets.join(', ')} WHERE id = $1 AND count_id = $2 AND site_id = $3
     RETURNING ${DELIVERED_SINCE} AS delivered_since, id, supply_id, expected_qty::float8 AS expected_qty, counted_qty::float8 AS counted_qty, counted_at, first_counted_on::text, stock_on::text`,
    params
  )).rows[0]

  // Every change to a number once given is kept: Past counts shows those made after the due day.
  if (counted !== before.counted_qty && before.first_counted_on) {
    await db.query(
      `INSERT INTO supply_count_changes (site_id, count_id, supply_id, from_qty, to_qty, recounted, changed_on, changed_at, changed_by, changed_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [siteId, countId, supplyId, before.counted_qty, counted, recounted, when.on, when.at.toISOString(), user.id, actorName(user)]
    )
  }

  const where = `"${before.name}" (count due ${dayLabel(c.due_date)})`
  const logLine = (summary: string) => logSupplyActivity(db, { siteId, actor: user, area: 'count', action: 'edit', entityId: countId, summary })
  if (counted !== before.counted_qty || recounted) {
    const expected = (line.expected_qty == null ? '' : ` — expected ${qtyText(line.expected_qty)}`) + sentLater
    if (counted == null) await logLine(`Cleared the count of ${where}`)
    else if (before.counted_qty == null) await logLine(`Counted ${qtyText(counted)} ${before.uom} of ${where}${expected}`)
    else if (recounted) await logLine(`Counted ${where} again on ${dayLabel(line.stock_on)}: ${qtyText(counted)} ${before.uom}, was ${qtyText(before.counted_qty)} on ${dayLabel(before.stock_on ?? line.first_counted_on)}${expected}`)
    else await logLine(`Changed the count of ${where} from ${qtyText(before.counted_qty)} to ${qtyText(counted)} ${before.uom}${expected}`)
  }
  // A new amount may put the supply on To order, change it, or take it off (supplySuggestions.ts).
  const toOrder = counted !== before.counted_qty
    ? { to_order_qty: await suggestFromCount(db, siteId, user, countId, before.supply_id, counted, before.counted_qty == null || recounted) }
    : {}
  const { days } = await countSchedule(db, siteId)
  const changes = (await lateChanges(db, siteId, [{ id: countId, on_time_until: countOnTimeUntil(c.due_date, days) }])).filter((x) => x.supply_id === supplyId)
  return { ...line, changes, ...toOrder, count: await settleCount(db, siteId, user, today, c) }
}
