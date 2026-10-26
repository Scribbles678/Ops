/**
 * The weekly count (docs/SUPPLIES.md; migrations 032 and 034). One count per site per
 * due date (the site's count day, which a Supervisor sets); a line per active supply,
 * with what was expected — worked out once, when the count starts — and what was
 * counted. There is no Finish step: a count is COMPLETE once every line is counted and
 * every line more than 10% off has a note, and it stays correctable until the next
 * count starts, which locks it. Every start, save and completion goes into the
 * Supplies change log. The arithmetic is utils/supplyMath.ts; this file is the reads
 * and writes.
 */
import type { AuthUser } from './authorize'
import { readNumberField, readTextField, badRequest, MAX_QTY, UUID } from './supplies'
import { logSupplyActivity, qtyText, listText } from './supplyLog'
import { suggestFromCount } from './supplySuggestions'
import {
  countDueDate, expectedOnHand, needsVarianceNote, dayLabel, nextWeekdayAfter, firstWeekdayOnOrAfter,
  WEEKDAY_NAMES, COUNT_WEEKDAY, DEFAULT_WORK_DAYS,
} from '../../utils/supplyMath'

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
  lines: number
  counted: number
  /** Lines more than 10% from what was expected (utils/supplyMath.ts needsVarianceNote). */
  off: number
}

// ---- The site's count day and working days (Supplies → Settings) ---------------------------

/**
 * The site's count weekday, the first due date on it after a change, and the days the
 * site works (migration 039; usage happens on those only).
 */
export async function countSchedule(db: Queryable, siteId: string): Promise<{ weekday: number; from: string | null; workDays: number[] }> {
  const r = (await db.query(
    `SELECT supply_count_weekday AS weekday, supply_count_day_from::text AS day_from, supply_work_days AS work_days
     FROM sites WHERE id = $1`, [siteId]
  )).rows[0]
  return {
    weekday: r?.weekday ?? COUNT_WEEKDAY,
    from: r?.day_from ?? null,
    workDays: (r?.work_days as number[] | undefined)?.map(Number).sort() ?? [...DEFAULT_WORK_DAYS],
  }
}

/** The settings window's view: the count day, the next due date, the working days, and whether this person may change them. */
export async function countSettings(db: Queryable, siteId: string, today: string, canEdit: boolean) {
  const { weekday, from, workDays } = await countSchedule(db, siteId)
  const due = countDueDate(today, weekday, from)
  const latest = (await db.query('SELECT max(due_date)::text AS d FROM supply_counts WHERE site_id = $1', [siteId])).rows[0]?.d as string | null
  return {
    count_weekday: weekday,
    count_day: WEEKDAY_NAMES[weekday],
    // The next count not yet started: this period's, or the one after the last count.
    next_due_date: latest && latest >= due ? nextWeekdayAfter(latest, weekday) : due,
    work_days: workDays,
    can_edit: canEdit,
  }
}

const dayList = (days: number[]) => [...days].sort().map((d) => WEEKDAY_NAMES[d]!.slice(0, 3)).join(', ')

/**
 * A Supervisor changes the site's settings: the count day and/or the working days.
 *
 * The count day takes effect from the next such day on the calendar (today, if today is
 * that day): until then that is the count due, so no count becomes late because the day
 * moved. A count already started keeps its due date. The working days change every
 * projection from now on; past counts keep the expected amounts they started with.
 */
export async function saveSupplySettings(db: Queryable, siteId: string, user: AuthUser, today: string, body: unknown) {
  const b = (body ?? {}) as Record<string, unknown>
  if (!('count_weekday' in b) && !('work_days' in b)) throw badRequest('Nothing to change.')
  const before = (await db.query(
    'SELECT supply_count_weekday AS weekday, supply_work_days AS work_days FROM sites WHERE id = $1 FOR UPDATE', [siteId]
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
  const lines = (await db.query(
    `SELECT count_id, expected_qty::float8 AS expected, counted_qty::float8 AS counted
     FROM supply_count_lines WHERE count_id = ANY($1::uuid[])`,
    [counts.map((c) => c.id)]
  )).rows
  return counts.map((c) => {
    const mine = lines.filter((l) => l.count_id === c.id)
    return {
      ...c,
      lines: mine.length,
      counted: mine.filter((l) => l.counted != null).length,
      off: mine.filter((l) => needsVarianceNote(l.expected, l.counted)).length,
    }
  })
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
    `SELECT l.id, l.supply_id, s.name AS supply_name, s.uom, v.id AS vendor_id, v.name AS vendor_name,
            s.min_qty::float8 AS min_qty, s.max_qty::float8 AS max_qty,
            s.case_pack::float8 AS case_pack, s.pallet_cases, s.order_unit, s.order_unit_size::float8 AS order_unit_size,
            l.expected_qty::float8 AS expected_qty, l.counted_qty::float8 AS counted_qty,
            l.note, l.counted_at, l.first_counted_on::text, up.full_name AS counted_by_name,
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
  return { ...count, lines }
}

/** What still stops a count being complete: lines not counted, and lines >10% off with no note. */
async function whatsLeft(db: Queryable, countId: string) {
  const lines = (await db.query(
    `SELECT s.name, l.expected_qty::float8 AS expected, l.counted_qty::float8 AS counted, l.note
     FROM supply_count_lines l JOIN supplies s ON s.id = l.supply_id
     WHERE l.count_id = $1 ORDER BY lower(s.name)`,
    [countId]
  )).rows
  return {
    lines: lines.length,
    toCount: lines.filter((l) => l.counted == null).length,
    needNote: lines.filter((l) => needsVarianceNote(l.expected, l.counted) && !l.note?.trim()).length,
  }
}
const leftText = (left: { toCount: number; needNote: number }) => [
  left.toCount ? `${left.toCount} suppl${left.toCount === 1 ? 'y' : 'ies'} still to count` : '',
  left.needNote ? `${left.needNote} more than 10% off without a note` : '',
].filter(Boolean).join(' and ')

/**
 * What each supply is expected to be on `onDate`: its last complete count + what arrived
 * since (before `onDate`) − planning usage × working days (utils/supplyMath.ts
 * expectedOnHand). null when there's no earlier count or no usage.
 */
async function expectedAmounts(
  db: Queryable, siteId: string, supplies: { id: string; daily_usage: number | null }[], onDate: string, workDays: number[]
): Promise<(number | null)[]> {
  // Each supply's last counted amount, from complete counts.
  const last = new Map<string, { qty: number; date: string }>(
    (await db.query(
      `SELECT DISTINCT ON (l.supply_id) l.supply_id, l.counted_qty::float8 AS qty, c.count_date::text AS date
       FROM supply_count_lines l JOIN supply_counts c ON c.id = l.count_id
       WHERE l.site_id = $1 AND l.supply_id = ANY($2::uuid[]) AND c.finished_at IS NOT NULL AND l.counted_qty IS NOT NULL
       ORDER BY l.supply_id, c.count_date DESC`,
      [siteId, supplies.map((s) => s.id)]
    )).rows.map((r) => [r.supply_id, { qty: r.qty, date: r.date }])
  )
  // What arrived before onDate; each supply takes what came on or after its last count.
  const receipts = (await db.query(
    `SELECT supply_id, received_on::text AS d, qty::float8 AS qty
     FROM supply_receipts WHERE site_id = $1 AND supply_id = ANY($2::uuid[]) AND received_on < $3`,
    [siteId, supplies.map((s) => s.id), onDate]
  )).rows
  return supplies.map((s) => {
    const l = last.get(s.id)
    const received = l ? receipts.filter((r) => r.supply_id === s.id && r.d >= l.date).reduce((t, r) => t + r.qty, 0) : 0
    return expectedOnHand({
      lastCounted: l?.qty ?? null, lastCountDate: l?.date ?? null, receivedSince: received,
      dailyUsage: s.daily_usage, onDate, workDays,
    })
  })
}

// ---- Start ---------------------------------------------------------------------------------

/**
 * Start the count for `today`: due on the site's count day (utils/supplyMath.ts
 * countDueDate), with a line per active supply and what each is expected to be (last
 * count + received since − planning usage × working days). Refused while the last count
 * isn't complete, or when this period already has its count.
 */
export async function startCount(db: Queryable, siteId: string, user: AuthUser, today: string): Promise<string> {
  const { weekday, from, workDays } = await countSchedule(db, siteId)
  const due = countDueDate(today, weekday, from)
  const open = (await db.query(
    'SELECT id, due_date::text FROM supply_counts WHERE site_id = $1 AND finished_at IS NULL', [siteId]
  )).rows[0]
  if (open) {
    throw createError({ statusCode: 409, message: `The count due ${dayLabel(open.due_date)} isn't complete yet: ${leftText(await whatsLeft(db, open.id))}.` })
  }
  const latest = (await db.query('SELECT max(due_date)::text AS d FROM supply_counts WHERE site_id = $1', [siteId])).rows[0]?.d as string | null
  if (latest && latest >= due) {
    throw createError({ statusCode: 409, message: `This week's count (due ${dayLabel(latest)}) is already done. The next is due ${dayLabel(nextWeekdayAfter(latest, weekday))}.` })
  }

  const supplies = (await db.query(
    'SELECT id, daily_usage::float8 AS daily_usage FROM supplies WHERE site_id = $1 AND is_active', [siteId]
  )).rows
  if (!supplies.length) throw badRequest('There are no active supplies to count yet. Add them on the Supplies tab.')
  const ids = supplies.map((s) => s.id as string)
  const expected = await expectedAmounts(db, siteId, supplies, today, workDays)

  try {
    const id = (await db.query(
      `INSERT INTO supply_counts (site_id, due_date, count_date, started_by, started_by_name)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [siteId, due, today, user.id, actorName(user)]
    )).rows[0].id
    await db.query(
      `INSERT INTO supply_count_lines (site_id, count_id, supply_id, expected_qty)
       SELECT $1, $2, unnest($3::uuid[]), unnest($4::numeric[])`,
      [siteId, id, ids, expected]
    )
    await logSupplyActivity(db, {
      siteId, actor: user, area: 'count', action: 'add', entityId: id,
      summary: `Started the count due ${dayLabel(due)} (${ids.length} suppl${ids.length === 1 ? 'y' : 'ies'})`,
    })
    return id
  } catch (e: any) {
    // Two people pressed Start at once: the unique indexes keep it to one count.
    if (e?.code === '23505') throw createError({ statusCode: 409, message: 'A count was just started. Reload to see it.' })
    throw e
  }
}

// ---- Keeping the count in progress in step with the supplies ---------------------------------

const namesText = (rows: { name: string }[]) => listText(rows.map((r) => `"${r.name}"`))

/**
 * The count in progress follows the site's active supplies (Michael, Oct 25): a supply
 * added or reactivated after it started gets a line, expected as of the day the count
 * started like the rest; a deactivated one that hasn't been counted comes off, so it
 * can't hold the count open. A counted line always stays, and a complete count is left
 * as it is — new supplies join the next one. Each change is in the change log, and the
 * count then completes itself if nothing is left. Called in the same transaction as
 * every write that changes which supplies are active, and when a count is opened.
 */
export async function syncOpenCount(db: Queryable, siteId: string, user: AuthUser, today: string): Promise<void> {
  const c = (await db.query(
    `SELECT id, due_date::text, count_date::text, finished_at FROM supply_counts
     WHERE site_id = $1 AND finished_at IS NULL FOR UPDATE`,
    [siteId]
  )).rows[0] as { id: string; due_date: string; count_date: string; finished_at: null } | undefined
  if (!c) return
  const logLine = (summary: string) => logSupplyActivity(db, { siteId, actor: user, area: 'count', action: 'edit', entityId: c.id, summary })

  const missing = (await db.query(
    `SELECT s.id, s.name, s.daily_usage::float8 AS daily_usage FROM supplies s
     WHERE s.site_id = $1 AND s.is_active
       AND NOT EXISTS (SELECT 1 FROM supply_count_lines l WHERE l.count_id = $2 AND l.supply_id = s.id)
     ORDER BY lower(s.name)`,
    [siteId, c.id]
  )).rows
  if (missing.length) {
    const { workDays } = await countSchedule(db, siteId)
    const expected = await expectedAmounts(db, siteId, missing, c.count_date, workDays)
    await db.query(
      `INSERT INTO supply_count_lines (site_id, count_id, supply_id, expected_qty)
       SELECT $1, $2, unnest($3::uuid[]), unnest($4::numeric[])
       ON CONFLICT (count_id, supply_id) DO NOTHING`,
      [siteId, c.id, missing.map((s) => s.id), expected]
    )
    await logLine(`Added ${namesText(missing)} to the count due ${dayLabel(c.due_date)} (added or reactivated after it started)`)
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
 * The count, locked, if it can still change: 404 when it isn't this site's, 409 once a
 * newer count has started (that locks it — its numbers are the next count's starting point).
 */
async function editableCount(db: Queryable, siteId: string, countId: string) {
  if (!UUID.test(countId)) throw createError({ statusCode: 404, message: 'Count not found' })
  const c = (await db.query(
    'SELECT id, due_date::text, finished_at FROM supply_counts WHERE id = $1 AND site_id = $2 FOR UPDATE',
    [countId, siteId]
  )).rows[0]
  if (!c) throw createError({ statusCode: 404, message: 'Count not found' })
  const newer = (await db.query(
    'SELECT 1 FROM supply_counts WHERE site_id = $1 AND due_date > $2 LIMIT 1', [siteId, c.due_date]
  )).rows[0]
  if (newer) throw createError({ statusCode: 409, message: 'A newer count has started, so this one can no longer be changed.' })
  return c as { id: string; due_date: string; finished_at: string | null }
}

/**
 * Mark the count complete once nothing is left (on `today`, by whoever made the last
 * save), or not complete again when a correction leaves something to do. Logged either way.
 */
async function settleCount(db: Queryable, siteId: string, user: AuthUser, today: string, c: { id: string; due_date: string; finished_at: string | null }) {
  const left = await whatsLeft(db, c.id)
  const complete = !left.toCount && !left.needNote
  if (complete && !c.finished_at) {
    const r = (await db.query(
      `UPDATE supply_counts SET finished_at = now(), finished_on = $3, finished_by = $4, finished_by_name = $5, late_reason = NULL
       WHERE id = $1 AND site_id = $2 RETURNING finished_at, finished_by_name`,
      [c.id, siteId, today, user.id, actorName(user)]
    )).rows[0]
    await logSupplyActivity(db, {
      siteId, actor: user, area: 'count', action: 'complete', entityId: c.id,
      summary: `The count due ${dayLabel(c.due_date)} is complete — ${left.lines === 1 ? 'its 1 supply' : `all ${left.lines} supplies`} counted, ${today > c.due_date ? `late (completed ${dayLabel(today)})` : 'on time'}`,
    })
    return { finished_at: r.finished_at, finished_on: today, finished_by_name: r.finished_by_name }
  }
  if (!complete && c.finished_at) {
    await db.query(
      `UPDATE supply_counts SET finished_at = NULL, finished_on = NULL, finished_by = NULL, finished_by_name = NULL
       WHERE id = $1 AND site_id = $2`,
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

/**
 * Save one line: the counted amount (null clears it) and/or its note. The first save of
 * an amount dates the line (first_counted_on, the On time / Late badge); a correction
 * doesn't move that date. Returns the line and where the count now stands.
 */
export async function saveCountLine(
  db: Queryable, siteId: string, user: AuthUser, today: string, countId: string, lineId: string, body: unknown
) {
  const c = await editableCount(db, siteId, countId)
  if (!UUID.test(lineId)) throw createError({ statusCode: 404, message: 'Line not found' })
  const before = (await db.query(
    `SELECT l.supply_id, l.counted_qty::float8 AS counted_qty, l.expected_qty::float8 AS expected_qty, l.note, s.name, s.uom
     FROM supply_count_lines l JOIN supplies s ON s.id = l.supply_id
     WHERE l.id = $1 AND l.count_id = $2 AND l.site_id = $3`,
    [lineId, countId, siteId]
  )).rows[0]
  if (!before) throw createError({ statusCode: 404, message: 'Line not found' })

  const b = (body ?? {}) as Record<string, unknown>
  const sets: string[] = []
  const params: unknown[] = [lineId, countId, siteId]
  let counted: number | null | undefined
  let note: string | null | undefined
  if ('counted_qty' in b) {
    counted = readNumberField(b, 'counted_qty', 'the count', { min: 0, max: MAX_QTY, decimals: 2 })
    params.push(counted)
    sets.push(`counted_qty = $${params.length}`)
    params.push(user.id)
    sets.push(`counted_by = $${params.length}`, 'counted_at = now()')
    if (counted != null) {
      params.push(today)
      sets.push(`first_counted_on = COALESCE(first_counted_on, $${params.length}::date)`)
    }
  }
  if ('note' in b) {
    note = readTextField(b, 'note', 'the note', 500)
    params.push(note)
    sets.push(`note = $${params.length}`)
  }
  if (!sets.length) throw badRequest('Nothing to change.')
  const line = (await db.query(
    `UPDATE supply_count_lines SET ${sets.join(', ')} WHERE id = $1 AND count_id = $2 AND site_id = $3
     RETURNING id, expected_qty::float8 AS expected_qty, counted_qty::float8 AS counted_qty, note, counted_at, first_counted_on::text`,
    params
  )).rows[0]

  const where = `"${before.name}" (count due ${dayLabel(c.due_date)})`
  const logLine = (summary: string) => logSupplyActivity(db, { siteId, actor: user, area: 'count', action: 'edit', entityId: countId, summary })
  if (counted !== undefined && counted !== before.counted_qty) {
    const expected = before.expected_qty == null ? '' : ` — expected ${qtyText(before.expected_qty)}`
    if (counted == null) await logLine(`Cleared the count of ${where}`)
    else if (before.counted_qty == null) await logLine(`Counted ${qtyText(counted)} ${before.uom} of ${where}${expected}`)
    else await logLine(`Changed the count of ${where} from ${qtyText(before.counted_qty)} to ${qtyText(counted)} ${before.uom}${expected}`)
  }
  if (note !== undefined && (note ?? null) !== (before.note ?? null)) {
    await logLine(note ? `Note on ${where}: "${note}"` : `Removed the note on ${where}`)
  }
  // A new amount may put the supply on To order, change it, or take it off (supplySuggestions.ts).
  const toOrder = counted !== undefined && counted !== before.counted_qty
    ? { to_order_qty: await suggestFromCount(db, siteId, user, countId, before.supply_id, counted) }
    : {}
  return { ...line, ...toOrder, count: await settleCount(db, siteId, user, today, c) }
}
