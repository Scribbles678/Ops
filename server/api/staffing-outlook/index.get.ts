import { query } from '../../utils/db'
import { requireTeamLead, getTeamFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { getStaffingOutlook, OUTLOOK_PERIOD_LABELS } from '../../utils/staffingOutlook'
import type { OutlookPeriodKey, StaffingOutlook } from '../../../utils/staffingOutlookTypes'

/**
 * Staffing Outlook (docs/STAFFING-OUTLOOK.md) for the team the viewer is working in:
 * ?period=this-week | next-month (default) | this-quarter, from the site's today. Team Lead
 * and above — it names who's off, as the PTO Calendar does. Works the builder engine out
 * once per working day, so a quarter takes a few seconds; nothing is saved.
 */
export default defineEventHandler(async (event): Promise<StaffingOutlook> => {
  const user = requireTeamLead(event)
  const teamId = getTeamFilter(user)
  if (!teamId) throw createError({ statusCode: 400, message: 'Pick a team to work in first.' })
  const asked = String(getQuery(event).period ?? 'next-month')
  if (!(asked in OUTLOOK_PERIOD_LABELS)) {
    throw createError({ statusCode: 400, message: 'Pick a period: this week, next month or this quarter.' })
  }
  const today = await teamToday({ query }, teamId)
  return getStaffingOutlook({ query }, { teamId, period: asked as OutlookPeriodKey, today })
})
