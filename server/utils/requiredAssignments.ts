import { isBlankBlock, requiredAssignmentProblem, type RequiredBlock } from '../../utils/requiredAssignments'

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>
}

/**
 * The blocks to save, or a 400 that says what's wrong with them. Until Dec 2026 a block
 * missing its job or a time was dropped here and the rest saved without a word, and a job
 * the person can't do was stored for the builder to skip.
 */
export async function checkedBlocks(db: Queryable, teamId: string, employeeId: string, blocks: unknown[]): Promise<RequiredBlock[]> {
  const [person, training, jobs] = await Promise.all([
    db.query(
      `SELECT e.first_name, e.last_name, s.start_time, s.end_time
         FROM employees e LEFT JOIN shifts s ON s.id = e.shift_id
        WHERE e.id = $1 AND e.team_id = $2`,
      [employeeId, teamId]
    ),
    db.query('SELECT job_function_id FROM employee_training WHERE employee_id = $1 AND team_id = $2', [employeeId, teamId]),
    db.query('SELECT id, name, team_id FROM job_functions WHERE team_id = $1', [teamId]),
  ])
  const e = person.rows[0]
  if (!e) throw createError({ statusCode: 404, message: 'Employee not found' })
  const given = blocks as Partial<RequiredBlock>[]
  const problem = requiredAssignmentProblem({
    who: `${e.first_name} ${e.last_name}`,
    blocks: given,
    shift: e,
    trainedIds: training.rows.map((r) => r.job_function_id),
    jobFunctions: jobs.rows,
  })
  if (problem) throw createError({ statusCode: 400, message: problem })
  return given.filter((b) => !isBlankBlock(b)) as RequiredBlock[]
}
