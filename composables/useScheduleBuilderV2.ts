/**
 * Create Schedule's previews: a day built by the Automated Schedule Builder, or copied from
 * another day. Either way nothing is saved until savePreview().
 *
 * A build fetches the team's inputs and runs the pure engine in utils/scheduleEngineV2/
 * (prepare() then runEngine()); a copy comes ready from the server. Both are then counted
 * against the targets the same way (utils/shortTimes.ts), and both are saved through the
 * transactional replace, exactly as shown.
 *
 * The "V2" in these names is history: an hourly V1 engine was deleted in Aug
 * 2026, and a second "period" engine was tried in Sep 2026 and removed.
 */
import { prepare } from '~/utils/scheduleEngineV2/prepare'
import { runEngine } from '~/utils/scheduleEngineV2/engine'
import { shuffledRecent } from '~/utils/scheduleEngineV2/shuffle'
import { slotToTime, slotToEndTime } from '~/utils/scheduleEngineV2/slots'
import type { EngineAction, GapCause } from '~/utils/scheduleEngineV2/types'
import { leaveDay } from '~/utils/leaveDisplay'
import { outlookDate } from '~/utils/staffingOutlookDisplay'
import { shortTimes, type ShortTime } from '~/utils/shortTimes'

export interface PreviewRow {
  employee_id: string
  job_function_id: string
  /** The shift actually worked that day — the swapped one where a swap exists. */
  shift_id: string
  start_time: string
  end_time: string
  assignment_order?: number
}

export interface DayPreview {
  kind: 'build' | 'copy'
  date: string
  /** The day copied. */
  from?: string
  rows: PreviewRow[]
  /** Everyone working that day, with or without something to do. */
  people: { id: string; name: string; shiftId: string | null }[]
  offAllDay: number
  noWork: number
  times: ShortTime[]
  /** Nothing to be short of without targets, so nothing is said about it. */
  hasTargets: boolean
  /** Why a job went short, where it wasn't just too few people: "startup: everyone trained was on other work". */
  reasons: string[]
  /** Things a person must fix, each with where to fix it. */
  fixes: EngineAction[]
  /** Good to know, nothing to do. */
  notes: string[]
  /** The rows saved for this day when the preview was made: saving over anything newer is refused. */
  seenIds: string[]
  shifts: any[]
  jobs: Record<string, { name: string; color: string }>
  /** Which shuffle this is (any whole number); none for the builder's own answer. */
  shuffle?: number
}

/** Nothing to show, and why. */
export interface NoPreview { problems: EngineAction[] }
export const isPreview = (p: DayPreview | NoPreview): p is DayPreview => 'rows' in p

export type SaveOutcome = { ok: true } | { ok: false; error: string } | { ok: false; conflict: { who: string; when: string } }

/** Who does what and when, to tell two versions of a day apart. */
const dayKey = (rows: PreviewRow[]) => rows.map((r) => [r.employee_id, r.job_function_id, r.start_time, r.end_time].join()).sort().join(';')
/** Goes at finding a day that isn't the one on screen. The first does it unless the team is tiny. */
const SHUFFLES = 5

/** Why a job went short, in a few words. Too few people on the floor needs no reason. */
const SHORT_REASON: Partial<Record<GapCause, string>> = {
  'all-trained-busy': 'everyone trained was on other work',
  capped: 'at its max people',
  'no-availability': 'trained people were free for under 30 minutes',
  'no-one-trained-on-shift': 'no one trained is on shift then',
}

/** "employees", "employees and shifts", "employees, shifts and time off". */
const listOf = (items: string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const reasonOf = (e: any): string => e?.data?.message || e?.message || 'unknown error'

export const useScheduleBuilderV2 = () => {
  const { fetchEmployees, error: employeesError } = useEmployees()
  const { fetchJobFunctions, error: jobFunctionsError } = useJobFunctions()
  // `error` carries the server's real failure message; replaceScheduleForDate only
  // returns null, so without this a DB rejection surfaces as "Failed to save".
  const { fetchShifts, replaceScheduleForDate, error: scheduleError, saveConflictInfo } = useSchedule()
  const { fetchPreferredAssignments, getPreferredAssignmentsMap, error: preferredError } = usePreferredAssignments()
  const { fetchTargets: fetchStaffingTargets, error: targetsError } = useStaffingTargets()

  /** Everything known about a day, or why it can't be known. */
  const loadDay = async (date: string) => {
    // Training, shift swaps and time off are fetched directly. The shared loaders
    // turn a failed request into an empty list, and an empty list builds the day
    // as if nobody were trained, swapped or off — so a failure must stop the build.
    const notLoaded: string[] = []
    const fetchOrNote = async <T>(url: string, what: string): Promise<T | null> => {
      try {
        return (await $fetch(url)) as T
      } catch {
        notLoaded.push(what)
        return null
      }
    }
    const [employeesData, jobFunctionsData, shiftsData, targetsData, , trainingRows, swaps, ptoDays, savedRows, recentJobs] = await Promise.all([
      fetchEmployees(),
      fetchJobFunctions(),
      fetchShifts(),
      fetchStaffingTargets(),
      fetchPreferredAssignments(),
      fetchOrNote<{ employee_id: string; job_function_id: string }[]>('/api/employees/training', 'training'),
      fetchOrNote<any[]>(`/api/shift-swaps/${date}`, 'shift swaps'),
      fetchOrNote<any[]>(`/api/pto/${date}`, 'time off'),
      fetchOrNote<any[]>(`/api/schedule/${date}`, 'the schedule already saved for this day'),
      // Only mixes jobs up from day to day, so a failure here is a note, not a stop.
      $fetch<any[]>(`/api/schedule/recent-jobs?before=${date}`).catch(() => null),
    ])
    // The same for the shared loaders: they record the failure in their `error`.
    notLoaded.unshift(
      ...[
        employeesError.value && 'employees',
        jobFunctionsError.value && 'job functions',
        scheduleError.value && 'shifts',
        targetsError.value && 'staffing targets',
        preferredError.value && 'required assignments',
      ].filter((what): what is string => !!what)
    )
    if (notLoaded.length) {
      return { problems: [{ message: `Couldn't load ${listOf(notLoaded)}, so there is nothing to show. Try again; if it keeps happening, sign out and back in.` }] }
    }

    const employees: any[] = employeesData ?? []
    const jobFunctions: any[] = jobFunctionsData ?? []
    const shifts: any[] = shiftsData ?? []
    const staffingTargets: any[] = targetsData ?? []
    // Active, and started by this day. Until Dec 2026 a new hire was scheduled from the
    // day they were typed in, while the Staffing Outlook waited for their start date.
    const active = employees.filter((e) => e && e.is_active !== false)
    const notStarted = active.filter((e) => e.start_date && e.start_date > date)

    const training: Record<string, string[]> = {}
    for (const r of trainingRows ?? []) (training[r.employee_id] ??= []).push(r.job_function_id)
    // A swap replaces the employee's shift for that day only, and the builder must both
    // SCHEDULE against it and STAMP it: the display groups people by the swapped shift.
    const swappedShiftByEmployee: Record<string, string | null> = {}
    for (const sw of swaps ?? []) {
      if (sw?.employee_id && sw?.swapped_shift_id) swappedShiftByEmployee[sw.employee_id] = sw.swapped_shift_id
    }
    // Every absence per person — someone can arrive late AND leave early.
    const ptoByEmployee: Record<string, any[]> = {}
    for (const p of ptoDays ?? []) if (p?.employee_id) (ptoByEmployee[p.employee_id] ??= []).push(p)

    // The engine uses up what prepare() returns, so each go at a day needs its own.
    const prepareDay = () => prepare({
      employees: active.filter((e) => !notStarted.includes(e)),
      jobFunctions,
      shifts,
      training,
      staffingTargets,
      preferredAssignments: getPreferredAssignmentsMap(),
      ptoByEmployee,
      swappedShiftByEmployee,
      recentJobs: recentJobs ?? [],
    })
    return { date, employees, active, notStarted, jobFunctions, shifts, staffingTargets, recentJobs, savedRows: savedRows ?? [], prepareDay, prepared: prepareDay() }
  }
  type LoadedDay = Extract<Awaited<ReturnType<typeof loadDay>>, { date: string }>

  /** What the page shows, from the day and the rows that would be saved. */
  const previewOf = (day: LoadedDay, rows: PreviewRow[], more: Pick<DayPreview, 'kind' | 'from' | 'reasons' | 'fixes' | 'notes' | 'shuffle'>): DayPreview => {
    const { prepared } = day
    const people = prepared.employees.map((e) => ({ id: e.id, name: e.displayName, shiftId: e.shiftId }))
    // A copied day may hold somebody the builder would leave out (no training recorded).
    const known = new Set(people.map((p) => p.id))
    for (const r of rows) {
      if (known.has(r.employee_id)) continue
      known.add(r.employee_id)
      const e = day.employees.find((x) => x.id === r.employee_id)
      people.push({ id: r.employee_id, name: e ? `${e.first_name} ${e.last_name}` : 'Someone no longer listed', shiftId: r.shift_id })
    }
    const busy = new Set(rows.map((r) => r.employee_id))
    return {
      ...more,
      date: day.date,
      rows,
      people,
      offAllDay: prepared.offAllDay,
      noWork: people.filter((p) => !busy.has(p.id)).length,
      times: shortTimes(prepared.functions, rows),
      hasTargets: prepared.functions.some((f) => f.demand.some((n) => n > 0)),
      seenIds: day.savedRows.map((r) => r.id),
      shifts: day.shifts,
      jobs: Object.fromEntries(day.jobFunctions.map((j) => [j.id, { name: j.name, color: j.color_code || '#64748b' }])),
    }
  }

  /**
   * The day the builder would make. With `shuffle`, another way to fill it as well, always the
   * same one for the same number; with `unlike`, one that isn't the day already on screen.
   */
  const buildPreview = async (date: string, shuffle?: number, unlike?: DayPreview): Promise<DayPreview | NoPreview> => {
    try {
      const day = await loadDay(date)
      if (day.problems) return { problems: day.problems }
      const setup: EngineAction[] = []
      if (day.active.length === day.notStarted.length) setup.push({ message: 'There are no active employees.', fix: 'employees' })
      if (!day.shifts.some((s) => s && s.is_active !== false)) setup.push({ message: 'There are no active shifts.', fix: 'shifts' })
      if (!day.jobFunctions.length) setup.push({ message: 'There are no job functions.', fix: 'job-functions' })
      if (!day.staffingTargets.length) setup.push({ message: 'No staffing targets are set.', fix: 'rules-and-targets' })
      if (setup.length) return { problems: setup }

      const attempt = (shuffle?: number) => {
        const prepared = day.prepareDay()
        const result = runEngine({
          employees: prepared.employees,
          functions: prepared.functions,
          preferred: prepared.preferred,
          recent: shuffle === undefined ? prepared.recent : shuffledRecent(prepared.recent, prepared.employees, prepared.functions, shuffle),
          requiredPins: prepared.requiredPins,
        })
        const shiftById = new Map(prepared.employees.map((e) => [e.id, e.shiftId]))
        const rows: PreviewRow[] = result.assignments.map((a) => ({
          employee_id: a.employeeId,
          job_function_id: a.functionId,
          // The shift the engine actually built against, swap included. Never null: people
          // with no shift are left out by prepare().
          shift_id: shiftById.get(a.employeeId)!,
          start_time: slotToTime(a.startSlot),
          end_time: slotToEndTime(a.endSlot),
        }))
        return { prepared, result, rows, shuffle }
      }
      let made = attempt(shuffle)
      if (unlike && shuffle !== undefined) {
        const shown = dayKey(unlike.rows)
        for (let n = 1; n < SHUFFLES && dayKey(made.rows) === shown; n++) made = attempt(shuffle + n)
        if (dayKey(made.rows) === shown) return { problems: [{ message: 'Shuffling found no other way to fill this day.' }] }
      }
      const { prepared, result, rows } = made
      const fixes = [...prepared.actions, ...result.actions]
      if (!rows.length) return { problems: fixes.length ? fixes : [{ message: 'Nobody could be placed on this day.' }] }

      return previewOf(day, rows, {
        kind: 'build',
        fixes,
        reasons: [...new Set(result.gaps.filter((g) => SHORT_REASON[g.cause]).map((g) => `${g.functionName}: ${SHORT_REASON[g.cause]}`))],
        notes: [
          ...day.notStarted.map((e) => `${e.first_name} ${e.last_name} starts ${leaveDay(e.start_date)}, so they were left out.`),
          ...(day.recentJobs ? [] : ["Couldn't read the last few schedules, so jobs may repeat from the day before."]),
          ...prepared.warnings,
          ...result.warnings,
        ],
        shuffle: made.shuffle,
      })
    } catch (e: any) {
      return { problems: [{ message: `Something went wrong while building: ${reasonOf(e)}` }] }
    }
  }

  const copyPreview = async (from: string, date: string): Promise<DayPreview | NoPreview> => {
    try {
      const [day, copy] = await Promise.all([
        loadDay(date),
        $fetch<{ source_empty: boolean; rows: PreviewRow[]; excluded: number; adjusted: number; inactive: number; swapped: string[] }>('/api/schedule/copy', { query: { from, to: date } }),
      ])
      if (day.problems) return { problems: day.problems }
      if (copy.source_empty) return { problems: [{ message: `There's no schedule on ${outlookDate(from)} to copy. Pick another day to copy.` }] }
      if (!copy.rows.length) return { problems: [{ message: `Nobody on ${outlookDate(from)}'s schedule works on ${outlookDate(date)}, so there is nothing to copy.` }] }
      return previewOf(day, copy.rows, {
        kind: 'copy',
        from,
        fixes: [],
        reasons: [],
        notes: [
          ...(copy.swapped.length ? [`Not copied because of a shift swap this day, add by hand: ${copy.swapped.join(', ')}.`] : []),
          ...(copy.excluded ? [`${count(copy.excluded, 'assignment')} left off for people who are off.`] : []),
          ...(copy.adjusted ? [`${count(copy.adjusted, 'assignment')} trimmed around time off.`] : []),
          ...(copy.inactive ? [`${count(copy.inactive, 'assignment')} skipped for people who are no longer active.`] : []),
        ],
      })
    } catch (e: any) {
      return { problems: [{ message: `Couldn't copy: ${reasonOf(e)}` }] }
    }
  }

  /** Saves exactly what was shown. `anyway` saves over somebody else's newer save. */
  const savePreview = async (preview: DayPreview, anyway = false): Promise<SaveOutcome> => {
    const rows = preview.rows.map((r) => ({ ...r, schedule_date: preview.date }))
    if (await replaceScheduleForDate(preview.date, rows, anyway ? undefined : preview.seenIds)) return { ok: true }
    if (saveConflictInfo.value) {
      const { saved_by, saved_at } = saveConflictInfo.value
      return { ok: false, conflict: { who: saved_by || 'Someone else', when: saved_at ? new Date(saved_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '' } }
    }
    // The database's own words: "Assignment 47 of 202 (Rosa Alvarez, …) failed: <reason>".
    return { ok: false, error: scheduleError.value || 'The server gave no reason.' }
  }

  return { buildPreview, copyPreview, savePreview }
}
