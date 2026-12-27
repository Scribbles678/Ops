import { query } from '../../utils/db'
import { requireTeamLead, requireView, getTeamFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { getStaffingOutlook } from '../../utils/staffingOutlook'
import { outlookForViewer } from '../../utils/boardView'
import { isCalendarDate } from '../../../utils/localDate'
import type { StaffingOutlook } from '../../../utils/staffingOutlookTypes'

/**
 * Staffing Outlook (docs/STAFFING-OUTLOOK.md) for the team the viewer is working in: five
 * weeks from the week of ?from= (this week without it). Team Lead and above, as it names
 * who's off; a View only account given it isn't told who is on leave.
 */
export default defineEventHandler(async (event): Promise<StaffingOutlook> => {
  const user = requireView(event, 'staffing_outlook', requireTeamLead)
  const teamId = getTeamFilter(user)
  if (!teamId) throw createError({ statusCode: 400, message: 'Pick a team to work in first.' })
  const { from } = getQuery(event)
  if (from !== undefined && !isCalendarDate(from)) throw createError({ statusCode: 400, message: 'from is a date, as YYYY-MM-DD.' })
  const outlook = await getStaffingOutlook({ query }, { teamId, today: await teamToday({ query }, teamId), from })
  return user.viewing ? outlookForViewer(outlook) : outlook
})
