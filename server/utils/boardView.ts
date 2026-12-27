import type { AuthUser } from './authorize'
import { isViewer } from '../../utils/roles'
import { describePto, MINUTES_IN_DAY } from '../../utils/ptoDisplay'
import type { StaffingOutlook } from '../../utils/staffingOutlookTypes'

/**
 * What two kinds of account may be sent about people: no more than their screen shows,
 * because anyone can open the browser's tools on it.
 *
 *   Kiosk (the wall iPad)  signs in once for everybody. A UPI is what its "check my
 *                          requests" asks people to type, so it must never hold one.
 *   View only              gets the schedule and its hours, never why someone is off
 *                          (Michael, Dec 2026): time off is "Off" with its hours.
 *
 * Every read the board and the View only schedule make goes through here. Until Dec 2026
 * each route stripped its own fields, and the shift swaps feed sent whole employee rows,
 * UPI included.
 */
export const isLimited = (user: AuthUser): boolean => user.is_display_user || isViewer(user)

/** The person on an assignment or a shift swap: who they are and their shift. */
export const boardPerson = (e: any) =>
  e && { id: e.id, first_name: e.first_name, last_name: e.last_name, is_active: e.is_active, shift_id: e.shift_id, team_id: e.team_id }

/** A row of the employee list. The kiosk also gets is_contractor: its request form hides protected sick time for them. */
export const limitedEmployee = (user: AuthUser) => (e: any) =>
  isViewer(user) ? boardPerson(e) : { ...boardPerson(e), is_contractor: e.is_contractor }

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`
/**
 * Time off for a View only account: who, and which hours. A call-in, a leave and a day off
 * all read the same, "leaves early" is just the hours off, and the id says nothing either
 * (a leave's holds "leave:").
 */
const offOnly = (p: any, i: number) => {
  const d = describePto(p)
  if (!d) return null
  return {
    id: `off:${i}`, employee_id: p.employee_id, team_id: p.team_id, pto_date: p.pto_date,
    pto_type: d.allDay ? 'full_day' : 'partial',
    start_time: d.allDay ? null : hhmm(d.startMin),
    end_time: d.allDay ? null : hhmm(Math.min(d.endMin, MINUTES_IN_DAY - 1)),
  }
}
export const limitedTimeOff = (user: AuthUser, rows: any[]): any[] =>
  isViewer(user) ? rows.map(offOnly).filter(Boolean) : rows.map(boardTimeOff)

/** The Staffing Outlook for a View only account: a leave is a day off like any other. */
export const outlookForViewer = (o: StaffingOutlook): StaffingOutlook => ({
  ...o,
  days: o.days.map((d) => ({
    ...d,
    summary: d.summary.replace(/, \d+ on leave/, ''),
    off: {
      leave: [],
      allDay: [...d.off.leave, ...d.off.allDay].map((p) => ({ ...p, what: 'full day' })).sort((a, b) => a.name.localeCompare(b.name)),
      partDay: d.off.partDay,
    },
  })),
  summary: { ...o.summary, peopleOnLeave: 0 },
})

/** Time off as the board shows it: when and what kind. Never the note, how long a leave runs, or the sick-time and planning flags. */
const boardTimeOff = ({ notes, leave_start, leave_end, is_protected_sick, is_unplanned, from_request, from_request_unplanned, ...rest }: any) => rest
