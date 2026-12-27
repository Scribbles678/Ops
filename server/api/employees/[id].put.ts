import { transaction } from '../../utils/db'
import { requireTeamLead, getTeamFilter } from '../../utils/authorize'
import { normalizeUpi, isUpiTaken, upiTakenError } from '../../utils/upi'
import { assertShiftOnTeam } from '../../utils/teamOwnership'
import { teamToday } from '../../utils/teamTime'
import {
  EMPLOYEE_DATES_AS_TEXT, optionalStartDate, readSeparationInput, recordSeparation, reopenSeparation,
} from '../../utils/separations'

export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const teamId = getTeamFilter(user)
  const id = getRouterParam(event, 'id')
  const body = await readBody(event)
  const { first_name, last_name, shift_id, is_active } = body
  // Only touch a nullable field when the caller actually sent it. Two callers
  // send different subsets: the shift dropdown on the training tab PUTs
  // { shift_id } alone (null to clear it), and the Add/Edit form PUTs name, UPI
  // and active with NO shift. Until Sep 2026 shift_id was written unconditionally,
  // so saving someone's name from the form silently cleared their shift — and the
  // builder then dropped them with "1 person has no shift assigned".
  const sent = (k: string) => Object.prototype.hasOwnProperty.call(body ?? {}, k)
  const shiftSent = sent('shift_id')
  const upiSent = sent('upi')
  const upi = upiSent ? normalizeUpi(body.upi) : null
  if (shiftSent) await assertShiftOnTeam(shift_id, teamId)
  // Site Metrics fields (migration 036): contractor or employee, and the start date.
  const startSent = sent('start_date')
  const startDate = startSent ? optionalStartDate(body.start_date, 'Start date') : null
  if (sent('is_contractor') && typeof body.is_contractor !== 'boolean') {
    throw createError({ statusCode: 400, message: 'is_contractor must be true or false' })
  }

  try {
    return await transaction(async (client) => {
      const current = (await client.query(
        'SELECT * FROM employees WHERE id = $1 AND team_id = $2 FOR UPDATE',
        [id, teamId]
      )).rows[0]
      if (!current) {
        throw createError({ statusCode: 404, message: 'Employee not found' })
      }
      const today = await teamToday(client, teamId)

      // A contractor hired on: dated (default today), so Site Metrics counts them as a
      // contractor before that day and an employee from it. Marking someone a
      // contractor again (a correction) clears the date.
      const contractorChanged = sent('is_contractor') && body.is_contractor !== current.is_contractor
      const isContractor: boolean = contractorChanged ? body.is_contractor : current.is_contractor
      const becameEmployeeOn = contractorChanged && !isContractor
        ? optionalStartDate(body.became_employee_on, 'Became an employee on') ?? today
        : null

      // Leaving the team needs a last day and a reason; coming back reopens the record.
      const deactivating = is_active === false && current.is_active
      const reactivating = is_active === true && !current.is_active
      const separation = deactivating ? readSeparationInput(body.separation) : null

      const result = await client.query(
        `UPDATE employees
           SET first_name = COALESCE($1, first_name),
               last_name  = COALESCE($2, last_name),
               shift_id   = CASE WHEN $8::boolean THEN $3::uuid ELSE shift_id END,
               is_active  = COALESCE($4, is_active),
               upi        = CASE WHEN $6::boolean THEN $7::text ELSE upi END,
               start_date = CASE WHEN $10::boolean THEN $11::date ELSE start_date END,
               is_contractor      = CASE WHEN $12::boolean THEN $13::boolean ELSE is_contractor END,
               became_employee_on = CASE WHEN $12::boolean THEN $14::date ELSE became_employee_on END,
               updated_at = NOW()
         WHERE id = $5 AND team_id = $9
         RETURNING *, ${EMPLOYEE_DATES_AS_TEXT}`,
        [
          first_name ?? null, last_name ?? null, shift_id || null, is_active ?? null, id, upiSent, upi, shiftSent,
          teamId, startSent, startDate, contractorChanged, isContractor, becameEmployeeOn,
        ]
      )
      const saved = result.rows[0]

      if (separation) {
        await recordSeparation(client, { teamId, employeeId: saved.id, input: separation, wasContractor: isContractor, actor: user })
      } else if (reactivating) {
        await reopenSeparation(client, { teamId, employeeId: saved.id, today })
      }
      return saved
    })
  } catch (e: any) {
    if (isUpiTaken(e)) throw await upiTakenError(upi, teamId)
    throw e
  }
})
