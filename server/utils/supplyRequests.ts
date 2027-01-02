/**
 * Purchase requests (docs/SUPPLIES.md phase 6; migration 040). Supervisors and Team
 * Leads ask the site's Supplies Coordinator to buy something; the coordinator (or a
 * supervisor covering) marks it Ordered — with the date it's due, if known — then
 * Received, or Declines it with a reason. Site-wide, never deleted, every step in the
 * Supplies change log (area 'request'). Each says who it's for (migration 044), so the
 * coordinator knows who to hand it to when it comes.
 */
import type { AuthUser } from './authorize'
import { readNumberField, readTextField, badRequest, MAX_QTY, UUID } from './supplies'
import { logSupplyActivity, dateText, qtyText } from './supplyLog'
import { isCalendarDate } from '../../utils/localDate'
import { dayLabel, addDaysISO } from '../../utils/supplyMath'
import { DEFAULT_TIMEZONE } from './teamTime'

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

type Body = Record<string, unknown>
const actorName = (u: AuthUser) => u.full_name || u.email

/**
 * The day it was asked, at the site: created_at in its team's time zone (DEFAULT_TIMEZONE
 * if the team has gone). Not created_at::date — that's UTC, so an evening request in
 * Chicago would read as tomorrow and couldn't be marked ordered today.
 */
const ASKED_ON = `(r.created_at AT TIME ZONE COALESCE(t.timezone, '${DEFAULT_TIMEZONE}'))::date::text`
/** Requests are read FROM this: the request and its team (for the time zone). */
const FROM = 'purchase_requests r LEFT JOIN teams t ON t.id = r.team_id'

const COLUMNS = `r.id, r.item, r.link, r.quantity::float8 AS quantity, r.price_each::float8 AS price_each, r.need_by::text,
  r.reason, r.status, r.ordered_on::text, r.expected_on::text, r.received_on::text, r.declined_on::text, r.decline_reason,
  r.requested_by, r.requested_by_name, r.requested_for, r.team_name, r.handled_by_name, r.created_at, ${ASKED_ON} AS asked_on`

function dateField(b: Body, key: string, label: string, required = false): string | null {
  const v = b[key]
  if (v === undefined || v === null || v === '') {
    if (required) throw badRequest(`Enter ${label}.`)
    return null
  }
  if (!isCalendarDate(v)) throw badRequest(`${label[0]!.toUpperCase()}${label.slice(1)} must be a date.`)
  return v
}

/** The new request's fields. The product link must be a web address (http or https). */
function readRequest(raw: unknown, today: string) {
  const b = (raw ?? {}) as Body
  const item = readTextField(b, 'item', 'what you need', 200, true)!
  let link = readTextField(b, 'link', 'the link', 1000)
  if (link) {
    if (!/^https?:\/\//i.test(link)) link = `https://${link}`
    try {
      const u = new URL(link)
      if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw new Error('bad')
    } catch {
      throw badRequest("The link doesn't look like a web address.")
    }
  }
  const quantity = readNumberField(b, 'quantity', 'the quantity', { above: 0, max: MAX_QTY, decimals: 2, required: true })!
  const priceEach = readNumberField(b, 'price_each', 'the price', { min: 0, max: 9_999_999, decimals: 2 })
  const needBy = dateField(b, 'need_by', 'the date you need it by', true)!
  if (needBy < today) throw badRequest("The needed-by date can't be in the past.")
  const reason = readTextField(b, 'reason', "what it's for", 1000, true)!
  const requestedFor = readTextField(b, 'requested_for', 'who it is for', 120, true)!
  return { item, link, quantity, priceEach, needBy, reason, requestedFor }
}

/** The site's coordinators, named on the request form ("Goes to …"). */
export async function siteCoordinators(db: Queryable, siteId: string): Promise<string[]> {
  return (await db.query(
    `SELECT up.full_name FROM user_profiles up JOIN teams t ON t.id = up.team_id
     WHERE up.is_supplies_coordinator AND up.is_active AND t.site_id = $1 ORDER BY up.full_name`,
    [siteId]
  )).rows.map((r) => r.full_name || 'the coordinator')
}

export async function createRequest(db: Queryable, siteId: string, user: AuthUser, today: string, body: unknown) {
  const f = readRequest(body, today)
  const team = user.team_id
    ? (await db.query('SELECT name FROM teams WHERE id = $1', [user.team_id])).rows[0]?.name ?? null
    : null
  const id = (await db.query(
    `INSERT INTO purchase_requests (site_id, team_id, team_name, requested_by, requested_by_name, requested_for, item, link, quantity, price_each, need_by, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
    [siteId, user.team_id ?? null, team, user.id, actorName(user), f.requestedFor, f.item, f.link, f.quantity, f.priceEach, f.needBy, f.reason]
  )).rows[0].id as string
  await logSupplyActivity(db, {
    siteId, actor: user, area: 'request', action: 'add', entityId: id,
    summary: `Asked for ${qtyText(f.quantity)} × "${f.item}" for ${f.requestedFor}, needed by ${dayLabel(f.needBy)}${team ? ` (${team})` : ''}: "${f.reason.length > 120 ? `${f.reason.slice(0, 119)}…` : f.reason}"`,
  })
  return id
}

/** Closed requests are listed this long; the older ones when asked for. */
const CLOSED_DAYS = 30

/** The coordinator's list: open ones by needed-by date, and those closed in the last 30 days, or with `all` every one. `older`: how many closed before that. */
export async function listRequests(db: Queryable, siteId: string, today: string, all = false) {
  const since = addDaysISO(today, -CLOSED_DAYS)
  const rows = (await db.query(
    `SELECT ${COLUMNS} FROM ${FROM}
     WHERE r.site_id = $1
       AND ($3 OR r.status IN ('submitted', 'ordered') OR COALESCE(r.received_on, r.declined_on) >= $2::date)
     ORDER BY r.need_by, r.created_at`,
    [siteId, since, all]
  )).rows
  return {
    older: (await db.query(
      'SELECT count(*)::int AS n FROM purchase_requests WHERE site_id = $1 AND COALESCE(received_on, declined_on) < $2::date', [siteId, since]
    )).rows[0].n as number,
    open: rows.filter((r) => r.status === 'submitted' || r.status === 'ordered'),
    closed: rows.filter((r) => r.status === 'received' || r.status === 'declined')
      .sort((a, b) => (b.received_on ?? b.declined_on).localeCompare(a.received_on ?? a.declined_on)),
  }
}

/** One person's own requests, newest first (Team Leads' page). */
export async function listMyRequests(db: Queryable, userId: string) {
  return (await db.query(
    `SELECT ${COLUMNS} FROM ${FROM} WHERE r.requested_by = $1 ORDER BY r.created_at DESC LIMIT 100`,
    [userId]
  )).rows
}

export async function getRequest(db: Queryable, siteId: string, id: string) {
  return (await db.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE r.id = $1 AND r.site_id = $2`, [id, siteId])).rows[0]
}

async function lockRequest(db: Queryable, siteId: string, id: string) {
  if (!UUID.test(id)) throw createError({ statusCode: 404, message: 'Request not found' })
  const r = (await db.query(
    `SELECT r.id, r.item, r.status, r.requested_for, ${ASKED_ON} AS asked_on, r.ordered_on::text, r.expected_on::text
     FROM ${FROM} WHERE r.id = $1 AND r.site_id = $2 FOR UPDATE OF r`,
    [id, siteId]
  )).rows[0]
  if (!r) throw createError({ statusCode: 404, message: 'Request not found' })
  return r as { id: string; item: string; status: string; requested_for: string | null; asked_on: string; ordered_on: string | null; expected_on: string | null }
}

const handled = (user: AuthUser) => [user.id, actorName(user)]

/** Submitted → Ordered: the day it was ordered (today or earlier) and, if known, when it's due. */
export async function markOrdered(db: Queryable, siteId: string, user: AuthUser, id: string, today: string, body: unknown) {
  const r = await lockRequest(db, siteId, id)
  if (r.status !== 'submitted') throw createError({ statusCode: 409, message: `This request is already ${r.status}.` })
  const b = (body ?? {}) as Body
  const orderedOn = dateField(b, 'ordered_on', 'the order date') ?? today
  if (orderedOn > today) throw badRequest("The order date can't be after today.")
  if (orderedOn < r.asked_on) throw badRequest("It can't have been ordered before it was asked for.")
  const expected = dateField(b, 'expected_on', 'the date it is due')
  if (expected && expected < orderedOn) throw badRequest("The due date can't be before the order date.")
  await db.query(
    `UPDATE purchase_requests SET status = 'ordered', ordered_on = $3, expected_on = $4, handled_by = $5, handled_by_name = $6, updated_at = now()
     WHERE id = $1 AND site_id = $2`,
    [id, siteId, orderedOn, expected, ...handled(user)]
  )
  await logSupplyActivity(db, {
    siteId, actor: user, area: 'request', action: 'order', entityId: id,
    summary: `Ordered "${r.item}" on ${dayLabel(orderedOn)}${expected ? `, due ${dayLabel(expected)}` : ''}`,
  })
}

/** When an ordered request is due, given or moved after it was ordered; null = not known any more. */
export async function changeExpected(db: Queryable, siteId: string, user: AuthUser, id: string, body: unknown) {
  const r = await lockRequest(db, siteId, id)
  if (r.status !== 'ordered') throw createError({ statusCode: 409, message: r.status === 'submitted' ? 'Mark it ordered first.' : `This request is already ${r.status}.` })
  const expected = dateField((body ?? {}) as Body, 'expected_on', 'the date it is due')
  if (expected && expected < r.ordered_on!) throw badRequest("The due date can't be before the order date.")
  if (expected === r.expected_on) return
  await db.query(
    'UPDATE purchase_requests SET expected_on = $3, handled_by = $4, handled_by_name = $5, updated_at = now() WHERE id = $1 AND site_id = $2',
    [id, siteId, expected, ...handled(user)]
  )
  await logSupplyActivity(db, { siteId, actor: user, area: 'request', action: 'edit', entityId: id, summary: `"${r.item}" is now due ${dateText(expected)}, was ${dateText(r.expected_on)}` })
}

/** Ordered → Received, on the day it came (today or earlier). */
export async function markReceived(db: Queryable, siteId: string, user: AuthUser, id: string, today: string, body: unknown) {
  const r = await lockRequest(db, siteId, id)
  if (r.status !== 'ordered') {
    throw createError({ statusCode: 409, message: r.status === 'submitted' ? 'Mark it ordered first.' : `This request is already ${r.status}.` })
  }
  const on = dateField((body ?? {}) as Body, 'received_on', 'the date it came') ?? today
  if (on > today) throw badRequest("The date it came can't be after today.")
  if (r.ordered_on && on < r.ordered_on) throw badRequest("It can't have come before it was ordered.")
  await db.query(
    `UPDATE purchase_requests SET status = 'received', received_on = $3, handled_by = $4, handled_by_name = $5, updated_at = now()
     WHERE id = $1 AND site_id = $2`,
    [id, siteId, on, ...handled(user)]
  )
  await logSupplyActivity(db, { siteId, actor: user, area: 'request', action: 'receive', entityId: id, summary: `Received "${r.item}" on ${dayLabel(on)}${r.requested_for ? ` — for ${r.requested_for}` : ''}` })
}

/** Submitted → declined, or ordered → canceled (stored as declined too), with a reason the requester sees. */
export async function decline(db: Queryable, siteId: string, user: AuthUser, id: string, today: string, body: unknown) {
  const r = await lockRequest(db, siteId, id)
  if (r.status !== 'submitted' && r.status !== 'ordered') throw createError({ statusCode: 409, message: `This request is already ${r.status}.` })
  const reason = readTextField((body ?? {}) as Body, 'reason', r.status === 'ordered' ? 'why it is canceled' : 'why it is declined', 500, true)!
  await db.query(
    `UPDATE purchase_requests SET status = 'declined', declined_on = $3, decline_reason = $4, handled_by = $5, handled_by_name = $6, updated_at = now()
     WHERE id = $1 AND site_id = $2`,
    [id, siteId, today, reason, ...handled(user)]
  )
  await logSupplyActivity(db, { siteId, actor: user, area: 'request', action: 'decline', entityId: id, summary: `${r.status === 'ordered' ? 'Canceled' : 'Declined'} "${r.item}": "${reason}"` })
}
