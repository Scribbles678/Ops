import { isViewer, isViewPage, roleOf, roleHoldsExtraTeams, type RoleFlags, type ViewAccess, type ViewPage } from '../../utils/roles'

/**
 * Which teams an account may work in (migration 027), in one place.
 *
 *   home team   user_profiles.team_id — where it signs in and whose user list it is on
 *   extra teams user_teams rows, given by a Super Admin (Site Managers, Supervisors and Team Leads)
 *   Super Admin every team
 *   Kiosk       its home team only — it is one screen at one site
 *   View only   the teams it was given pages on (user_view_access, migration 047); its
 *               home team is always one of them
 *
 * An account still works in ONE team at a time. The session says which
 * (server/middleware/auth.ts sets user.team_id to it, user.home_team_id to the home
 * team), so every route that scopes by getTeamFilter / getWriteTeamId is unchanged.
 */

interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface TeamOption {
  id: string
  name: string
  timezone: string
  /** The account's home team. */
  home: boolean
  /** The team's site (migration 029), for the bar across the top; null = not in a site yet. */
  site_id: string | null
  site_name: string | null
  /** How many teams the site has: with one, the bar says only the site. */
  site_teams: number | null
  /** View only accounts: the pages they may open there. */
  pages?: string[]
}

/**
 * Roles that may be given extra teams (roleHoldsExtraTeams in utils/roles.ts). A Super
 * Admin already has every team. server/middleware/auth.ts applies the same rule in SQL.
 */
export const canHoldExtraTeams = (u: RoleFlags | null | undefined): boolean => roleHoldsExtraTeams(roleOf(u))

const SITE_TEAMS = '(SELECT count(*)::int FROM teams o WHERE o.site_id = t.site_id) AS site_teams'

/** Every team the account may work in, by name, its home team marked. */
export async function teamsFor(
  db: Queryable,
  user: RoleFlags & { id: string },
  homeTeamId: string | null
): Promise<TeamOption[]> {
  const cols = `SELECT t.id, t.name, t.timezone, (t.id = $1::uuid) AS home, t.site_id, s.name AS site_name, ${SITE_TEAMS}
    FROM teams t LEFT JOIN sites s ON s.id = t.site_id`
  if (user.is_super_admin) {
    return (await db.query(`${cols} ORDER BY t.name`, [homeTeamId])).rows
  }
  if (canHoldExtraTeams(user)) {
    return (await db.query(
      `${cols}
       WHERE t.id = $1::uuid
          OR EXISTS (SELECT 1 FROM user_teams ut WHERE ut.user_id = $2 AND ut.team_id = t.id)
       ORDER BY t.name`,
      [homeTeamId, user.id]
    )).rows
  }
  if (isViewer(user)) {
    return (await db.query(
      `SELECT t.id, t.name, t.timezone, (t.id = $1::uuid) AS home, t.site_id, s.name AS site_name, ${SITE_TEAMS},
              ARRAY(SELECT v.page FROM user_view_access v WHERE v.user_id = $2 AND v.team_id = t.id ORDER BY v.page) AS pages
       FROM teams t LEFT JOIN sites s ON s.id = t.site_id
       WHERE t.id = $1::uuid
          OR EXISTS (SELECT 1 FROM user_view_access v WHERE v.user_id = $2 AND v.team_id = t.id)
       ORDER BY t.name`,
      [homeTeamId, user.id]
    )).rows
  }
  if (!homeTeamId) return []
  return (await db.query(`${cols} WHERE t.id = $1::uuid`, [homeTeamId])).rows
}

/** Every team an account reaches, as stored: home, extra, and those it can look at (for the "all its teams" rule). */
export async function accountTeamIds(db: Queryable, userId: string): Promise<string[]> {
  const r = await db.query(
    `SELECT team_id FROM user_profiles WHERE id = $1 AND team_id IS NOT NULL
     UNION SELECT team_id FROM user_teams WHERE user_id = $1
     UNION SELECT team_id FROM user_view_access WHERE user_id = $1`,
    [userId]
  )
  return r.rows.map((x) => x.team_id)
}

/** Extra teams per account, for the user list: { user_id: [{ id, name }] }. */
export async function extraTeamsByUser(db: Queryable, userIds: string[]): Promise<Record<string, { id: string; name: string }[]>> {
  if (!userIds.length) return {}
  const r = await db.query(
    `SELECT ut.user_id, t.id, t.name FROM user_teams ut JOIN teams t ON t.id = ut.team_id
     WHERE ut.user_id = ANY($1::uuid[]) ORDER BY t.name`,
    [userIds]
  )
  const out: Record<string, { id: string; name: string }[]> = {}
  for (const row of r.rows) (out[row.user_id] ??= []).push({ id: row.id, name: row.name })
  return out
}

/**
 * Replace an account's extra teams. The home team is never stored as an extra one.
 * Returns which teams were added and removed (for the change log). Call inside the
 * transaction that changes the account.
 */
export async function setExtraTeams(
  db: Queryable,
  userId: string,
  homeTeamId: string | null,
  teamIds: string[]
): Promise<{ added: string[]; removed: string[] }> {
  if (!Array.isArray(teamIds) || teamIds.some((id) => typeof id !== 'string' || !UUID.test(id))) {
    throw createError({ statusCode: 400, message: 'extra_team_ids must be a list of team ids' })
  }
  const wanted = [...new Set(teamIds)].filter((id) => id !== homeTeamId)
  if (wanted.length) {
    const found = await db.query('SELECT id FROM teams WHERE id = ANY($1::uuid[])', [wanted])
    if (found.rows.length !== wanted.length) {
      throw createError({ statusCode: 400, message: 'One of those teams no longer exists' })
    }
  }
  const before: string[] = (await db.query('SELECT team_id FROM user_teams WHERE user_id = $1', [userId])).rows.map((r) => r.team_id)
  await db.query('DELETE FROM user_teams WHERE user_id = $1 AND NOT (team_id = ANY($2::uuid[]))', [userId, wanted])
  if (wanted.length) {
    await db.query(
      `INSERT INTO user_teams (user_id, team_id) SELECT $1, unnest($2::uuid[])
       ON CONFLICT (user_id, team_id) DO NOTHING`,
      [userId, wanted]
    )
  }
  return {
    added: wanted.filter((id) => !before.includes(id)),
    removed: before.filter((id) => !wanted.includes(id)),
  }
}

// ---- What a View only account may open (migration 047) --------------------------------------

/** Pages per team, per account: { user_id: [{ team_id, name, pages }] }. */
export async function viewAccessByUser(db: Queryable, userIds: string[]): Promise<Record<string, (ViewAccess & { name: string; site_name: string | null })[]>> {
  if (!userIds.length) return {}
  const r = await db.query(
    `SELECT v.user_id, v.team_id, t.name, s.name AS site_name, array_agg(v.page ORDER BY v.page) AS pages
     FROM user_view_access v JOIN teams t ON t.id = v.team_id LEFT JOIN sites s ON s.id = t.site_id
     WHERE v.user_id = ANY($1::uuid[])
     GROUP BY v.user_id, v.team_id, t.name, s.name ORDER BY t.name`,
    [userIds]
  )
  const out: Record<string, (ViewAccess & { name: string; site_name: string | null })[]> = {}
  for (const { user_id, ...row } of r.rows) (out[user_id] ??= []).push({ ...row, pages: row.pages.filter(isViewPage) })
  return out
}

/**
 * The ticks from a request body, checked: at least one team, each once, each with at least
 * one page this app knows. Throws a 400 with a sentence on anything else.
 */
export function readViewAccess(body: unknown): ViewAccess[] {
  const bad = (message: string) => createError({ statusCode: 400, message })
  if (!Array.isArray(body) || !body.length) throw bad('Pick a team and tick at least one page for a View only account')
  const seen = new Set<string>()
  return body.map((entry: any) => {
    if (typeof entry?.team_id !== 'string' || !UUID.test(entry.team_id) || !Array.isArray(entry.pages)) throw bad('view_access must be a list of { team_id, pages }')
    if (seen.has(entry.team_id)) throw bad('The same team is listed twice')
    seen.add(entry.team_id)
    if (!entry.pages.length) throw bad('Tick at least one page for each team')
    if (!entry.pages.every(isViewPage)) throw bad('Unknown page')
    return { team_id: entry.team_id, pages: [...new Set(entry.pages as ViewPage[])] }
  })
}

/**
 * Replace what a View only account may open. Returns what changed, per team, for the
 * change log. Call inside the transaction that changes the account; [] clears it (the
 * account got another role).
 */
export async function setViewAccess(
  db: Queryable,
  userId: string,
  wanted: ViewAccess[]
): Promise<{ team_id: string; before: ViewPage[]; after: ViewPage[] }[]> {
  const before = (await viewAccessByUser(db, [userId]))[userId] ?? []
  const ids = wanted.map((w) => w.team_id)
  if (ids.length && (await db.query('SELECT id FROM teams WHERE id = ANY($1::uuid[])', [ids])).rows.length !== ids.length) {
    throw createError({ statusCode: 400, message: 'One of those teams no longer exists' })
  }
  const after = (teamId: string) => wanted.find((w) => w.team_id === teamId)?.pages ?? []
  const had = (teamId: string) => before.find((b) => b.team_id === teamId)?.pages ?? []
  const changed = [...new Set([...before.map((b) => b.team_id), ...ids])]
    .map((team_id) => ({ team_id, before: had(team_id), after: after(team_id) }))
    .filter((c) => c.before.length !== c.after.length || c.after.some((p) => !c.before.includes(p)))
  if (!changed.length) return []
  await db.query('DELETE FROM user_view_access WHERE user_id = $1', [userId])
  for (const w of wanted) {
    await db.query('INSERT INTO user_view_access (user_id, team_id, page) SELECT $1, $2, unnest($3::text[])', [userId, w.team_id, w.pages])
  }
  return changed
}
