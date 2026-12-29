import { dueAt, readMark, type AttendanceCheck, type MarkMeaning } from '../../utils/attendance'
import { describePto, ptoTimeToMinutes, type PtoDescription } from '../../utils/ptoDisplay'

/** Attendance checks and marks (migration 049). What a mark means: utils/attendance.ts. */
interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>
}

export async function attendanceOn(db: Queryable, teamId: string, date: string, checkId?: string): Promise<AttendanceCheck[]> {
  return (await db.query(
    `SELECT c.id, c.kind, c.shift_id, c.shift_name, c.shift_start::text AS shift_start, c.started_at, c.started_by_name,
            COALESCE(json_agg(json_build_object('id', m.id, 'employee_id', m.employee_id, 'not_here_at', m.not_here_at, 'here_at', m.here_at))
                     FILTER (WHERE m.id IS NOT NULL), '[]') AS marks
     FROM attendance_checks c LEFT JOIN attendance_marks m ON m.check_id = c.id
     WHERE c.team_id = $1 AND c.check_date = $2 AND ($3::uuid IS NULL OR c.id = $3::uuid)
     GROUP BY c.id ORDER BY c.started_at`,
    [teamId, date, checkId ?? null]
  )).rows
}

export interface AttendanceHistory {
  onTime: number
  late: number
  /** Of `late`, the ones past the grace minutes. */
  overGrace: number
  notHere: number
  entries: { id: string; date: string; shift: string; notHereAt: string; hereAt: string | null; meaning: MarkMeaning; by: string | null }[]
}

/**
 * One person's stand-ups in a period. A day they were off all day (a call-in recorded
 * after they were marked Not here, usually) is an absence, not a lateness: left out.
 */
export async function attendanceHistory(db: Queryable, opts: { teamId: string; employeeId: string; from: string; to: string; timeZone: string }): Promise<AttendanceHistory> {
  const { teamId, employeeId, from, to, timeZone } = opts
  const [marks, pto, leaves] = await Promise.all([
    db.query(
      `SELECT m.id, c.check_date::text AS date, c.shift_name, c.shift_start::text AS shift_start, m.not_here_at, m.here_at, m.marked_by_name
       FROM attendance_marks m JOIN attendance_checks c ON c.id = m.check_id
       WHERE m.employee_id = $1 AND m.team_id = $2 AND c.kind = 'shift' AND c.check_date BETWEEN $3 AND $4
       ORDER BY c.check_date DESC, c.shift_start DESC`,
      [employeeId, teamId, from, to]
    ),
    db.query(
      `SELECT pto_date::text AS date, pto_type, start_time, end_time FROM pto_days
       WHERE employee_id = $1 AND team_id = $2 AND pto_date BETWEEN $3 AND $4`,
      [employeeId, teamId, from, to]
    ),
    db.query(
      `SELECT start_date::text AS s, COALESCE(end_date::text, '9999-12-31') AS e FROM employee_leaves WHERE employee_id = $1 AND team_id = $2`,
      [employeeId, teamId]
    ),
  ])
  const out: AttendanceHistory = { onTime: 0, late: 0, overGrace: 0, notHere: 0, entries: [] }
  for (const m of marks.rows) {
    const off = pto.rows.filter((p) => p.date === m.date).map(describePto).filter((d): d is PtoDescription => d != null)
    if (off.some((d) => d.allDay) || leaves.rows.some((l) => l.s <= m.date && m.date <= l.e)) continue
    const meaning = readMark(m, dueAt(ptoTimeToMinutes(m.shift_start) ?? 0, off), timeZone)
    if (meaning.kind === 'on_time') { out.onTime++; continue }
    if (meaning.kind === 'late') { out.late++; if (meaning.overGrace) out.overGrace++ }
    else out.notHere++
    out.entries.push({ id: m.id, date: m.date, shift: m.shift_name, notHereAt: m.not_here_at, hereAt: m.here_at, meaning, by: m.marked_by_name })
  }
  return out
}
