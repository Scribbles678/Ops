/**
 * Saving an uploaded pick-error log, undoing it, and the rate (docs/ERROR-LOG.md).
 * The browser reads the file (utils/errorLog.ts) and sends only this team's rows.
 */
import { createHash } from 'node:crypto'
import type { AuthUser } from './authorize'
import { logChange } from './auditLog'
import { teamToday } from './teamTime'
import { isCalendarDate } from '../../utils/localDate'
import { errorRate, type ErrorRate, type RateRow } from '../../utils/errorRate'
import { pairEdited, type LoggedError } from '../../utils/errorLogMatch'

interface Db { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }> }

const MAX_ROWS = 50_000
const MAX_SPANS = 500
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const bad = (message: string) => createError({ statusCode: 400, message })
const text = (v: unknown, max: number) => String(v ?? '').slice(0, max)

export interface UploadBody {
  rows: { username: string; date: string; type: string; operation: string; delivery: string; comment: string }[]
  covers: { from: string; to: string }[]
  /** username → employee id, or null for "not on this team". */
  people: Record<string, string | null>
  /** operation → job function id, or null for "no job". */
  jobs: Record<string, string | null>
  /** Take away saved rows that are no longer in the log. */
  remove: boolean
}
interface NewRow extends LoggedError { key: string }
interface SavedRow extends LoggedError { id: string; key: string; /** On a day the log covers. */ covered: boolean }

const answers = (v: unknown, what: string): [string, string | null][] => {
  const list = Object.entries((v && typeof v === 'object' ? v : {}) as Record<string, unknown>)
  if (list.length > MAX_ROWS) throw bad(`Too many ${what}`)
  return list.map(([k, id]) => {
    if (id !== null && (typeof id !== 'string' || !UUID.test(id))) throw bad(`One of the ${what} isn't on your team`)
    return [text(k, 200).trim().toLowerCase(), id as string | null]
  })
}

/** What an upload would change. Nothing is saved here. Call inside the transaction that saves. */
export async function planUpload(db: Db, teamId: string, body: UploadBody) {
  if (!Array.isArray(body?.rows) || !Array.isArray(body?.covers) || !body.covers.length) throw bad('Nothing to upload')
  if (body.rows.length > MAX_ROWS || body.covers.length > MAX_SPANS) throw bad('That log is too long to upload in one go')
  const today = await teamToday(db, teamId)
  const day = (d: unknown) => { if (!isCalendarDate(d) || d > today) throw bad('A date in the log is not valid'); return d }
  const covers = `{${body.covers.map((c) => { if (day(c?.from) > day(c?.to)) throw bad('A date in the log is not valid'); return `[${c.from},${c.to}]` }).join(',')}}`
  const people = answers(body.people, 'people'), jobs = answers(body.jobs, 'jobs')
  for (const [table, list, what] of [['employees', people, 'people'], ['job_functions', jobs, 'jobs']] as const) {
    const ids = [...new Set(list.map(([, id]) => id).filter(Boolean))]
    const r = await db.query(`SELECT count(*)::int AS n FROM ${table} WHERE id = ANY($1::uuid[]) AND team_id = $2`, [ids, teamId])
    if (r.rows[0].n !== ids.length) throw bad(`One of the ${what} isn't on your team`)
  }

  const employeeOf = new Map(people)
  const rows: NewRow[] = body.rows.map((r) => {
    const employeeId = employeeOf.get(text(r?.username, 200).trim().toLowerCase())
    if (!employeeId) throw bad('A row in the log has nobody on your team')
    const row = { employeeId, date: day(r.date), type: text(r.type, 60), operation: text(r.operation, 200), delivery: text(r.delivery, 60), comment: text(r.comment, 2000) }
    return { ...row, key: createHash('sha256').update(JSON.stringify(Object.values(row)).toLowerCase()).digest('hex') }
  })

  // Same row, same number of times: already here. What's left over on either side is new, or gone from the log.
  const inLog = new Map<string, NewRow[]>()
  for (const r of rows) inLog.set(r.key, [...(inLog.get(r.key) ?? []), r])
  const take = (key: string) => !!inLog.get(key)?.pop()
  // Off the covered days, only one whose delivery is in the log: its date may have been put right.
  const saved: SavedRow[] = (await db.query(
    `SELECT id, log_key AS key, employee_id AS "employeeId", error_date::text AS date, COALESCE(error_type, '') AS type,
            COALESCE(log_operation, '') AS operation, COALESCE(delivery_number, '') AS delivery, COALESCE(notes, '') AS comment,
            error_date <@ $2::datemultirange AS covered
     FROM performance_errors
     WHERE team_id = $1 AND log_key IS NOT NULL AND (error_date <@ $2::datemultirange OR delivery_number = ANY($3::text[]))
     ORDER BY created_at, id`,
    [teamId, covers, [...new Set(rows.map((r) => r.delivery).filter(Boolean))]]
  )).rows
  const unmatched = saved.filter((s) => !take(s.key))
  // Deleted here: what it said is in the change log, for when its row is edited in Excel afterwards.
  const ignored: LoggedError[] = (await db.query(
    `SELECT i.log_key AS key, i.employee_id AS "employeeId", b->>'error_date' AS date, COALESCE(b->>'error_type', '') AS type,
            COALESCE(b->>'log_operation', '') AS operation, COALESCE(b->>'delivery_number', '') AS delivery, COALESCE(b->>'notes', '') AS comment
     FROM error_log_ignored i LEFT JOIN LATERAL (
       SELECT before AS b FROM audit_log
       WHERE employee_id = i.employee_id AND entity_type = 'performance_error' AND action = 'delete' AND before->>'log_key' = i.log_key LIMIT 1
     ) a ON true WHERE i.team_id = $1`, [teamId]
  )).rows.filter((i) => !take(i.key) && i.date)

  const edited = pairEdited(unmatched, [...inLog.values()].flat())
  const settled = new Set<LoggedError>(edited.flatMap((p) => [p.saved, p.row]))
  let added = [...inLog.values()].flat().filter((r) => !settled.has(r))
  // Only the very same delivery, one word changed at most: a new error must not vanish without a word.
  const stillDeleted = new Set<LoggedError>(pairEdited(ignored.filter((i) => i.delivery), added.filter((r) => r.delivery), 1).map((p) => p.row))
  added = added.filter((r) => !stillDeleted.has(r))
  // Nothing but a delivery number lost or rounded (0): what's saved is better.
  const corrected = edited.filter((p) => p.by > 0)
  return {
    covers, people, jobs, added, corrected,
    goneIds: unmatched.filter((s) => s.covered && !settled.has(s)).map((s) => s.id),
    kept: rows.length - added.length - corrected.length,
    savedBefore: saved.filter((s) => s.covered).length,
  }
}
type Plan = Awaited<ReturnType<typeof planUpload>>

/** The numbers and the list the check step shows. */
export async function describePlan(db: Db, plan: Plan) {
  const gone = (await db.query(
    `SELECT pe.id, e.last_name || ', ' || e.first_name AS employee, pe.error_date::text AS date, pe.error_type AS type, pe.notes AS comment
     FROM performance_errors pe JOIN employees e ON e.id = pe.employee_id
     WHERE pe.id = ANY($1::uuid[]) ORDER BY pe.error_date DESC LIMIT 100`,
    [plan.goneIds]
  )).rows
  return {
    added: plan.added.length,
    addedPeople: new Set(plan.added.map((r) => r.employeeId)).size,
    corrected: plan.corrected.length,
    kept: plan.kept,
    goneCount: plan.goneIds.length,
    gone,
    savedBefore: plan.savedBefore,
  }
}

const countWords = (n: number) => `${n} error${n === 1 ? '' : 's'}`

/** One change-log entry per person, so it shows on their own record. */
async function logPeople(db: Db, teamId: string, actor: AuthUser, action: 'add' | 'edit' | 'delete', ids: string[], say: (n: number, who: string) => string) {
  const r = await db.query(
    `SELECT e.id, e.first_name || ' ' || e.last_name AS who, count(*)::int AS n
     FROM unnest($1::uuid[]) x JOIN employees e ON e.id = x GROUP BY e.id ORDER BY 2`, [ids])
  for (const { id, who, n } of r.rows) {
    await logChange(db as any, { teamId, actor, action, entity: 'performance_error', entityId: null, employeeId: id, employeeName: who, summary: say(n, who) })
  }
}

/** Every uploaded row's job follows what was said about its Operation. */
const applyJobs = (db: Db, teamId: string) => db.query(
  `UPDATE performance_errors pe SET job_function_id = j.job_function_id FROM error_log_jobs j
   WHERE j.team_id = $1 AND pe.team_id = $1 AND pe.log_key IS NOT NULL AND lower(pe.log_operation) = j.operation
     AND pe.job_function_id IS DISTINCT FROM j.job_function_id`, [teamId])

/** One upload or undo at a time per team. */
export const lockUploads = (db: Db, teamId: string) => db.query(`SELECT pg_advisory_xact_lock(hashtext('error-uploads:' || $1))`, [teamId])

export async function saveUpload(db: Db, teamId: string, actor: AuthUser, plan: Plan, remove: boolean) {
  const gone = new Set(remove ? plan.goneIds : [])
  // A corrected error is taken out and put in as the log has it now, so Undo brings back the old one.
  const out = [...gone, ...plan.corrected.map((p) => p.saved.id)]
  const incoming = [...plan.added, ...plan.corrected.map((p) => p.row)]
  const takenOut = (await db.query('SELECT to_jsonb(pe) AS row FROM performance_errors pe WHERE id = ANY($1::uuid[])', [out])).rows.map((r) => r.row)
  const removed = takenOut.filter((r) => gone.has(r.id))
  const { id } = (await db.query(
    `INSERT INTO error_uploads (team_id, covers, added, removed, removed_rows, uploaded_by, uploaded_by_name)
     VALUES ($1, $2::datemultirange, $3, $4, $5, $6, $7) RETURNING id`,
    [teamId, plan.covers, plan.added.length, removed.length, JSON.stringify(takenOut), actor.id, actor.full_name || actor.username]
  )).rows[0]
  await db.query('DELETE FROM performance_errors WHERE id = ANY($1::uuid[])', [out])
  const column = <K extends keyof NewRow>(k: K) => incoming.map((r) => r[k])
  await db.query(
    `INSERT INTO performance_errors (employee_id, error_date, error_count, error_type, notes, log_operation, delivery_number, log_key, team_id, created_by, upload_id)
     SELECT e, d, 1, NULLIF(t, ''), NULLIF(c, ''), NULLIF(o, ''), NULLIF(n, ''), k, $8, $9, $10
     FROM unnest($1::uuid[], $2::date[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[]) AS x(e, d, t, c, o, n, k)`,
    [column('employeeId'), column('date'), column('type'), column('comment'), column('operation'), column('delivery'), column('key'), teamId, actor.id, id]
  )
  for (const [table, key, value, list] of [
    ['error_log_people', 'username', 'employee_id', plan.people], ['error_log_jobs', 'operation', 'job_function_id', plan.jobs],
  ] as const) {
    await db.query(
      `INSERT INTO ${table} (team_id, ${key}, ${value}, upload_id) SELECT $1, k, v, $2 FROM unnest($3::text[], $4::uuid[]) AS x(k, v)
       ON CONFLICT (team_id, ${key}) DO UPDATE SET ${value} = EXCLUDED.${value}, upload_id = EXCLUDED.upload_id
       WHERE ${table}.${value} IS DISTINCT FROM EXCLUDED.${value}`,
      [teamId, id, list.map(([k]) => k), list.map(([, v]) => v)]
    )
  }
  await applyJobs(db, teamId)
  const moved = plan.corrected.filter((p) => p.saved.employeeId !== p.row.employeeId)
  await logPeople(db, teamId, actor, 'add', plan.added.map((r) => r.employeeId), (n, who) => `Uploaded ${countWords(n)} for ${who} from the error log`)
  await logPeople(db, teamId, actor, 'delete', removed.map((r) => r.employee_id), (n, who) => `Removed ${countWords(n)} from ${who}: no longer in the uploaded error log`)
  await logPeople(db, teamId, actor, 'edit', plan.corrected.filter((p) => !moved.includes(p)).map((p) => p.row.employeeId), (n, who) => `Updated ${countWords(n)} for ${who}: changed in the error log`)
  await logPeople(db, teamId, actor, 'delete', moved.map((p) => p.saved.employeeId), (n, who) => `Removed ${countWords(n)} from ${who}: the error log now says somebody else`)
  await logPeople(db, teamId, actor, 'add', moved.map((p) => p.row.employeeId), (n, who) => `Uploaded ${countWords(n)} for ${who}: the error log said somebody else before`)
  return { id, added: plan.added.length, corrected: plan.corrected.length, removed: removed.length }
}

export async function lastUpload(db: Db, teamId: string) {
  return (await db.query(
    `SELECT id, added, removed, uploaded_at, uploaded_by_name, (upper(covers) - 1)::text AS through
     FROM error_uploads WHERE team_id = $1 ORDER BY uploaded_at DESC LIMIT 1`, [teamId]
  )).rows[0] ?? null
}

/** Put everything back as it was before the newest upload, its answers about people and jobs included. */
export async function undoUpload(db: Db, teamId: string, actor: AuthUser, id: string) {
  if ((await lastUpload(db, teamId))?.id !== id) throw createError({ statusCode: 409, message: 'Only the latest upload can be undone, and this one no longer is. Reload the page.' })
  const upload = (await db.query('SELECT removed_rows FROM error_uploads WHERE id = $1', [id])).rows[0]
  const added = (await db.query('DELETE FROM performance_errors WHERE upload_id = $1 RETURNING employee_id', [id])).rows
  const back = (await db.query(
    `INSERT INTO performance_errors (id, employee_id, job_function_id, error_date, error_count, error_type, notes, team_id, created_by, created_at, upload_id, log_key, log_operation, delivery_number)
     SELECT r.id, e.id, jf.id, r.error_date, r.error_count, r.error_type, r.notes, r.team_id, u.id, r.created_at, up.id, r.log_key, r.log_operation, r.delivery_number
     FROM jsonb_populate_recordset(NULL::performance_errors, $1) r
     JOIN employees e ON e.id = r.employee_id
     LEFT JOIN job_functions jf ON jf.id = r.job_function_id
     LEFT JOIN user_profiles u ON u.id = r.created_by
     LEFT JOIN error_uploads up ON up.id = r.upload_id
     RETURNING employee_id`, [JSON.stringify(upload.removed_rows)]
  )).rows
  // Jobs first said in this upload are unsaid: rows from earlier uploads lose them too, and are asked about again.
  await db.query(
    `UPDATE performance_errors pe SET job_function_id = NULL FROM error_log_jobs j
     WHERE j.upload_id = $1 AND pe.team_id = j.team_id AND pe.log_key IS NOT NULL AND lower(pe.log_operation) = j.operation`, [id])
  await db.query('DELETE FROM error_uploads WHERE id = $1', [id])
  await logPeople(db, teamId, actor, 'delete', added.map((r) => r.employee_id), (n, who) => `Took back ${countWords(n)} for ${who}: an error log upload was undone`)
  await logPeople(db, teamId, actor, 'add', back.map((r) => r.employee_id), (n, who) => `Put back ${countWords(n)} for ${who}: an error log upload was undone`)
  return { removed: added.length, restored: back.length }
}

/**
 * One person's errors per 100 scheduled hours, and the team's. Only days an uploaded log
 * covers, up to today; only jobs the team has an error on. null = no log uploaded yet.
 */
export async function personErrorRate(
  db: Db,
  p: { teamId: string; employeeId: string; from: string; to: string; today: string; assignments: string }
): Promise<(ErrorRate & { through: string; notCounted: number }) | null> {
  const covered = (await db.query(
    `SELECT range_agg(r)::text AS days, (upper(range_agg(r)) - 1)::text AS through
     FROM error_uploads, unnest(covers) r WHERE team_id = $1`, [p.teamId]
  )).rows[0]
  if (!covered.days) return null
  const params = [p.teamId, p.employeeId, p.from, p.to < p.today ? p.to : p.today, covered.days]
  const rows = (await db.query(
    `WITH tracked AS (
       SELECT id, name FROM job_functions WHERE team_id = $1
         AND id IN (SELECT job_function_id FROM performance_errors WHERE team_id = $1)
     ), both_kinds AS (
       SELECT a.employee_id, a.job_function_id, a.schedule_date AS day, EXTRACT(EPOCH FROM (a.end_time - a.start_time)) / 3600 AS hours, 0 AS errors
       FROM (${p.assignments}) a WHERE a.team_id = $1
       UNION ALL
       SELECT employee_id, job_function_id, error_date, 0, error_count FROM performance_errors WHERE team_id = $1
     )
     SELECT b.employee_id = $2 AS mine, t.id AS "jobId", t.name AS job, to_char(b.day, 'YYYY-MM') AS month,
            sum(b.hours)::float8 AS hours, sum(b.errors)::int AS errors
     FROM both_kinds b JOIN tracked t ON t.id = b.job_function_id
     WHERE b.day BETWEEN $3 AND $4 AND b.day <@ $5::datemultirange
     GROUP BY 1, 2, 3, 4`, params
  )).rows as RateRow[]
  const all = (await db.query(
    'SELECT COALESCE(sum(error_count), 0)::int AS n FROM performance_errors WHERE employee_id = $1 AND error_date BETWEEN $2 AND $3',
    [p.employeeId, p.from, p.to]
  )).rows[0].n
  const rate = errorRate(rows)
  return { ...rate, through: covered.through, notCounted: all - rate.errors }
}
