/**
 * Why someone left the team (employee_separations.reason, migration 036) — the Edit
 * window's choices and Site Metrics' attrition rule, in one place (client + server).
 *
 * "Moved to another team at this site" isn't attrition: the person is still at the
 * site, on another team's list. Which leavers count also depends on the site's
 * setting for employees and contractors (sites.attrition_counts, migration 038).
 */
export const SEPARATION_REASONS = [
  { key: 'resigned', label: 'Resigned', attrition: true },
  { key: 'let_go', label: 'Let go', attrition: true },
  { key: 'contract_ended', label: 'Contract ended', attrition: true },
  { key: 'moved_team', label: 'Moved to another team at this site', attrition: false },
  { key: 'other', label: 'Other', attrition: true },
] as const

export type SeparationReason = (typeof SEPARATION_REASONS)[number]['key']

export const isSeparationReason = (v: unknown): v is SeparationReason =>
  SEPARATION_REASONS.some((r) => r.key === v)

export const separationReasonLabel = (reason: string): string =>
  SEPARATION_REASONS.find((r) => r.key === reason)?.label ?? reason

/** A leaver with this reason can count toward attrition (the site's worker-type setting still applies). */
export const reasonCountsAsAttrition = (reason: string): boolean =>
  SEPARATION_REASONS.find((r) => r.key === reason)?.attrition ?? true

export const MAX_SEPARATION_NOTES = 500

/** Who counts toward attrition at a site (sites.attrition_counts). */
export const ATTRITION_COUNTS = ['employees', 'contractors', 'both'] as const
export type AttritionCounts = (typeof ATTRITION_COUNTS)[number]

/** What a site's attrition rate covers (sites.attrition_over, migration 048). */
export const ATTRITION_OVER = [
  { key: 'last_12_months', label: 'Last 12 months' },
  { key: 'year_to_date', label: 'Year to date' },
] as const
export type AttritionOver = (typeof ATTRITION_OVER)[number]['key']

export const countsWorkerInAttrition = (setting: AttritionCounts, wasContractor: boolean): boolean =>
  setting === 'both' || (setting === 'contractors') === wasContractor

/**
 * How long someone has been (or was) on the books, from their start date to `to`
 * (both YYYY-MM-DD): "9 days", "8 weeks", "7 months", "2 years, 3 months".
 */
export const tenureLabel = (from: string, to: string): string => {
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
  const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
  const [fy, fm, fd] = from.split('-').map(Number)
  const [ty, tm, td] = to.split('-').map(Number)
  const months = (ty! - fy!) * 12 + (tm! - fm!) - (td! < fd! ? 1 : 0)
  if (days < 14) return plural(days, 'day')
  if (months < 3) return plural(Math.round(days / 7), 'week')
  if (months < 24) return plural(months, 'month')
  return `${plural(Math.floor(months / 12), 'year')}${months % 12 ? `, ${plural(months % 12, 'month')}` : ''}`
}
