import { query, transaction } from '../../utils/db'
import { requireTeamLead, getWriteTeamId } from '../../utils/authorize'
import { assertEmployeeOnTeam, assertJobFunctionsOnTeam } from '../../utils/teamOwnership'
import { checkedBlocks } from '../../utils/requiredAssignments'

interface BlockInput {
  start_time: string
  end_time: string
  job_function_id: string
}

export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  const teamId = getWriteTeamId(user)
  const body = await readBody(event)
  const {
    employee_id,
    job_function_id,
    am_job_function_id,
    pm_job_function_id,
    is_required = false,
    priority = 0,
    notes,
    blocks,
  } = body as {
    employee_id?: string
    job_function_id?: string
    am_job_function_id?: string | null
    pm_job_function_id?: string | null
    is_required?: boolean
    priority?: number
    notes?: string | null
    blocks?: BlockInput[]
  }

  // The base job_function_id is the first block's function when blocks are used,
  // else the explicitly-passed one (legacy am/pm path). It's NOT NULL.
  const sentBlocks = Array.isArray(blocks) ? blocks : []
  const baseJfId = sentBlocks.find((b) => b?.job_function_id)?.job_function_id ?? job_function_id
  if (!employee_id || !baseJfId) {
    throw createError({ statusCode: 400, message: 'employee_id and at least one job function (block) are required' })
  }
  // The person and every job named must be this team's. Before Sep 2026 another
  // team's employee could be linked here, and the list then handed back that
  // person's whole record.
  await assertEmployeeOnTeam(employee_id, teamId)
  await assertJobFunctionsOnTeam(
    [baseJfId, am_job_function_id, pm_job_function_id, ...sentBlocks.map((b) => b?.job_function_id)].filter(Boolean) as string[],
    teamId
  )
  const validBlocks = sentBlocks.length ? await checkedBlocks({ query }, teamId, employee_id, sentBlocks) : []

  const result = await transaction(async (client) => {
    // One row per person: the builder can only honour one of two that overlap. The lock
    // makes a double click wait its turn and find the first one's row.
    const who = await client.query('SELECT first_name, last_name FROM employees WHERE id = $1 AND team_id = $2 FOR UPDATE', [employee_id, teamId])
    const already = await client.query('SELECT 1 FROM preferred_assignments WHERE employee_id = $1 AND team_id = $2', [employee_id, teamId])
    if (already.rows.length) {
      const { first_name, last_name } = (who.rows as any[])[0]
      throw createError({ statusCode: 409, message: `${first_name} ${last_name} already has a required assignment. Edit that one instead.` })
    }
    const inserted = await client.query(
      `INSERT INTO preferred_assignments (employee_id, job_function_id, am_job_function_id, pm_job_function_id, is_required, priority, notes, team_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [
        employee_id, baseJfId,
        validBlocks.length ? null : (am_job_function_id ?? null),
        validBlocks.length ? null : (pm_job_function_id ?? null),
        is_required, priority, notes ?? null, teamId ?? null,
      ]
    )
    const pa = (inserted.rows as any[])[0]

    for (const b of validBlocks) {
      await client.query(
        `INSERT INTO preferred_assignment_blocks (preferred_assignment_id, start_time, end_time, job_function_id, team_id)
         VALUES ($1,$2,$3,$4,$5)`,
        [pa.id, b.start_time, b.end_time, b.job_function_id, teamId ?? null]
      )
    }
    return pa
  })

  return result
})
