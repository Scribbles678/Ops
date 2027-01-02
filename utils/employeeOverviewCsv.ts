import { LATE_GRACE_MINUTES } from './attendance'
import { activityStatus, activityTime, activityType, standUpText, onTimePct, siteTime, type OverviewData, type StandUpCounts } from './employeeOverview'
import { ptoTypeLabel } from './ptoDisplay'
import { separationReasonLabel } from './separations'
import { countOf } from './siteMetricsDisplay'

/** The Employee Overview's download: one section after another down the sheet, only what the page was sent. */
export function overviewRows(d: OverviewData): unknown[][] {
  const emp = d.employee
  const rows: unknown[][] = [
    ['Period', `${d.range.from} to ${d.range.to}`],
    ['Worker type', emp.isContractor ? 'Contractor' : 'Employee'],
    ['Start date', emp.startDate ?? ''],
    ['Became an employee on', emp.becameEmployeeOn ?? ''],
    ['Team', emp.teamName ?? ''],
    ['Shift', emp.shift ?? ''],
    ...(emp.left
      ? [['Last day', emp.left.lastDay], ['Why they left', separationReasonLabel(emp.left.reason)], ['Leaving note', emp.left.notes ?? '']]
      : []),
    [],
    ['SUMMARY'],
    ['Days scheduled', d.summary.daysScheduled],
    ['Hours scheduled', d.summary.hoursScheduled],
    ['Avg hours per day', d.summary.avgHoursPerDay],
    ['Assignment blocks per day', d.summary.blocksPerDay],
    ['Avg block length (h)', d.summary.avgBlockHours],
    ['Time off taken (h)', d.summary.absenceHours],
    ['Time off booked ahead (h)', d.summary.bookedHours],
    ['Call-ins', d.summary.callIns],
    ['Functions worked', d.summary.functionsWorked],
    ['Functions trained', d.summary.functionsTrained],
    [],
    ['TIME OFF TAKEN', 'Kind', 'Occurrences', 'Hours'],
    ...(['planned', 'unplanned'] as const).flatMap((k) => [
      ...d.attendance[k].kinds.map((x) => [k === 'planned' ? 'Planned' : 'Unplanned', ptoTypeLabel(x.kind), x.count, x.hours]),
      [k === 'planned' ? 'Planned' : 'Unplanned', 'Total', d.attendance[k].count, d.attendance[k].hours],
      [k === 'planned' ? 'Planned' : 'Unplanned', 'of which protected sick time', '', d.attendance[k].sickHours],
    ]),
  ]
  // The rates, theirs and the team's, over the days Site Metrics' rule counts.
  const r = d.rates
  if (r) {
    const pct = (n: number | null) => (n == null ? '' : n.toFixed(2))
    rows.push(
      [],
      ['ABSENCE RATES', `${r.from} to ${r.through}`, 'Scheduled hours', 'Planned hours', 'Planned %', 'Unplanned hours', 'Unplanned %', 'Protected sick hours'],
      ...[['This person', r.person], [r.team.name, r.team]].map(([name, x]: any) => [
        name, '', x.scheduledHours, x.plannedHours, pct(x.plannedPct), x.unplannedHours, pct(x.unplannedPct), x.sickHours,
      ]),
      ["Site's goal, unplanned %", r.goalUnplannedPct ?? 'not set'],
    )
  }
  rows.push(
    [],
    ['WORK MIX'],
    ['Function', 'Hours', 'Days', 'Share %'],
    ...d.workMix.map((m) => [m.name, m.hours, m.days, m.share]),
    [],
    ['ACTIVITY'],
    ['Date', 'Type', 'Time', 'Status', 'Unplanned', 'Protected sick time', 'Notes'],
    ...d.activity.map((x) => [
      x.date, activityType(x), activityTime(x), activityStatus(x.status), x.unplanned ? 'yes' : '', x.sick ? 'yes' : '', x.notes || '',
    ]),
  )
  if (d.leaves?.length) {
    rows.push([], ['LEAVE OF ABSENCE'], ['First day', 'Last day', 'Note'])
    for (const l of d.leaves) rows.push([l.start_date, l.end_date ?? 'not set', l.notes || ''])
  }
  if (d.standUps) {
    const s = d.standUps, pct = (t: StandUpCounts) => onTimePct(t)?.toFixed(1) ?? ''
    rows.push([], ['START OF SHIFT', 'On time', 'Late', `Late over ${LATE_GRACE_MINUTES} minutes`, 'Not here', 'On time %'])
    for (const [name, t] of [['This person', s], ['Their team', s.team]] as const) rows.push([name, t.onTime, t.late, t.overGrace, t.notHere, pct(t)])
    rows.push(['Date', 'Shift', 'What', 'Marked not here', 'Marked here', 'Marked by'])
    for (const e of s.entries) rows.push([e.date, e.shift, standUpText(e.meaning), e.notHereAt ? siteTime(e.notHereAt, d.timeZone) : '', e.hereAt ? siteTime(e.hereAt, d.timeZone) : '', e.by ?? ''])
    if (!s.entries.length) rows.push(['(none)'])
  }
  if (d.attendancePoints) {
    rows.push([], ['ATTENDANCE POINTS'], ['Total', d.attendancePoints.total], ['Date', 'Points', 'Note', 'Logged by'])
    if (d.attendancePoints.entries.length) {
      for (const p of d.attendancePoints.entries) rows.push([p.point_date, p.points, p.notes || '', p.logged_by || ''])
    } else rows.push(['(none)'])
  }
  if (d.performance) {
    const r = d.performance.rate
    if (r) {
      rows.push([], ['ERROR RATE', `per 100 scheduled hours, counted through ${r.through}`], ['Job', 'Errors', 'Hours', 'Rate', 'Team rate'])
      for (const j of r.jobs) rows.push([j.job, j.errors, j.hours, j.rate ?? 'too few hours', j.teamRate ?? ''])
      rows.push(['All of these jobs', r.errors, r.hours, r.rate ?? 'too few hours', r.teamRate ?? ''])
    }
    rows.push([], ['ERRORS LOGGED'], ['Date', 'Function', 'Count', 'Type', 'Notes', 'Delivery', 'Logged by'])
    if (d.performance.errors.length) {
      for (const e of d.performance.errors) {
        rows.push([e.error_date, e.job_function_name || e.log_operation || 'Unspecified', e.error_count, e.error_type || '', e.notes || '', e.delivery_number || '', e.logged_by || ''])
      }
    } else rows.push(['(none)'])
    rows.push([], ['PERFORMANCE NOTES'], ['Date', 'Category', 'Note', 'Author'])
    if (d.performance.notes.length) {
      for (const n of d.performance.notes) rows.push([n.note_date, n.category, n.body, n.author])
    } else rows.push(['(none)'])
    if (d.performance.hiddenNotes) rows.push([`${countOf(d.performance.hiddenNotes, 'supervisor note')} not shown`])
  }
  return rows
}
