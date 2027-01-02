import { query } from '../../utils/db'
import { requireAuth } from '../../utils/authorize'
import { teamsFor } from '../../utils/teamMembership'

/**
 * Who is signed in, plus the teams they may work in (migration 027): the team
 * switcher on the home page and the "Working in" bar read `teams`.
 * home_look is the background they picked for Home (migration 055).
 * user.team_id is the team this session works in; user.home_team_id their own.
 */
export default defineEventHandler(async (event) => {
  const user = requireAuth(event)
  const [teams, own] = await Promise.all([
    teamsFor({ query }, user, user.home_team_id ?? null),
    query<{ home_look: unknown }>('SELECT home_look FROM user_profiles WHERE id = $1', [user.id]),
  ])
  return { user: { ...user, home_look: own.rows[0]?.home_look ?? null }, teams }
})
