/**
 * Errors per 100 scheduled hours, job by job, beside the team's (docs/ERROR-LOG.md). Pure:
 * server/utils/errorLog.ts gathers the rows, the Employee Overview only shows the answer.
 */

/** Under this many hours one error says nothing, so no rate (Michael, Jan 2027). */
export const MIN_HOURS = 40
/** More or Fewer needs a real gap: an error or more, and a fifth, away from the team's rate. */
const GAP_ERRORS = 1
const GAP_SHARE = 0.2

/** One job in one month, for the person (`mine`) or for the rest of the team. */
export interface RateRow { mine: boolean; jobId: string; job: string; month: string; hours: number; errors: number }
export type Verdict = 'more' | 'fewer' | 'same' | null
export interface JobRate { jobId: string; job: string; hours: number; errors: number; rate: number | null; teamRate: number | null; verdict: Verdict }
export interface ErrorRate {
  hours: number
  errors: number
  rate: number | null
  /** What the team's rates would give someone with the same hours on the same jobs. */
  teamRate: number | null
  jobs: JobRate[]
  months: { month: string; rate: number }[]
}

const per100 = (errors: number, hours: number) => Math.round((errors / hours) * 1000) / 10
const sum = <T>(rows: T[], of: (r: T) => number) => rows.reduce((n, r) => n + of(r), 0)
const verdict = (errors: number, hours: number, team: number): Verdict => {
  const expected = (team * hours) / 100
  if (Math.abs(errors - expected) < GAP_ERRORS || Math.abs(errors - expected) < expected * GAP_SHARE) return 'same'
  return errors > expected ? 'more' : 'fewer'
}

export function errorRate(rows: RateRow[]): ErrorRate {
  // An error on a job they have no scheduled hours on can't be a rate; it isn't counted here.
  const worked = new Set(rows.filter((r) => r.mine && r.hours > 0).map((r) => r.jobId))
  const jobs = [...worked].map((jobId): JobRate & { exactTeam: number } => {
    const all = rows.filter((r) => r.jobId === jobId)
    const mine = all.filter((r) => r.mine)
    const hours = sum(mine, (r) => r.hours), errors = sum(mine, (r) => r.errors)
    const exactTeam = (sum(all, (r) => r.errors) / sum(all, (r) => r.hours)) * 100
    const rated = hours >= MIN_HOURS
    return {
      jobId, job: all[0]!.job, hours: Math.round(hours), errors, exactTeam,
      rate: rated ? per100(errors, hours) : null, teamRate: rated ? Math.round(exactTeam * 10) / 10 : null,
      verdict: rated ? verdict(errors, hours, exactTeam) : null,
    }
  }).sort((a, b) => b.hours - a.hours || a.job.localeCompare(b.job))
  const mine = rows.filter((r) => r.mine && worked.has(r.jobId))
  const hours = sum(mine, (r) => r.hours), errors = sum(mine, (r) => r.errors)
  const exactHours = (jobId: string) => sum(mine.filter((r) => r.jobId === jobId), (r) => r.hours)
  const rated = hours >= MIN_HOURS
  const months = [...new Set(mine.map((r) => r.month))].sort().flatMap((month) => {
    const then = mine.filter((r) => r.month === month)
    const h = sum(then, (r) => r.hours)
    return h >= MIN_HOURS ? [{ month, rate: per100(sum(then, (r) => r.errors), h) }] : []
  })
  return {
    hours: Math.round(hours), errors,
    rate: rated ? per100(errors, hours) : null,
    teamRate: rated ? per100(sum(jobs, (j) => (j.exactTeam * exactHours(j.jobId)) / 100), hours) : null,
    jobs: jobs.map(({ exactTeam, ...j }) => j),
    months,
  }
}
