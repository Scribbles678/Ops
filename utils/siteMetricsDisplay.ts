/**
 * How Site Metrics numbers read on the page and in its CSV (pages/site-metrics.vue).
 * The numbers themselves come from server/utils/siteMetrics.ts; this only formats them.
 */
import type { GroupStats, SiteMetrics } from './siteMetricsTypes'

/** "3.7%", or "—" when there's nothing to divide by. */
export const fmtPct = (n: number | null | undefined, digits = 1): string =>
  n == null ? '—' : `${n.toFixed(digits)}%`

/** "1,234" */
export const fmtNum = (n: number | null | undefined): string => (n == null ? '—' : n.toLocaleString('en-US'))

/** "1 contractor", "3 contractors" (plural: when it isn't just an added s). */
export const countOf = (n: number, noun: string, plural = `${noun}s`): string =>
  `${n.toLocaleString('en-US')} ${n === 1 ? noun : plural}`

/** "Jul 27" from a YYYY-MM-DD. */
export const shortDay = (ymd: string): string => {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y!, m! - 1, d!).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** "up 0.5 pts on the last period", "the same as the last period". */
export const changeText = (now: number | null, before: number | null): string => {
  if (now == null || before == null) return 'No earlier period to compare'
  const diff = Math.round((now - before) * 10) / 10
  if (diff === 0) return 'Same as the last period'
  return `${diff > 0 ? 'Up' : 'Down'} ${Math.abs(diff).toFixed(1)} pts on the last period`
}

export const ATTRITION_COUNTS_LABEL: Record<SiteMetrics['settings']['attritionCounts'], string> = {
  employees: 'Employees only',
  contractors: 'Contractors only',
  both: 'Employees and contractors',
}

/** The CSV for monthly reporting: one row per team and one for the site. */
export const CSV_HEADER = [
  'From', 'Through', 'Team', 'People', 'Employees', 'Contractors', 'Contractor %', 'Target headcount', '% of target',
  'On leave', 'Scheduled hours', 'Planned hours', 'Planned %', 'Unplanned hours', 'Unplanned %', 'Protected sick hours',
  'Unplanned absences', 'Call-ins', 'Left (counted)', 'Left (not counted)', 'Left within 90 days', 'Attrition %', 'Attrition yearly %',
]

const csvPct = (n: number | null) => (n == null ? '' : n.toFixed(2))

export const csvRow = (m: SiteMetrics, name: string, s: GroupStats): unknown[] => [
  m.period.from, m.period.through, name, s.people, s.employees, s.contractors, csvPct(s.contractorPct), s.target ?? '',
  csvPct(s.targetPct), s.onLeave, s.scheduledHours, s.plannedHours, csvPct(s.plannedPct), s.unplannedHours,
  csvPct(s.unplannedPct), s.sickHours, s.unplannedCount, s.callIns, s.leftCounted, s.leftNotCounted, s.leftWithin90,
  csvPct(s.attritionPct), csvPct(s.attritionYearlyPct),
]
