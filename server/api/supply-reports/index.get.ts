import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { teamToday, teamTimeZone } from '../../utils/teamTime'
import { supplyReports } from '../../utils/supplyReports'

/** Supplies → Reports: the four approved metrics, month by month. ?year=YYYY (default: this year). */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  const siteId = getSiteFilter(user)
  const today = await teamToday({ query }, user.team_id!)
  const raw = getQuery(event).year
  const year = raw === undefined ? Number(today.slice(0, 4)) : Number(raw)
  if (!Number.isInteger(year) || year < 2020 || year > 2100) throw createError({ statusCode: 400, message: 'year must be a year.' })
  return supplyReports({ query }, siteId, today, await teamTimeZone({ query }, user.team_id!), year)
})
