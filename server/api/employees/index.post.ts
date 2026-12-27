import { query } from '../../utils/db'
import { requireTeamLead, getWriteTeamId } from '../../utils/authorize'
import { normalizeUpi, isUpiTaken, upiTakenError } from '../../utils/upi'
import { assertShiftOnTeam } from '../../utils/teamOwnership'
import { EMPLOYEE_DATES_AS_TEXT, optionalStartDate } from '../../utils/separations'

export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const teamId = getWriteTeamId(user)
  const body = await readBody(event)
  const { first_name, last_name, shift_id, is_active = true } = body
  const upi = normalizeUpi(body.upi)
  // Site Metrics fields (migration 036).
  const startDate = optionalStartDate(body.start_date, 'Start date')
  const isContractor = body.is_contractor === true

  if (!first_name?.trim() || !last_name?.trim()) {
    throw createError({ statusCode: 400, message: 'first_name and last_name are required' })
  }
  await assertShiftOnTeam(shift_id, teamId)

  try {
    const result = await query(
      `INSERT INTO employees (first_name, last_name, shift_id, is_active, upi, team_id, start_date, is_contractor)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *, ${EMPLOYEE_DATES_AS_TEXT}`,
      [first_name.trim(), last_name.trim(), shift_id ?? null, is_active, upi, teamId ?? null, startDate, isContractor]
    )
    return result.rows[0]
  } catch (e: any) {
    if (isUpiTaken(e)) throw await upiTakenError(upi, teamId)
    throw e
  }
})
