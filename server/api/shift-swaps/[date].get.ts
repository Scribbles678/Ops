import { query } from '../../utils/db'
import { requireAuth, getTeamFilter } from '../../utils/authorize'
import { boardPerson, isSharedScreen } from '../../utils/boardView'

export default defineEventHandler(async (event) => {
  const user = requireAuth(event)
  const teamId = getTeamFilter(user)
  const date = getRouterParam(event, 'date')

  let sql = `
    SELECT ss.*,
      to_jsonb(e.*) - 'upi' AS employee,
      row_to_json(os.*) AS original_shift,
      row_to_json(ns.*) AS swapped_shift
    FROM shift_swaps ss
    LEFT JOIN employees e ON e.id = ss.employee_id
    LEFT JOIN shifts os ON os.id = ss.original_shift_id
    LEFT JOIN shifts ns ON ns.id = ss.swapped_shift_id
    WHERE ss.swap_date = $1`

  const params: unknown[] = [date]

  if (teamId) {
    params.push(teamId)
    sql += ` AND ss.team_id = $${params.length}`
  }

  const result = await query(sql, params)
  // The kiosk gets who swapped and the shifts, not the note or the rest of their record.
  if (isSharedScreen(user)) return result.rows.map(({ notes, employee, ...rest }: any) => ({ ...rest, employee: boardPerson(employee) }))
  return result.rows
})
