import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { calendarMonth, isMonth } from '../../utils/supplyCalendar'

/** One month of the Supplies calendar: counts, orders placed, deliveries, requests' needed-by dates. ?month=YYYY-MM (default: this month). */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  const month = getQuery(event).month
  if (month !== undefined && !isMonth(month)) throw createError({ statusCode: 400, message: 'month must be YYYY-MM.' })
  return calendarMonth({ query }, siteId, today, (month as string | undefined) ?? today.slice(0, 7))
})
