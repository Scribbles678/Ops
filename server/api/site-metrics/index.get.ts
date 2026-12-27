import { query } from '../../utils/db'
import { requireSiteMetrics } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { isUuid } from '../../utils/leave'
import { getSiteMetrics, daysBetween, MAX_PERIOD_DAYS } from '../../utils/siteMetrics'
import { isCalendarDate } from '../../../utils/localDate'
import type { SiteMetricsPage } from '../../../utils/siteMetricsTypes'

/**
 * Site Metrics (docs/SITE-METRICS.md), ?from&to as YYYY-MM-DD, inclusive. Supervisors,
 * Site Managers and Super Admins.
 *
 * ?site: ANY site — Supervisors and Site Managers may look at every site (Michael, Oct 25
 * 2026), read-only. That's safe to open up because it's counts, rates and team names only,
 * never anyone's name. Without it, the site of the session's team. ?team: one team at that
 * site; every number is then that team's.
 *
 * A View only account (utils/roles.ts, VIEW_PAGES) sees only the sites of the teams it was
 * given this page on.
 */
export default defineEventHandler(async (event): Promise<SiteMetricsPage> => {
  const user = requireSiteMetrics(event)
  const { from, to, site, team } = getQuery(event)
  if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) {
    throw createError({ statusCode: 400, message: 'Pick a period: from and to as YYYY-MM-DD, from no later than to.' })
  }
  if (daysBetween(from, to) + 1 > MAX_PERIOD_DAYS) {
    throw createError({ statusCode: 400, message: `A period can be at most ${MAX_PERIOD_DAYS} days.` })
  }
  const asked = (v: unknown, what: string): string | null => {
    if (v == null || v === '') return null
    if (!isUuid(v)) throw createError({ statusCode: 400, message: `That ${what} isn't one this app knows.` })
    return v
  }
  const siteId = asked(site, 'site') ?? user.site_id
  if (!siteId) {
    throw createError({
      statusCode: 403,
      message: "This team isn't part of a site yet, so it has no site-wide data (supplies, Site Metrics) to show. A Super Admin sets the site in Settings → Teams.",
    })
  }
  const teamId = asked(team, 'team')
  // null = every site.
  const onlySites = !user.viewing ? null : (await query<any>(
    `SELECT DISTINCT t.site_id FROM user_view_access v JOIN teams t ON t.id = v.team_id
     WHERE v.user_id = $1 AND v.page = 'site_metrics' AND t.site_id IS NOT NULL`, [user.id]
  )).rows.map((r) => r.site_id as string)
  if (onlySites && !onlySites.includes(siteId)) {
    throw createError({ statusCode: 403, message: "This account can't open Site Metrics for that site." })
  }

  // "Today" on the shown site's clock (teams.timezone): the team asked for, else the site's
  // first team; a site with no teams yet uses the viewer's.
  const clockTeam = teamId ?? (await query<any>('SELECT id FROM teams WHERE site_id = $1 ORDER BY name LIMIT 1', [siteId])).rows[0]?.id
  const today = await teamToday({ query }, clockTeam ?? user.team_id!)
  if (from > today) {
    throw createError({ statusCode: 400, message: "That period hasn't started yet." })
  }

  const [metrics, sites] = await Promise.all([
    getSiteMetrics({ query }, { siteId, teamId, from, to, today }),
    query<any>('SELECT id, name FROM sites WHERE $1::uuid[] IS NULL OR id = ANY($1::uuid[]) ORDER BY name', [onlySites]),
  ])
  return {
    ...metrics,
    canEditSettings: user.is_super_admin,
    sites: sites.rows.map((s) => ({ id: s.id, name: s.name })),
    homeSiteId: user.site_id ?? null,
  }
})
