/**
 * Training depth (Team Setup → Training Matrix): for each job and hour, how many people
 * trained on it are on shift, from everyone's regular shift — no dates, so time off,
 * breaks and swaps don't come into it. "Is our training deep enough", not "can we cover
 * Tuesday" (that's the Staffing Outlook, server/utils/staffingOutlook.ts).
 *
 * Shared by components/team/TrainingMatrix.vue and the Staffing Outlook's note on jobs
 * below their training target (job_functions.training_target, migration 023), so the two
 * can't disagree.
 */
import { shiftHours } from './shiftHours'

export interface DepthCell {
  hour: number
  trained: number
  /** The job is worked this hour (it has a staffing target then). */
  worked: boolean
}
export interface DepthRow {
  id: string
  name: string
  color: string
  trainingTarget: number | null
  cells: DepthCell[]
}

export function trainingDepth(input: {
  jobFunctions: any[]
  shifts: any[]
  employees: any[]
  training: { employee_id: string; job_function_id: string }[]
  staffingTargets: any[]
}): { hours: number[]; rows: DepthRow[] } {
  // The hours each person is on shift. Only active shifts count, as in the Staffing
  // Targets grid, and the hour rule is the same shared one.
  const hoursByShift = new Map(
    input.shifts.filter((s) => s.is_active !== false).map((s) => [s.id, new Set(shiftHours(s))])
  )
  const onShift = new Map<string, Set<number>>()
  for (const e of input.employees) {
    const set = e.is_active !== false && e.shift_id ? hoursByShift.get(e.shift_id) : undefined
    if (set) onShift.set(e.id, set)
  }
  const hours = [...new Set([...hoursByShift.values()].flatMap((s) => [...s]))].sort((a, b) => a - b)
  const trainedFor = new Map<string, Set<string>>()
  for (const t of input.training) {
    if (!trainedFor.has(t.job_function_id)) trainedFor.set(t.job_function_id, new Set())
    trainedFor.get(t.job_function_id)!.add(t.employee_id)
  }
  // An hour a job is worked = it has a staffing target then. A job with no staffing
  // targets at all (TL, coordinator) is taken as worked whenever anyone is on shift, or
  // its target could never be checked.
  const workedHours = new Map<string, Set<number>>()
  for (const t of input.staffingTargets) {
    if (!((t.headcount ?? 0) > 0)) continue
    if (!workedHours.has(t.job_function_id)) workedHours.set(t.job_function_id, new Set())
    workedHours.get(t.job_function_id)!.add(Number(String(t.hour_start).slice(0, 2)))
  }
  // One row per active job, as in the Staffing Targets grid: the individual "Meter N"
  // jobs are left out, since training on "Meter" covers all of them.
  const rows = input.jobFunctions
    .filter((jf) => !/^Meter [0-9]+$/.test(jf.name || ''))
    .map((jf) => {
      const people = [...(trainedFor.get(jf.id) ?? [])].map((id) => onShift.get(id)).filter(Boolean) as Set<number>[]
      const worked = workedHours.get(jf.id)
      return {
        id: jf.id,
        name: jf.name,
        color: jf.color_code,
        trainingTarget: jf.training_target ?? null,
        cells: hours.map((hour) => ({
          hour,
          trained: people.filter((set) => set.has(hour)).length,
          worked: !worked || worked.has(hour),
        })),
      }
    })
  return { hours, rows }
}

/** A job's thinnest worked hour when it's below its training target; null when it isn't. */
export const belowTrainingTarget = (row: DepthRow): DepthCell | null => {
  if (row.trainingTarget == null) return null
  const short = row.cells.filter((c) => c.worked && c.trained < row.trainingTarget!)
  return short.sort((a, b) => a.trained - b.trained || a.hour - b.hour)[0] ?? null
}
