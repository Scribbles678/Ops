/**
 * "How is this worked out?" for each Site Metrics tile and card (the ⓘ buttons,
 * components/site-metrics/HelpButton.vue), and for the Employee Overview's Planned and
 * Unplanned absence tiles (personRateHelp): the rule in plain words, then the sums with
 * the period's own numbers. The rules themselves are server/utils/siteMetrics.ts and
 * docs/SITE-METRICS.md — change this text when they change.
 */
import type { AbsenceRate, PersonAbsenceRates, SiteMetrics } from './siteMetricsTypes'
import { separationReasonLabel } from './separations'
import { ATTRITION_COUNTS_LABEL, attritionOverText, countOf, fmtNum, fmtPct, priorName, rangeText, shortDay } from './siteMetricsDisplay'

export type HelpTopic =
  | 'people' | 'contractors' | 'planned' | 'unplanned' | 'attrition' | 'onLeave'
  | 'weeks' | 'weekdays' | 'teams'

/** A paragraph, or a short lead line with a bulleted list under it. */
export type HelpLine = string | { lead: string; items: string[] }

interface Help {
  title: string
  how: HelpLine[]
  /** The sums with this period's numbers, one line each. */
  numbers?: (m: SiteMetrics) => string[]
}

const hours = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })} h`
/** "November (Nov 1 – Nov 30): 3.4%" */
const compared = (m: SiteMetrics, rate: number | null, digits = 1) =>
  `${priorName(m)} (${shortDay(m.prior.from)} – ${shortDay(m.prior.to)}): ${fmtPct(rate, digits)}`
const COMPARED = 'Compared with: for a month, the month before; for the year to date, the same dates a year earlier; for dates you choose, the same number of days just before.'

// The definitions, once: Site Metrics and the Employee Overview say exactly the same
// thing. The rule they describe is isUnplannedAbsence() in server/utils/ptoUsage.ts.
const PLANNED_MEANS: HelpLine = {
  lead: 'Planned means it was asked for and approved before the day:',
  items: [
    'a time-off request made before the day it’s for, and approved',
    'protected sick time asked for the same way (employees only)',
    'time off a supervisor entered on the schedule page as “Planned” (agreed before the day)',
  ],
}
const UNPLANNED_MEANS: HelpLine = {
  lead: 'Unplanned means it wasn’t approved before the day:',
  items: [
    'every call-in, even one using protected sick time',
    'a time-off request made on the day itself, or after it',
    'time off a supervisor entered on the schedule page as “Unplanned” (no notice: went home sick, came in late)',
  ],
}
const EVERYONE = 'Employees and contractors are counted the same way.'
const NOT_COUNTED =
  'Not counted at all: anything on a holiday or other closed day, requests still waiting or turned down, and leaves of absence (those are shown under On leave).'
const OLD_ENTRIES =
  'Time off entered on the schedule page before it asked “planned or unplanned?” counts as planned. Call-ins have always been unplanned.'
const SCHEDULED_HOURS: HelpLine = {
  lead: 'Scheduled hours count:',
  items: [
    'every working day: Monday to Friday, plus any weekend day the team has opened',
    'but not the site’s holidays and other closed days (Supplies → Settings → Closed days)',
    'for each person on the books that day who isn’t on a leave of absence',
    'at their shift’s paid hours (the shift minus the unpaid lunch; 8 h if they have no shift)',
    'from the team’s first schedule, time off or request in the app (there’s no record of time off before that)',
  ],
}
const PRICED = 'Time off hours are worked out the same way as for the daily time-off limit.'

const unplannedKinds = (u: SiteMetrics['unplanned']) =>
  `Call-ins: ${countOf(u.callIns.count, 'absence')}, ${hours(u.callIns.hours)} · came in late: ${u.late.count}, ${hours(u.late.hours)} · left early: ${u.early.count}, ${hours(u.early.hours)} · days or part days off: ${u.other.count}, ${hours(u.other.hours)}`

export const SITE_METRICS_HELP: Record<HelpTopic, Help> = {
  people: {
    title: 'How People is worked out',
    how: [
      'Everyone on the books on the last day of the period, at every team at the site or at the one team picked: from their start date (or the day they were added to the app, if no start date is entered) until their last day.',
      'People on a leave of absence are included. Employee or contractor is as of that day.',
      'Target: each team’s target headcount, set by a Super Admin in this page’s Settings. The site’s target is its teams’ targets added up, once every team has one.',
    ],
    numbers: (m) => [
      `${countOf(m.total.people, 'person', 'people')} on ${shortDay(m.period.through)} = ${countOf(m.total.employees, 'employee')} + ${countOf(m.total.contractors, 'contractor')}`,
      m.total.target !== null
        ? `${fmtNum(m.total.people)} ÷ target ${fmtNum(m.total.target)} = ${fmtPct(m.total.targetPct, 0)}`
        : `No target yet: ${m.teams.filter((t) => t.people > 0 && t.target === null).map((t) => t.name).join(', ') || 'nobody on the books'}`,
    ],
  },
  contractors: {
    title: 'How Contractors is worked out',
    how: [
      'Contractors ÷ people, on the last day of the period.',
      'A contractor hired on as an employee counts as a contractor until the “Became an employee on” date entered on Team Setup.',
      COMPARED,
    ],
    numbers: (m) => [
      `${fmtNum(m.total.contractors)} ÷ ${fmtNum(m.total.people)} = ${fmtPct(m.total.contractorPct, 1)}`,
      compared(m, m.prior.contractorPct),
      `${countOf(m.leavers.becameEmployees, 'contractor')} hired on as an employee in this period`,
    ],
  },
  planned: {
    title: 'How Planned absence is worked out',
    how: [
      'Planned absence = hours of planned time off ÷ scheduled hours.',
      PLANNED_MEANS,
      EVERYONE,
      NOT_COUNTED,
      OLD_ENTRIES,
      SCHEDULED_HOURS,
      PRICED,
      COMPARED,
    ],
    numbers: (m) => [
      `${hours(m.total.plannedHours)} ÷ ${hours(m.total.scheduledHours)} = ${fmtPct(m.total.plannedPct)}`,
      `Full days off ${hours(m.planned.fullDays)} · part days ${hours(m.planned.partDays)} · protected sick time ${hours(m.planned.sick)} (${fmtPct(m.planned.sickPct)})`,
      compared(m, m.prior.plannedPct),
    ],
  },
  unplanned: {
    title: 'How Unplanned absence is worked out',
    how: [
      'Unplanned absence = hours of unplanned time off ÷ scheduled hours.',
      UNPLANNED_MEANS,
      EVERYONE,
      NOT_COUNTED,
      'The goal is set by a Super Admin in this page’s Settings.',
      SCHEDULED_HOURS,
      PRICED,
      COMPARED,
    ],
    numbers: (m) => [
      `${hours(m.total.unplannedHours)} ÷ ${hours(m.total.scheduledHours)} = ${fmtPct(m.total.unplannedPct)}`,
      unplannedKinds(m.unplanned),
      `Protected sick time among them: ${hours(m.unplanned.sick)} (${fmtPct(m.unplanned.sickPct)})`,
      m.settings.goalUnplannedPct !== null ? `Goal: under ${m.settings.goalUnplannedPct}%` : 'No goal set.',
      compared(m, m.prior.unplannedPct),
    ],
  },
  attrition: {
    title: 'How Attrition is worked out',
    how: [
      'People who left ÷ the average headcount, over the last 12 months or the year to date, up to the last day of the period. A Super Admin picks which in this page’s Settings.',
      'While less than that is on record, it covers the time since the team’s first record in the app.',
      'Only the people the site counts: employees, contractors or both, also set there. The average headcount is the first day’s and the last day’s.',
      'Someone leaves when their last day is recorded on Team Setup (unticking Active asks for it). “Moved to another team at this site” never counts.',
    ],
    numbers: (m) => {
      const counted = m.leavers.byReason.filter((r) => r.counted > 0)
      return [
        `Counting: ${ATTRITION_COUNTS_LABEL[m.settings.attritionCounts].toLowerCase()}`,
        m.total.attritionPct === null
          ? 'Nothing on record yet for this period.'
          : `${attritionOverText(m)} (${rangeText(m.total.attritionFrom, m.period.through)}): ${fmtNum(m.total.attritionLeft)} left ÷ average headcount ${m.total.attritionAvgHeadcount.toLocaleString('en-US', { maximumFractionDigits: 1 })} = ${fmtPct(m.total.attritionPct)}`,
        m.settings.goalAttritionPct !== null ? `Goal: under ${m.settings.goalAttritionPct}%` : 'No goal set.',
        counted.length
          ? `In this period: ${m.total.leftCounted} left (${counted.map((r) => `${separationReasonLabel(r.reason)} ${r.counted}`).join(', ')}), ${m.total.leftWithin90} of them within 90 days of starting`
          : 'In this period: nobody counted left',
        `Also left in this period, not counted: ${countOf(m.total.leftNotCounted, 'person', 'people')}`,
      ]
    },
  },
  onLeave: {
    title: 'How On leave is worked out',
    how: [
      'People on a leave of absence (Team Setup → Leave) on the last day of the period.',
      'Leave isn’t in the absence rates: those days aren’t counted as scheduled hours or as time off.',
      'Back within 14 days: the leave’s last day is in the next 14 days.',
    ],
    numbers: (m) => [
      `${fmtNum(m.total.onLeave)} ÷ ${fmtNum(m.total.people)} people = ${fmtPct(m.total.onLeavePct)}`,
      `${m.leave.backSoon} back within 14 days · ${m.leave.noReturnDate} with no return date`,
      `In the period: ${countOf(m.leave.started, 'leave')} started, ${m.leave.returned} ended · ${countOf(m.leave.leaveDays, 'working day')} on leave`,
    ],
  },
  weeks: {
    title: 'How the absence rate chart is worked out',
    how: [
      'One bar per week (Monday to Sunday), or per month when the period is longer than 14 weeks: planned hours ÷ scheduled hours in it (blue), with unplanned hours ÷ scheduled hours on top (orange).',
      'Planned: asked for and approved before the day. Unplanned: wasn’t — call-ins, requests made on the day, and time off entered as “Unplanned”. The Planned and Unplanned absence tiles’ ⓘ have the full list.',
      'A week or month at either end of the period counts only its days inside the period.',
    ],
  },
  weekdays: {
    title: 'How Unplanned absences by weekday is worked out',
    how: [
      'Each unplanned absence counted once, on the weekday it happened. Counts, not hours.',
      UNPLANNED_MEANS,
      'Each day’s share: its count ÷ all the unplanned absences in the period.',
      'Saturday and Sunday appear only where a team works them.',
    ],
    numbers: (m) => [m.weekdays.map((d) => `${d.day.charAt(0).toUpperCase()}${d.day.slice(1)} ${d.count}`).join(' · ') + ` = ${fmtNum(m.total.unplannedCount)}`],
  },
  teams: {
    title: 'How the Teams table is worked out',
    how: [
      'The same six numbers as the tiles, team by team, worked out the same way over each team’s own people.',
      'Whole site is the site’s own total, the same as the tiles — not an average of the rows.',
      'People: on the books on the last day, out of the team’s target headcount (set by a Super Admin in this page’s Settings).',
      'Attrition: over the last 12 months or the year to date, whichever the site uses, for each team’s own people.',
      'Pick a team’s name to see this whole page for just that team.',
    ],
    numbers: (m) => m.teams.map((t) => `${t.name}: ${countOf(t.employees, 'employee')} + ${countOf(t.contractors, 'contractor')}${t.target !== null ? ` · target ${t.target}` : ''}`),
  },
}

/** "Mar 2 – Oct 23", with years when the span crosses one. */
const span = (from: string, to: string) => {
  if (from.slice(0, 4) === to.slice(0, 4)) return `${shortDay(from)} – ${shortDay(to)}`
  const withYear = (ymd: string) => `${shortDay(ymd)}, ${ymd.slice(0, 4)}`
  return `${withYear(from)} – ${withYear(to)}`
}

/**
 * The Employee Overview's ⓘ on its Planned / Unplanned absence tiles: the site's rule,
 * then this person's sums and their team's rate. `notInRate` is time off taken in the
 * period that isn't in the rate (a day not counted as scheduled).
 */
export const personRateHelp = (
  kind: 'planned' | 'unplanned',
  r: PersonAbsenceRates,
  ctx: { shift: string | null; requestedFrom: string; notInRate: number }
): { title: string; how: HelpLine[]; numbersTitle: string; numbers: string[] } => {
  const p: AbsenceRate = r.person
  const planned = kind === 'planned'
  const same = 'The same rule as Site Metrics, so this rate, the team’s and the site’s can be compared directly.'
  const how: HelpLine[] = planned
    ? [
        'Planned absence = their hours of planned time off ÷ their scheduled hours.',
        PLANNED_MEANS,
        same,
        NOT_COUNTED,
        OLD_ENTRIES,
        SCHEDULED_HOURS,
        PRICED,
      ]
    : [
        'Unplanned absence = their hours of unplanned time off ÷ their scheduled hours.',
        UNPLANNED_MEANS,
        same,
        NOT_COUNTED,
        'Amber: above the site’s goal, set by a Super Admin on Site Metrics.',
        SCHEDULED_HOURS,
        PRICED,
      ]
  const title = `How ${planned ? 'Planned' : 'Unplanned'} absence is worked out`
  if (r.from > r.through) return { title, how, numbersTitle: 'This period', numbers: ['No days in this period have happened yet.'] }

  const numbers = [
    planned
      ? `${hours(p.plannedHours)} ÷ ${hours(p.scheduledHours)} = ${fmtPct(p.plannedPct)}`
      : `${hours(p.unplannedHours)} ÷ ${hours(p.scheduledHours)} = ${fmtPct(p.unplannedPct)}`,
    p.scheduledDays
      ? `Scheduled: ${countOf(p.scheduledDays, 'working day')} × ${hours(r.hoursPerDay)}${ctx.shift ? ` (${ctx.shift} shift)` : ' (no shift set)'}`
      : 'No scheduled working days in this period.',
  ]
  if (planned) {
    numbers.push(`Full days off ${hours(p.planned.fullDays)} · part days ${hours(p.planned.partDays)} · protected sick time ${hours(p.planned.sick)}`)
    numbers.push(`${r.team.name}, same period: ${fmtPct(r.team.plannedPct)}`)
  } else {
    numbers.push(unplannedKinds(p.unplanned), `Protected sick time among them: ${hours(p.unplanned.sick)}`)
    numbers.push(
      `${r.team.name}, same period: ${fmtPct(r.team.unplannedPct)}` +
        (r.goalUnplannedPct !== null ? ` · the site’s goal: under ${r.goalUnplannedPct}%` : ' · no goal set')
    )
  }
  if (r.firstRecord && r.from === r.firstRecord && ctx.requestedFrom < r.from) {
    numbers.push(`Counted from ${shortDay(r.from)}, ${r.from.slice(0, 4)}: ${r.team.name}’s first record in the app.`)
  }
  if (ctx.notInRate >= 0.05) {
    numbers.push(`Not in the rate: ${hours(ctx.notInRate)} of time off on days not counted as scheduled (before the team’s first record, a holiday, a closed weekend day, a leave of absence).`)
  }
  return { title, how, numbersTitle: `This period · ${span(r.from, r.through)}`, numbers }
}
