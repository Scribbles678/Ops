import { isCalendarDate } from '../../utils/localDate'
import { isSeparationReason, MAX_SEPARATION_NOTES, type SeparationReason } from '../../utils/separations'
import { teamTimeZone } from './teamTime'
import type { AuthUser } from './authorize'

/**
 * Someone leaving the team, and coming back (employee_separations, migration 036).
 *
 * Unticking Active used to record nothing — no date, no reason — so attrition could
 * not be measured. Deactivating now requires a last day and a reason, written here
 * in the same transaction as the deactivation (PUT /api/employees/:id). The reasons
 * and which of them count as attrition live in utils/separations.ts.
 */

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>
}

/**
 * Appended after `*` in an employees SELECT / RETURNING: the migration-036 dates as
 * YYYY-MM-DD text. pg hands a DATE back as a Date at server midnight, which shifts a
 * day in the browser; a later column of the same name wins in node-pg's row object.
 */
export const EMPLOYEE_DATES_AS_TEXT =
  'start_date::text AS start_date, became_employee_on::text AS became_employee_on'

/** How far from today a last day may be, either way, and a start date ahead. */
const MAX_DAYS_FROM_TODAY = 730
const MS_PER_DAY = 86_400_000

/** A YYYY-MM-DD within two years of today, or a 400 naming the field. */
export function assertNearDate(value: unknown, field: string): string {
  if (!isCalendarDate(value)) {
    throw createError({ statusCode: 400, message: `${field}: enter a date (YYYY-MM-DD).` })
  }
  if (Math.abs(Date.parse(`${value}T00:00:00Z`) - Date.now()) / MS_PER_DAY > MAX_DAYS_FROM_TODAY) {
    throw createError({ statusCode: 400, message: `${field}: ${value} is more than two years from today.` })
  }
  return value
}

/** Nobody working today started before this; a year typed wrong ("0219", "1016") did. */
const EARLIEST_START = '1960-01-01'

/** The day someone started, or became an employee: may be cleared ('' or null → null), any year back, two ahead at most. */
export function optionalStartDate(value: unknown, field: string): string | null {
  if (value == null || value === '') return null
  if (isCalendarDate(value) && value < new Date().toISOString().slice(0, 10)) {
    if (value < EARLIEST_START) throw createError({ statusCode: 400, message: `${field}: check the year in ${value}.` })
    return value
  }
  return assertNearDate(value, field)
}

export interface SeparationInput {
  last_day: string
  reason: SeparationReason
  notes: string | null
}

/** The `separation` part of a deactivating PUT, checked; 400 says what's missing. */
export function readSeparationInput(raw: any): SeparationInput {
  if (!raw || typeof raw !== 'object') {
    throw createError({ statusCode: 400, message: 'Deactivating someone needs their last day and why they left.' })
  }
  const last_day = assertNearDate(raw.last_day, 'Last day worked')
  if (!isSeparationReason(raw.reason)) {
    throw createError({ statusCode: 400, message: 'Pick why they are leaving.' })
  }
  const notes = typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : null
  if (notes && notes.length > MAX_SEPARATION_NOTES) {
    throw createError({ statusCode: 400, message: `The note can be at most ${MAX_SEPARATION_NOTES} characters.` })
  }
  return { last_day, reason: raw.reason, notes }
}

export async function recordSeparation(
  db: Queryable,
  opts: { teamId: string; employeeId: string; input: SeparationInput; wasContractor: boolean; actor: AuthUser }
): Promise<void> {
  const { teamId, employeeId, input, wasContractor, actor } = opts
  await db.query(
    `INSERT INTO employee_separations
       (team_id, employee_id, last_day, reason, was_contractor, notes, recorded_by, recorded_by_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [teamId, employeeId, input.last_day, input.reason, wasContractor, input.notes, actor.id, actor.full_name || actor.email]
  )
}

/**
 * Reactivating someone. If they hadn't actually gone yet (last day today or later)
 * or the leaving was recorded today, it was a mistake undone: the record is removed.
 * Otherwise they left and came back, and the record keeps that, dated today.
 */
export async function reopenSeparation(
  db: Queryable,
  opts: { teamId: string; employeeId: string; today: string }
): Promise<void> {
  const { teamId, employeeId, today } = opts
  const open = (await db.query(
    `SELECT id, last_day::text AS last_day, created_at FROM employee_separations
     WHERE team_id = $1 AND employee_id = $2 AND reactivated_on IS NULL
     ORDER BY last_day DESC, created_at DESC LIMIT 1`,
    [teamId, employeeId]
  )).rows[0]
  if (!open) return
  const tz = await teamTimeZone(db, teamId)
  const undone = await db.query(
    `DELETE FROM employee_separations
     WHERE id = $1 AND (last_day >= $2::date OR (created_at AT TIME ZONE $3)::date = $2::date)
     RETURNING id`,
    [open.id, today, tz]
  )
  if (!undone.rows.length) {
    await db.query('UPDATE employee_separations SET reactivated_on = $2 WHERE id = $1', [open.id, today])
  }
}
