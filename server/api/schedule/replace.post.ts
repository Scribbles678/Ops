import { query, transaction } from '../../utils/db'
import { requireTeamLead, getWriteTeamId } from '../../utils/authorize'
import { assertScheduleRowsOnTeam } from '../../utils/teamOwnership'
import { recordScheduleSave } from '../../utils/scheduleSaves'

export default defineEventHandler(async (event) => {
  const user = requireTeamLead(event)
  // Use the writer's own team for BOTH the delete-scope and the insert stamp so a
  // super admin replacing their team's schedule can't wipe another team's day.
  const teamId = getWriteTeamId(user)
  const body = await readBody(event)
  const { date, assignments, seen_ids } = body as {
    date: string
    /** The rows that were on the lead's screen. Sent by the Schedule page; the builder asks first instead. */
    seen_ids?: string[]
    assignments: Array<{
      employee_id: string
      job_function_id: string
      shift_id: string
      schedule_date: string
      start_time: string
      end_time: string
      assignment_order?: number
    }>
  }

  if (!date) {
    throw createError({ statusCode: 400, message: 'date is required' })
  }

  if (!Array.isArray(assignments)) {
    throw createError({ statusCode: 400, message: 'assignments array is required' })
  }
  // Checked before the day is deleted, so a refused save changes nothing.
  await assertScheduleRowsOnTeam(assignments, teamId)

  try {
    const inserted = await transaction(async (client) => {
      // One save of a day at a time. If the day isn't the one this lead was looking at,
      // somebody else saved it meanwhile: replacing it would undo their work without a word.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`schedule:${teamId}:${date}`])
      if (Array.isArray(seen_ids)) {
        const now = await client.query('SELECT id FROM schedule_assignments WHERE schedule_date = $1 AND team_id = $2', [date, teamId])
        const seen = new Set(seen_ids)
        if (now.rows.length !== seen.size || now.rows.some((r: any) => !seen.has(r.id))) {
          const last = (await client.query('SELECT saved_at, saved_by_name FROM schedule_saves WHERE team_id = $1 AND schedule_date = $2', [teamId, date])).rows[0]
          throw createError({
            statusCode: 409,
            message: `${last?.saved_by_name ?? 'Someone'} changed this day after you opened it.`,
            data: { saved_by: last?.saved_by_name ?? null, saved_at: last?.saved_at ?? null },
          })
        }
      }
      await recordScheduleSave(client, teamId, date, user)

      // 1. Delete existing assignments for this date (same logic as [date].delete.ts)
      let deleteSql = `DELETE FROM schedule_assignments WHERE schedule_date = $1`
      const deleteParams: unknown[] = [date]
      if (teamId) {
        deleteParams.push(teamId)
        deleteSql += ` AND team_id = $${deleteParams.length}`
      }
      await client.query(deleteSql, deleteParams)

      // 2. If no assignments, we're done (replace with empty)
      if (assignments.length === 0) {
        return []
      }

      // 3. Insert each assignment (same validation as assignments-batch)
      const results: any[] = []
      for (let i = 0; i < assignments.length; i++) {
        const a = assignments[i]!
        const { employee_id, job_function_id, shift_id, schedule_date, start_time, end_time, assignment_order = 1 } = a
        if (!employee_id || !job_function_id || !shift_id || !schedule_date || !start_time || !end_time) {
          throw createError({
            statusCode: 400,
            message: `Assignment ${i + 1}: Each assignment must have employee_id, job_function_id, shift_id, schedule_date, start_time, end_time`
          })
        }
        try {
          const result = await client.query(
            `INSERT INTO schedule_assignments
               (employee_id, job_function_id, shift_id, schedule_date, start_time, end_time, assignment_order, team_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             RETURNING *`,
            [employee_id, job_function_id, shift_id, schedule_date, start_time, end_time, assignment_order, teamId ?? null]
          )
          results.push(result.rows[0])
        } catch (insertErr: any) {
          const dbMsg = insertErr?.message || String(insertErr)
          console.error(`[schedule-replace] Assignment ${i + 1} failed:`, insertErr)
          // Whose row it was: "not trained for this job" helps nobody without the name.
          const who = (await query('SELECT first_name, last_name FROM employees WHERE id = $1 AND team_id = $2', [employee_id, teamId]).catch(() => null))?.rows[0]
          throw createError({
            statusCode: 500,
            message: `Assignment ${i + 1} of ${assignments.length}${who ? ` (${who.first_name} ${who.last_name}, ${start_time}–${end_time})` : ''} failed: ${dbMsg}`
          })
        }
      }
      return results
    })
    return { inserted, count: inserted.length }
  } catch (e: any) {
    if (e.statusCode) {
      throw e
    }
    const msg =
      e?.message ||
      e?.data?.message ||
      e?.cause?.message ||
      (typeof e === 'string' ? e : 'Failed to replace schedule')
    console.error('[schedule-replace] Error:', e)
    throw createError({ statusCode: 500, message: msg })
  }
})
