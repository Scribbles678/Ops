import { transaction } from '../../utils/db'
import { requireTeamLead, getWriteTeamId } from '../../utils/authorize'
import { attendanceOn } from '../../utils/attendance'
import { assertEmployeesOnTeam, assertShiftOnTeam } from '../../utils/teamOwnership'
import { teamTimeZone } from '../../utils/teamTime'
import { isUuid } from '../../utils/leave'
import { getTZISODate } from '../../../utils/localDate'
import { MARK_STATES, type MarkState } from '../../../utils/attendance'

/** A phone that lost its Wi-Fi sends its taps when it's back; older than this they're refused. */
const MAX_SECONDS_AGO = 12 * 3600
const MAX_MARKS = 1000

interface MarkBody {
  kind: 'shift' | 'roll_call'
  /** kind 'shift' */
  shift_id?: string
  /** kind 'roll_call': made up by the phone, so a roll call can start with no Wi-Fi. */
  check_id?: string
  /** seconds_ago, not a time: a tablet's own clock can be wrong. */
  marks: { employee_id: string; state: MarkState; seconds_ago: number }[]
}

/**
 * Mark people Here or Not here. Team Lead and up, their own team, on the day itself. The
 * first mark starts the check; sending the same taps twice changes nothing. Here after
 * Not here keeps both times (came late), and undoing Here leaves Not here. Two leads
 * marking at once: the first Here stands, and Not here never overrides one.
 */
export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const teamId = getWriteTeamId(user)
  const { kind, shift_id, check_id, marks } = ((await readBody(event)) ?? {}) as MarkBody
  const bad = (message: string) => createError({ statusCode: 400, message })
  if (kind !== 'shift' && kind !== 'roll_call') throw bad('kind must be shift or roll_call')
  if (kind === 'shift' ? !isUuid(shift_id) : !isUuid(check_id)) throw bad(kind === 'shift' ? 'shift_id is required' : 'check_id is required')
  if (!Array.isArray(marks) || !marks.length || marks.length > MAX_MARKS) throw bad('marks must list 1 to 1000 people')
  for (const m of marks) {
    if (!isUuid(m?.employee_id) || !MARK_STATES.includes(m.state)) throw bad('Each mark needs a person and here, not_here, undo_here or undo_not_here')
    if (typeof m.seconds_ago !== 'number' || !(m.seconds_ago >= 0 && m.seconds_ago <= MAX_SECONDS_AGO)) throw bad('This attendance is from too long ago to save.')
  }
  await assertEmployeesOnTeam(marks.map((m) => m.employee_id), teamId)
  if (kind === 'shift') await assertShiftOnTeam(shift_id, teamId)

  const now = Date.now()
  const at = (m: { seconds_ago: number }) => new Date(now - m.seconds_ago * 1000)
  const first = at(marks.reduce((a, b) => (a.seconds_ago >= b.seconds_ago ? a : b)))
  const by = user.full_name || user.username || user.email

  return transaction(async (client) => {
    const date = getTZISODate(await teamTimeZone(client, teamId), first)
    let id: string
    if (kind === 'shift') {
      id = (await client.query(
        `INSERT INTO attendance_checks (team_id, kind, check_date, shift_id, shift_name, shift_start, started_at, started_by, started_by_name)
         SELECT team_id, 'shift', $2, id, name, start_time, $3, $4, $5 FROM shifts WHERE id = $6 AND team_id = $1
         ON CONFLICT (team_id, check_date, shift_id) WHERE kind = 'shift'
           DO UPDATE SET started_at = LEAST(attendance_checks.started_at, EXCLUDED.started_at)
         RETURNING id`,
        [teamId, date, first, user.id, by, shift_id]
      )).rows[0].id
    } else {
      await client.query(
        `INSERT INTO attendance_checks (id, team_id, kind, check_date, started_at, started_by, started_by_name)
         VALUES ($1, $2, 'roll_call', $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING`,
        [check_id, teamId, date, first, user.id, by]
      )
      const mine = await client.query(`SELECT 1 FROM attendance_checks WHERE id = $1 AND team_id = $2 AND kind = 'roll_call'`, [check_id, teamId])
      if (!mine.rows[0]) throw createError({ statusCode: 404, message: 'Roll call not found' })
      id = check_id!
    }

    for (const m of marks) {
      if (m.state === 'undo_here') {
        await client.query('DELETE FROM attendance_marks WHERE check_id = $1 AND employee_id = $2 AND not_here_at IS NULL', [id, m.employee_id])
        await client.query('UPDATE attendance_marks SET here_at = NULL WHERE check_id = $1 AND employee_id = $2', [id, m.employee_id])
        continue
      }
      if (m.state === 'undo_not_here') {
        await client.query('DELETE FROM attendance_marks WHERE check_id = $1 AND employee_id = $2 AND here_at IS NULL', [id, m.employee_id])
        continue
      }
      const here = m.state === 'here'
      await client.query(
        `INSERT INTO attendance_marks (check_id, employee_id, team_id, here_at, not_here_at, marked_by, marked_by_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (check_id, employee_id) DO UPDATE SET
           here_at = COALESCE(attendance_marks.here_at, EXCLUDED.here_at),
           not_here_at = CASE WHEN attendance_marks.here_at IS NULL THEN COALESCE(attendance_marks.not_here_at, EXCLUDED.not_here_at) ELSE attendance_marks.not_here_at END`,
        [id, m.employee_id, teamId, here ? at(m) : null, here ? null : at(m), user.id, by]
      )
    }
    return (await attendanceOn(client, teamId, date, id))[0]
  })
})
