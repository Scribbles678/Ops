import { query } from '../../../utils/db'
import { requireSupervisor, getTeamFilter } from '../../../utils/authorize'
import { whoIsWho, type TeamPerson } from '../../../../utils/errorLog'

const MAX_NAMES = 20_000
const text = (v: unknown) => String(v ?? '').slice(0, 200).trim()

/**
 * Who in an error log is on this team, and which job each Operation is. Saves nothing.
 * Body: { people: [{ username, name }], operations: [text] }. Supervisors and above.
 */
export default defineEventHandler(async (event) => {
  const teamId = getTeamFilter(requireSupervisor(event))
  const body = await readBody(event)
  if (!Array.isArray(body?.people) || !Array.isArray(body?.operations) || body.people.length > MAX_NAMES || body.operations.length > MAX_NAMES) {
    throw createError({ statusCode: 400, message: 'people and operations are required' })
  }
  const [team, said, functions, jobsSaid] = await Promise.all([
    query<TeamPerson>('SELECT id, first_name, last_name FROM employees WHERE team_id = $1', [teamId]),
    query<{ username: string; employee_id: string | null }>('SELECT username, employee_id FROM error_log_people WHERE team_id = $1', [teamId]),
    query<{ id: string; name: string }>('SELECT id, name FROM job_functions WHERE team_id = $1', [teamId]),
    query<{ operation: string; job_function_id: string | null }>('SELECT operation, job_function_id FROM error_log_jobs WHERE team_id = $1', [teamId]),
  ])
  const people = whoIsWho(
    body.people.map((p: any) => ({ username: text(p?.username).toLowerCase(), name: text(p?.name) })),
    team.rows,
    new Map(said.rows.map((r) => [r.username, r.employee_id]))
  )
  // Said before, or a job with the very same name; otherwise the supervisor is asked.
  const jobs = body.operations.map((o: unknown) => {
    const operation = text(o).toLowerCase()
    const before = jobsSaid.rows.find((j) => j.operation === operation)
    const same = functions.rows.find((f) => f.name.trim().toLowerCase() === operation)
    return { operation, known: !!before || !!same, jobFunctionId: before ? before.job_function_id : same?.id ?? null }
  })
  return { people, jobs }
})
