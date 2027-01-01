import { dueAt, readMark, type AttendanceCheck, type MarkMeaning } from '../../utils/attendance'
import { describePto, ptoTimeToMinutes, type PtoDescription } from '../../utils/ptoDisplay'
import { isWorkingDay, openWeekendDays } from '../../utils/requestRuleSettings'
import { addDaysISO } from '../../utils/supplyMath'
import { LOOK_BACK_DAYS, type AttendanceDay, type StandUp } from '../../utils/employeeOverview'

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

type Period = { teamId: string; from: string; to: string; timeZone: string }
type Off = PtoDescription & { callIn: boolean }

/**
 * Every stand-up in a period, one person's or the whole team's, newest first, and what they
 * had off. A day they were off all day (a call-in recorded after they were marked Not here,
 * usually) is an absence, not a lateness: left out.
 */
async function standUps(db: Queryable, { teamId, from, to, timeZone }: Period, employeeId: string | null) {
  const params = [teamId, from, to, employeeId]
  const mine = '($4::uuid IS NULL OR employee_id = $4::uuid)'
  const [marks, pto, leaves] = await Promise.all([
    db.query(
      `SELECT m.id, m.employee_id, c.check_date::text AS date, c.shift_name, c.shift_start::text AS shift_start, m.not_here_at, m.here_at, m.marked_by_name
       FROM attendance_marks m JOIN attendance_checks c ON c.id = m.check_id
       WHERE m.team_id = $1 AND c.kind = 'shift' AND c.check_date BETWEEN $2 AND $3 AND ${mine}
       ORDER BY c.check_date DESC, c.shift_start DESC`, params),
    db.query(
      `SELECT employee_id, pto_date::text AS date, pto_type, start_time, end_time FROM pto_days
       WHERE team_id = $1 AND pto_date BETWEEN $2 AND $3 AND ${mine}`, params),
    db.query(
      `SELECT employee_id, start_date::text AS s, COALESCE(end_date::text, '9999-12-31') AS e FROM employee_leaves
       WHERE team_id = $1 AND start_date <= $3 AND (end_date IS NULL OR end_date >= $2) AND ${mine}`, params),
  ])
  const offOn = new Map<string, Off[]>()
  for (const p of pto.rows) {
    const d = describePto(p)
    const key = `${p.employee_id}|${p.date}`
    if (d) offOn.set(key, [...(offOn.get(key) ?? []), { ...d, callIn: p.pto_type === 'call_in' }])
  }
  const off = (id: string, date: string) => offOn.get(`${id}|${date}`) ?? []
  const onLeave = (id: string, date: string) => leaves.rows.some((l) => l.employee_id === id && l.s <= date && date <= l.e)
  const list: StandUp[] = []
  for (const m of marks.rows) {
    const theirs = off(m.employee_id, m.date)
    if (theirs.some((d) => d.allDay) || onLeave(m.employee_id, m.date)) continue
    list.push({
      id: m.id, date: m.date, shift: m.shift_name, notHereAt: m.not_here_at, hereAt: m.here_at, by: m.marked_by_name, partOff: theirs.length > 0,
      meaning: readMark(m, dueAt(ptoTimeToMinutes(m.shift_start) ?? 0, theirs), timeZone),
    })
  }
  return { list, off, onLeave }
}

const tally = (list: StandUp[]) => ({
  onTime: list.filter((s) => s.meaning.kind === 'on_time').length,
  late: list.filter((s) => s.meaning.kind === 'late').length,
  /** Of `late`, the ones past the grace minutes. */
  overGrace: list.filter((s) => s.meaning.kind === 'late' && s.meaning.overGrace).length,
  notHere: list.filter((s) => s.meaning.kind === 'not_here').length,
})

/**
 * One person's stand-ups: the period's counts beside their team's, the ones that weren't on
 * time, every working day since the team first took attendance (newest first), and what a
 * supervisor may still want to do something about.
 */
export async function attendanceHistory(
  db: Queryable,
  opts: Period & { employeeId: string; today: string; startDate: string | null; lastDay: string | null }
) {
  const { teamId, employeeId, today, startDate, lastDay, timeZone } = opts
  const team = (await db.query(
    `SELECT (SELECT min(check_date)::text FROM attendance_checks WHERE team_id = t.id AND kind = 'shift') AS first,
            (SELECT setting_value FROM team_settings WHERE team_id = t.id AND setting_key = 'open_weekend_days') AS open_weekend,
            ARRAY(SELECT day::text FROM supply_closed_days c WHERE c.site_id = t.site_id) AS closed
     FROM teams t WHERE t.id = $1`, [teamId]
  )).rows[0]
  const latest = (...days: (string | null)[]) => days.filter((d): d is string => !!d).sort().at(-1)!
  const earliest = (...days: (string | null)[]) => days.filter((d): d is string => !!d).sort()[0]!
  // Nothing was taken before the team's first stand-up: "All" asks from the year 2000.
  const from = latest(opts.from, team?.first ?? addDaysISO(today, 1))
  const period = { teamId, from, to: opts.to, timeZone }
  const recent = { teamId, from: addDaysISO(today, -LOOK_BACK_DAYS), to: today, timeZone }
  const [mine, everyone, lately, points] = await Promise.all([
    standUps(db, period, employeeId),
    standUps(db, period, null),
    standUps(db, recent, employeeId),
    db.query('SELECT point_date::text AS date FROM attendance_points WHERE employee_id = $1 AND team_id = $2 AND point_date BETWEEN $3 AND $4', [employeeId, teamId, recent.from, recent.to]),
  ])

  const days: AttendanceDay[] = []
  const open = openWeekendDays(team?.open_weekend)
  for (let date = earliest(opts.to, today, lastDay); date >= latest(from, startDate); date = addDaysISO(date, -1)) {
    const mark = mine.list.find((s) => s.date === date)
    const off = mine.off(employeeId, date).filter((d) => d.allDay)
    if (mark) days.push({ date, state: mark.meaning.kind, ...(mark.meaning.kind === 'late' ? { minutes: mark.meaning.minutes } : {}) })
    else if (!isWorkingDay(date, open)) continue
    else if (team?.closed.includes(date)) days.push({ date, state: 'closed' })
    else if (mine.onLeave(employeeId, date)) days.push({ date, state: 'leave' })
    else if (off.length) days.push({ date, state: off.some((d) => d.callIn) ? 'call_in' : 'off' })
    else days.push({ date, state: 'not_taken' })
  }

  const given = new Set(points.rows.map((p) => p.date))
  return {
    ...tally(mine.list),
    entries: mine.list.filter((s) => s.meaning.kind !== 'on_time'),
    team: tally(everyone.list),
    days,
    /** Late past the grace minutes with no point that day, or Not here with nothing recorded for it. */
    toLookAt: lately.list.filter((s) => (s.meaning.kind === 'late' ? s.meaning.overGrace && !given.has(s.date) : s.meaning.kind === 'not_here' && !s.partOff)),
  }
}
