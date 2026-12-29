import { transaction } from '../../../utils/db'
import { requireSupervisor, getWriteTeamId } from '../../../utils/authorize'
import { logChange, employeeDisplayName, shortDate } from '../../../utils/auditLog'
import { isUuid } from '../../../utils/leave'

/** Take a wrong mark off someone's late history (a mis-tap found later). Supervisor and up, logged. */
export default defineEventHandler(async (event) => {
  const user = requireSupervisor(event)
  const teamId = getWriteTeamId(user)
  const id = getRouterParam(event, 'id')
  if (!isUuid(id)) throw createError({ statusCode: 404, message: 'Attendance mark not found' })

  await transaction(async (client) => {
    const row = (await client.query(
      `DELETE FROM attendance_marks m USING attendance_checks c
       WHERE m.id = $1 AND m.team_id = $2 AND c.id = m.check_id
       RETURNING m.*, c.check_date::text AS check_date, c.shift_name`,
      [id, teamId]
    )).rows[0]
    if (!row) throw createError({ statusCode: 404, message: 'Attendance mark not found' })
    const who = await employeeDisplayName(client, row.employee_id)
    await logChange(client, {
      teamId, actor: user, action: 'delete', entity: 'attendance_mark', entityId: row.id,
      employeeId: row.employee_id, employeeName: who,
      summary: `Removed ${who}'s ${row.here_at ? 'late arrival' : '"Not here"'} at the ${row.shift_name ?? 'roll call'} stand-up on ${shortDate(row.check_date)}`,
      before: row,
    })
  })
  return { success: true }
})
