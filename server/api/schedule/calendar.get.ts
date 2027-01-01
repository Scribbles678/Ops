import { query } from '../../utils/db'
import { requireTeamLead, getTeamFilter } from '../../utils/authorize'
import { closedDaysForTeam } from '../../utils/closedDays'
import { teamToday } from '../../utils/teamTime'
import { addDays, toLocalISO } from '../../../utils/localDate'
import { isWorkingDay, openWeekendDays } from '../../../utils/requestRuleSettings'

const DAYS_AHEAD = 120

/**
 * GET /api/schedule/calendar — for Create Schedule: the team's own today, the next day it
 * works (tomorrow, past closed weekends and holidays), and which days it is closed.
 */
export default defineEventHandler(async (event) => {
  const teamId = getTeamFilter(requireTeamLead(event))
  const today = await teamToday({ query }, teamId)
  const [y = 0, m = 1, d = 1] = today.split('-').map(Number)
  const plus = (n: number) => toLocalISO(addDays(new Date(y, m - 1, d), n))
  const [closed_days, setting] = await Promise.all([
    closedDaysForTeam({ query }, teamId, today, plus(DAYS_AHEAD)),
    query(`SELECT setting_value FROM team_settings WHERE team_id = $1 AND setting_key = 'open_weekend_days'`, [teamId]),
  ])
  const open_weekend = openWeekendDays((setting.rows[0] as any)?.setting_value)
  let next = plus(1)
  for (let n = 1; n <= DAYS_AHEAD; n++) {
    const day = plus(n)
    if (isWorkingDay(day, open_weekend) && !closed_days.some((c) => c.day === day)) { next = day; break }
  }
  return { today, next, closed_days, open_weekend }
})
