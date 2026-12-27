import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { listCounts, countSchedule } from '../../utils/supplyCounts'
import { countDueDate, WEEKDAY_NAMES } from '../../../utils/supplyMath'

/**
 * The site's weekly counts, newest first (docs/SUPPLIES.md), and the due date of the
 * count for today on the site's count day, so the page can tell "start this week's
 * count" from one under way or done.
 */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  const { weekday, from } = await countSchedule({ query }, siteId)
  return {
    today,
    due_date: countDueDate(today, weekday, from),
    count_day: WEEKDAY_NAMES[weekday],
    counts: await listCounts({ query }, siteId),
  }
})
