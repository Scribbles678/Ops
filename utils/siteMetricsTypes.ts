/**
 * The shape of Site Metrics (GET /api/site-metrics), shared by the server that builds it
 * (server/utils/siteMetrics.ts) and the page that shows it (pages/site-metrics.vue); and
 * of the Employee Overview's absence rates, worked out by the same code.
 */
import type { WeekdayKey } from './requestRuleSettings'
import type { AttritionCounts, AttritionOver } from './separations'

export interface AbsenceTotals {
  scheduledHours: number
  plannedHours: number
  unplannedHours: number
  /** Protected sick time, planned or unplanned. */
  sickHours: number
  plannedPct: number | null
  unplannedPct: number | null
  sickPct: number | null
}

export interface GroupStats extends AbsenceTotals {
  people: number
  employees: number
  contractors: number
  contractorPct: number | null
  target: number | null
  /** people ÷ target. A site has a target once every team with people has one. */
  targetPct: number | null
  onLeave: number
  /** onLeave ÷ people. */
  onLeavePct: number | null
  /** On the books and not on leave at the end of the period. */
  available: number
  unplannedCount: number
  callIns: number
  /** Leavers in the period: those the site counts toward attrition, and the rest. */
  leftCounted: number
  leftNotCounted: number
  leftWithin90: number
  /** The attrition rate covers this day to the period's end: 12 months or the year so far (settings.attritionOver), or since the first record. */
  attritionFrom: string
  attritionLeft: number
  /** What attrition divides by: the average of the counted headcount on its first and last day. */
  attritionAvgHeadcount: number
  attritionPct: number | null
  /** Share of unplanned absences on a Monday or Friday. */
  monFriPct: number | null
  backSoon: number
  noReturnDate: number
}

/** One bar of the absence chart: a week or a month, from its first day in the period. */
export interface TrendPoint {
  start: string
  plannedPct: number | null
  unplannedPct: number | null
}

export interface TeamMetrics extends GroupStats {
  id: string
  name: string
}

export interface SiteMetrics {
  site: { id: string; name: string }
  /** Every team at the site, whatever is shown (the Showing menu, Settings' targets). */
  siteTeams: { id: string; name: string; target: number | null }[]
  /** The one team shown, or null for the whole site. Every number below is for this. */
  team: { id: string; name: string } | null
  period: { from: string; to: string; through: string; days: number }
  settings: { attritionCounts: AttritionCounts; attritionOver: AttritionOver; goalUnplannedPct: number | null; goalAttritionPct: number | null }
  total: GroupStats
  /** Absence by week, or by month for a long period. */
  trend: { by: 'week' | 'month'; points: TrendPoint[] }
  teams: TeamMetrics[]
  /** Unplanned absences by weekday, Monday first; Saturday/Sunday only where a team works them. */
  weekdays: { day: WeekdayKey; count: number }[]
  /** Planned hours by kind; sickPct = protected sick time taken as planned, as a share of scheduled hours. */
  planned: { fullDays: number; partDays: number; sick: number; sickPct: number | null }
  /** Unplanned absences by kind (count and hours); sick/sickPct = protected sick time among them. */
  unplanned: {
    callIns: { count: number; hours: number }
    late: { count: number; hours: number }
    early: { count: number; hours: number }
    other: { count: number; hours: number }
    sick: number
    sickPct: number | null
  }
  leavers: {
    byReason: { reason: string; employees: number; contractors: number; counted: number }[]
    counted: number
    within90: number
    employees: number
    contractors: number
    becameEmployees: number
  }
  leave: { onLeave: number; backSoon: number; noReturnDate: number; started: number; returned: number; leaveDays: number }
  /** What the period is compared with: the month before, the same dates a year earlier, or the same number of days just before. */
  prior: { kind: 'month' | 'year' | 'days'; from: string; to: string; plannedPct: number | null; unplannedPct: number | null; contractorPct: number | null }
  /** Data that's missing, so the page can say what the numbers don't include. */
  gaps: { withoutStartDate: number; untracked: number; /** The site has no closed day in the period's year, so its holidays count as working days. */ noHolidays: boolean }
}

/** What GET /api/site-metrics answers: the metrics, plus what the page's menus need. */
export interface SiteMetricsPage extends SiteMetrics {
  canEditSettings: boolean
  /** Every site (the Site menu): any of them can be viewed (Michael, Oct 25 2026). */
  sites: { id: string; name: string }[]
  /** The site of the viewer's own team — where the page opens. */
  homeSiteId: string | null
}

/** One person's absence, or their team's, worked out by the Site Metrics rule. */
export interface AbsenceRate extends AbsenceTotals {
  /** Person-days counted as scheduled: working days on the books and not on leave. */
  scheduledDays: number
  unplannedCount: number
  callIns: number
  planned: SiteMetrics['planned']
  unplanned: SiteMetrics['unplanned']
}

/**
 * The Employee Overview's Planned / Unplanned absence tiles (getPersonAbsenceRates):
 * the person, their team over the same days, and the site's goal.
 */
export interface PersonAbsenceRates {
  /** The days counted: never before the team's first record, never past today. */
  from: string
  through: string
  /** The team's first schedule, time off or request in the app; null if it has none yet. */
  firstRecord: string | null
  /** The person's paid hours on a working day (their shift's; 8 without one). */
  hoursPerDay: number
  person: AbsenceRate
  team: AbsenceRate & { name: string }
  goalUnplannedPct: number | null
}
