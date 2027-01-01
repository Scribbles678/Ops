import { transaction } from '../../../utils/db'
import { requireTeamLead, getTeamFilter } from '../../../utils/authorize'
import { logChange, employeeDisplayName, describeNote } from '../../../utils/auditLog'
import { BY_SUPERVISOR } from '../../../utils/performanceNotes'
import { canManageTeam } from '../../../../utils/roles'

/** Delete a performance note. Team Lead and up, team-scoped; a supervisor's note isn't there for a lead. */
export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const teamId = getTeamFilter(user)
  const id = getRouterParam(event, 'id')

  await transaction(async (client) => {
    const existing = await client.query(
      `SELECT pn.id, pn.employee_id, pn.note_date::text AS note_date, pn.category, pn.body, pn.tag, pn.team_id,
              ${BY_SUPERVISOR} AS supervisors_only
       FROM performance_notes pn LEFT JOIN user_profiles u ON u.id = pn.created_by WHERE pn.id = $1`,
      [id]
    )
    const { supervisors_only, ...row } = existing.rows[0] ?? {}
    if (!row.id || (teamId && row.team_id !== teamId) || (supervisors_only && !canManageTeam(user))) {
      throw createError({ statusCode: 404, message: 'Note not found' })
    }
    await client.query('DELETE FROM performance_notes WHERE id = $1', [id])

    const who = await employeeDisplayName(client, row.employee_id)
    await logChange(client, {
      teamId: row.team_id,
      actor: user,
      action: 'delete',
      entity: 'performance_note',
      entityId: row.id,
      employeeId: row.employee_id,
      employeeName: who,
      summary: `Deleted a ${describeNote(row)} for ${who}`,
      before: row,
    })
  })
  return { success: true }
})
