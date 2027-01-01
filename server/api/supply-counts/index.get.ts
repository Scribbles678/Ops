import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { listCounts, countWeek } from '../../utils/supplyCounts'

/**
 * The site's weekly counts, newest first (docs/SUPPLIES.md), with this week's: when it's due,
 * which one it is (`count_id`, null while nobody has entered a number), and when the next is.
 */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  const week = await countWeek({ query }, siteId, today)
  return {
    today,
    due_date: week.due,
    count_id: week.count?.id ?? null,
    next_due_date: week.next,
    counts: await listCounts({ query }, siteId),
  }
})
