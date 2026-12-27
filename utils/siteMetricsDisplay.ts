/**
 * How Site Metrics numbers read on the page and in its CSV (pages/site-metrics.vue).
 * The numbers themselves come from server/utils/siteMetrics.ts; this only formats them.
 */
import type { GroupStats, SiteMetrics } from './siteMetricsTypes'
import { ATTRITION_OVER } from './separations'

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

/** "December", or "Dec", from a YYYY-MM-DD. */
export const monthName = (ymd: string, month: 'long' | 'short' = 'long'): string =>
  new Date(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, 1).toLocaleDateString('en-US', { month })

/** "Dec 1 – Dec 26, 2026", "Nov 3, 2025 – Jan 9, 2026". */
export const rangeText = (from: string, to: string): string => {
  const year = (ymd: string) => `, ${ymd.slice(0, 4)}`
  return `${shortDay(from)}${from.slice(0, 4) === to.slice(0, 4) ? '' : year(from)} – ${shortDay(to)}${year(to)}`
}

/** What the period is compared with, in a few words: "November", "Same dates in 2025", "The 26 days before". */
export const priorName = (m: SiteMetrics): string =>
  m.prior.kind === 'month' ? monthName(m.prior.from)
    : m.prior.kind === 'year' ? `Same dates in ${m.prior.from.slice(0, 4)}`
      : `The ${countOf(m.period.days, 'day')} before`

/** What the attrition rate covers: "Last 12 months", "Year to date", or "Since Sep 24, 2026" while there's less than that on record. */
export const attritionOverText = (m: SiteMetrics): string => {
  const { attritionFrom: from } = m.total
  const { through } = m.period
  const { attritionOver } = m.settings
  // Twelve months reach back to the day after the same date last year; Feb 29 falls back to the 28th.
  const whole = attritionOver === 'year_to_date' ? from.endsWith('-01-01') : Date.parse(through) - Date.parse(from) >= 364 * 86_400_000
  return whole ? ATTRITION_OVER.find((o) => o.key === attritionOver)!.label : `Since ${shortDay(from)}, ${from.slice(0, 4)}`
}

/** Past the site's goal. */
type Goals = SiteMetrics['settings']
export const pastUnplanned = (t: GroupStats, s: Goals): boolean =>
  s.goalUnplannedPct !== null && t.unplannedPct !== null && t.unplannedPct > s.goalUnplannedPct
export const pastAttrition = (t: GroupStats, s: Goals): boolean =>
  s.goalAttritionPct !== null && t.attritionPct !== null && t.attritionPct > s.goalAttritionPct

/** People against the target headcount, or whose target is missing. */
export const targetText = (m: SiteMetrics): string => {
  const { people, target } = m.total
  if (target !== null) {
    const diff = people - target
    return diff === 0 ? `At the target of ${fmtNum(target)}` : `${fmtNum(Math.abs(diff))} ${diff < 0 ? 'under' : 'over'} the target of ${fmtNum(target)}`
  }
  const without = m.teams.filter((t) => t.people > 0 && t.target === null)
  if (without.length === m.teams.length) return 'No target set'
  return without.length === 1 ? `${without[0]!.name} has no target yet` : `${without.length} teams have no target yet`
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
  'Unplanned absences', 'Call-ins', 'Left (counted)', 'Left (not counted)', 'Left within 90 days', 'Attrition %', 'Attrition from', 'Attrition left',
]

const csvPct = (n: number | null) => (n == null ? '' : n.toFixed(2))

export const csvRow = (m: SiteMetrics, name: string, s: GroupStats): unknown[] => [
  m.period.from, m.period.through, name, s.people, s.employees, s.contractors, csvPct(s.contractorPct), s.target ?? '',
  csvPct(s.targetPct), s.onLeave, s.scheduledHours, s.plannedHours, csvPct(s.plannedPct), s.unplannedHours,
  csvPct(s.unplannedPct), s.sickHours, s.unplannedCount, s.callIns, s.leftCounted, s.leftNotCounted, s.leftWithin90,
  csvPct(s.attritionPct), s.attritionFrom, s.attritionLeft,
]
