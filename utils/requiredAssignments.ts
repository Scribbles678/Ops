/**
 * What a required assignment may contain (docs/SCHEDULE-BUILDER.md, "What the form refuses").
 * The form and the server both ask here, so what one accepts the other never drops or skips.
 */
import { isTrainedFor } from './scheduleEngineV2/prepare'

export interface RequiredBlock {
  start_time: string
  end_time: string
  job_function_id: string
}

interface RequiredCheck {
  /** "Nils Lindqvist", for the message. */
  who: string
  blocks: Partial<RequiredBlock>[]
  /** Their regular shift; null when they have none yet, and then hours aren't judged. */
  shift?: { start_time?: string | null; end_time?: string | null } | null
  /** Job function ids they're trained on; null when that couldn't be read. */
  trainedIds: string[] | null
  jobFunctions: { id: string; name: string; team_id?: string | null }[]
}

const DAY_MINUTES = 24 * 60
const minutes = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
/** "13:30:00" -> "1:30 PM" */
const clock = (t: string): string => {
  const h = Number(t.slice(0, 2))
  return `${h % 12 || 12}:${t.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`
}

/** A row nobody has touched. Left out rather than complained about. */
export const isBlankBlock = (b: Partial<RequiredBlock> | null | undefined): boolean =>
  !b || (!b.start_time && !b.end_time && !b.job_function_id)

/** Why these blocks can't be saved, in words for the person typing, or null when they can. */
export const requiredAssignmentProblem = ({ who, blocks, shift, trainedIds, jobFunctions }: RequiredCheck): string | null => {
  const used = blocks.filter((b) => !isBlankBlock(b))
  if (!used.length) return 'Add at least one time block: a start, an end and a job.'
  if (used.some((b) => !b.start_time || !b.end_time || !b.job_function_id)) {
    return 'Every time block needs a start, an end and a job. Fill in the missing part, or remove that time.'
  }
  const full = (used as RequiredBlock[]).slice().sort((a, b) => minutes(a.start_time) - minutes(b.start_time))
  for (const [i, b] of full.entries()) {
    const when = `${clock(b.start_time)}–${clock(b.end_time)}`
    const start = minutes(b.start_time)
    const end = minutes(b.end_time)
    if (end <= start) return `${when} ends before it starts.`
    if (i && start < minutes(full[i - 1]!.end_time)) return 'Two time blocks overlap. Change their times so they don’t.'
    const job = jobFunctions.find((j) => j.id === b.job_function_id)
    if (job && trainedIds && !isTrainedFor(trainedIds, job, jobFunctions)) return `${who} isn’t trained for ${job.name}.`
    if (shift?.start_time && shift.end_time) {
      const from = minutes(shift.start_time)
      let to = minutes(shift.end_time)
      if (to <= from) to += DAY_MINUTES // crosses midnight
      const during = [0, DAY_MINUTES].some((later) => start + later < to && end + later > from)
      if (!during) return `${when} is outside ${who}’s shift, ${clock(shift.start_time)}–${clock(shift.end_time)}.`
    }
  }
  return null
}

/** A shift as most required assignments are given: before and after lunch, or whole where there's none. */
export const shiftParts = (shift: any): { name: string; start: string; end: string }[] => {
  const t = (v: unknown) => (v ? String(v).slice(0, 5) : '')
  const [start, end, lunch, back] = [t(shift?.start_time), t(shift?.end_time), t(shift?.lunch_start), t(shift?.lunch_end)]
  // A night shift crosses midnight; its halves can too, and a block can't. Times are typed instead.
  if (!start || !end || end <= start) return []
  if (!lunch || !back || lunch <= start || back <= lunch || end <= back) return [{ name: 'All shift', start, end }]
  return [{ name: 'Before lunch', start, end: lunch }, { name: 'After lunch', start: back, end }]
}

/**
 * A saved row as time blocks. Rows from before blocks existed name a job for each half:
 * both empty means the row's own job all day, one empty leaves that half to the builder.
 */
export const requiredBlocksOf = (row: any, shift: any): RequiredBlock[] => {
  if (Array.isArray(row?.blocks) && row.blocks.length) return row.blocks
  const none = !row?.am_job_function_id && !row?.pm_job_function_id
  const jobs = [row?.am_job_function_id, row?.pm_job_function_id].map((j) => j ?? (none ? row?.job_function_id : null))
  return shiftParts(shift).flatMap((p, i) => (jobs[i] ? [{ start_time: p.start, end_time: p.end, job_function_id: jobs[i] }] : []))
}
