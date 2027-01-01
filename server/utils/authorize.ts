import type { H3Event } from 'h3'
import { roleOf, canLead, canManageTeam, canUseSupplies, canView, isViewer, VIEW_PAGES, type ViewPage } from '../../utils/roles'

export interface AuthUser {
  id: string
  email: string
  username: string
  full_name: string | null
  /**
   * The team this session works in. For most accounts it is their own team; one with
   * extra teams (migration 027) works in one of them at a time — the session says
   * which (server/middleware/auth.ts). Every read and write scopes to this.
   */
  team_id: string | null
  /** The account's own team (user_profiles.team_id): where it signs in, whose user list it's on. */
  home_team_id?: string | null
  is_admin: boolean
  is_super_admin: boolean
  is_site_manager: boolean
  is_team_lead: boolean
  is_supplies_coordinator: boolean
  is_viewer: boolean
  is_display_user: boolean
  is_active: boolean
  employee_id: string | null
  /** The team's IANA time zone (teams.timezone), for "today" at the site. */
  team_timezone?: string | null
  /** The site of the team this session works in (teams.site_id, migration 029); null until a Super Admin sets one. */
  site_id?: string | null
  /** View only (migration 047): the pages this account was given on the team it's working in. */
  view_pages?: string[] | null
  /** Set by requireView: the page this request is reading for. Without it a View only account gets no data at all. */
  viewing?: ViewPage
}

/**
 * Get the authenticated user from the request context.
 * Returns null if not authenticated (does not throw).
 */
export function getAuthUser(event: H3Event): AuthUser | null {
  return event.context.user ?? null
}

/**
 * Require authentication. Throws 401 if not logged in.
 */
export function requireAuth(event: H3Event): AuthUser {
  const user = getAuthUser(event)
  if (!user) {
    throw createError({ statusCode: 401, message: 'Authentication required' })
  }
  if (!user.is_active) {
    throw createError({ statusCode: 403, message: 'Account is inactive' })
  }
  return user
}

/**
 * Roles (utils/roles.ts): Super Admin > Site Manager = Supervisor > Team Lead /
 * Coordinator > Kiosk, plus the Supplies Coordinator, who stands outside that ladder
 * (only requireSupplies below lets them in). These two gates are the only levels the
 * API distinguishes above "any signed-in account" for team work:
 *
 *   requireSupervisor  Supervisor, Site Manager or Super Admin — request rules, blocked dates,
 *                      the team's user accounts (a supervisor's reach over
 *                      accounts is narrowed further by assertAccountManageable).
 *                      (Was requireAdmin until Sep 2026.)
 *   requireTeamLead    Team Lead or above — approvals, review notes, errors,
 *                      attendance points: the day-to-day running of the floor.
 *
 * View only accounts stand outside it too: requireView below, page by page, reads only.
 */
export function requireSupervisor(event: H3Event): AuthUser {
  const user = requireAuth(event)
  if (!canManageTeam(user)) {
    throw createError({ statusCode: 403, message: 'Supervisor access required' })
  }
  return user
}

/**
 * A READ that belongs to a page View only accounts can be given (VIEW_PAGES in
 * utils/roles.ts). They pass when they were given `page` on the team they're working in;
 * everyone else must pass `gate`, exactly as before. On a read with no requireView a View
 * only account is refused: getTeamFilter and getSiteFilter throw without `viewing`.
 * Never on a write — server/middleware/auth.ts refuses those before the route runs.
 */
export function requireView(event: H3Event, page: ViewPage, gate: (event: H3Event) => AuthUser = requireAuth): AuthUser {
  const user = requireAuth(event)
  if (!isViewer(user)) return gate(event)
  if (!canView(user, page)) {
    throw createError({ statusCode: 403, message: `This account can't open ${VIEW_PAGES.find((p) => p.key === page)!.label} on this team. Ask your supervisor for access.` })
  }
  return { ...user, viewing: page }
}

/**
 * Site Metrics (docs/SITE-METRICS.md): Supervisors, Site Managers and Super Admins, and
 * View only accounts given it (their own sites only). Scoped by site, like Supplies.
 */
export function requireSiteMetrics(event: H3Event): AuthUser {
  return requireView(event, 'site_metrics', (e) => {
    const user = requireAuth(e)
    if (!canManageTeam(user)) {
      throw createError({ statusCode: 403, message: 'Site Metrics is for Supervisors, Site Managers and Super Admins' })
    }
    return user
  })
}

export function requireTeamLead(event: H3Event): AuthUser {
  const user = requireAuth(event)
  if (!canLead(user)) {
    throw createError({ statusCode: 403, message: 'Team Lead access required' })
  }
  return user
}

/**
 * Supplies Management (docs/SUPPLIES.md): the Supplies Coordinator and Super Admins.
 * Everyone else who leads a team asks through /api/supply-requests (requireTeamLead). Its routes scope by site with getSiteFilter, not by team.
 */
export function requireSupplies(event: H3Event): AuthUser {
  const user = requireAuth(event)
  if (!canUseSupplies(user)) {
    throw createError({ statusCode: 403, message: 'Supplies Management is for the Supplies Coordinator. Send a purchase request instead.' })
  }
  return user
}

/** LOOKING at Supplies Management: everyone who works in it, and View only accounts given it. For its reads. */
export function requireSuppliesView(event: H3Event): AuthUser {
  return requireView(event, 'supplies', requireSupplies)
}

/**
 * An account with no role can do nothing. Enforced inside both team helpers
 * rather than in requireAuth, so /api/auth/me and change-password still work
 * and the person can at least sign in and see why.
 */
function requireRole(user: AuthUser): void {
  if (roleOf(user) === null) {
    throw createError({
      statusCode: 403,
      message: 'Your account has no role assigned, so it cannot view or change anything. Ask your supervisor or a Super Admin to assign one.',
    })
  }
  // View only is closed unless the route opened itself with requireView, so a read
  // nobody thought about stays shut.
  if (isViewer(user) && !user.viewing) {
    throw createError({ statusCode: 403, message: "This account is view only and doesn't include this." })
  }
}

/**
 * Team data — schedules, people, time off, rules — is closed to a Supplies
 * Coordinator, who works on the site's supplies only. About twenty team reads need
 * no more than a signed-in account (they serve the kiosk), so the refusal lives
 * here, in the two helpers every team route goes through, rather than in each route.
 * Supplies routes use getSiteFilter, which lets the coordinator in.
 */
function requireTeamRole(user: AuthUser): void {
  requireRole(user)
  if (roleOf(user) === 'supplies_coordinator') {
    throw createError({ statusCode: 403, message: 'A Supplies Coordinator account can use Supplies Management only.' })
  }
}

/** A View only account never saves anything, whatever page it's on. */
export function refuseViewer(user: AuthUser): void {
  if (isViewer(user)) throw createError({ statusCode: 403, message: "This account is view only, so it can't change anything." })
}

/**
 * Require super admin. Throws 403 otherwise.
 */
export function requireSuperAdmin(event: H3Event): AuthUser {
  const user = requireAuth(event)
  if (!user.is_super_admin) {
    throw createError({ statusCode: 403, message: 'Super admin access required' })
  }
  return user
}

/**
 * Returns team_id for filtering READ queries.
 *
 * EVERY role reads within their own team — super admins included. A super admin
 * moves between teams by changing their team in Settings, and their reads and
 * writes move together.
 *
 * Super admins used to get null here (= no filter, see every team). That made
 * reads and writes disagree, and the Automated Builder is where it bit: it read
 * every team's employees, training and targets, then saved the result into the
 * super admin's own team — putting another site's people on this site's board.
 * Team scope now has exactly ONE answer.
 *
 * The few genuinely cross-team screens must opt out EXPLICITLY via
 * readsAllTeams(); never by relying on this returning null.
 *
 * ⚠ Still not for stamping new records — use getWriteTeamId() for writes.
 *
 * Throws 403 for an account with no team. Callers treat a null filter as "no
 * filter", so returning null here would have handed a team-less account EVERY
 * team's data — the opposite of what an unassigned account should see. Every
 * user must belong to a team; the create-user form enforces it at the front.
 *
 * Deliberately NOT thrown from requireAuth: /api/auth/me, logout and the teams
 * list don't call this, so a team-less super admin can still sign in and fix
 * themselves in Settings → Change Team instead of being locked out entirely.
 */
export function getTeamFilter(user: AuthUser): string {
  requireTeamRole(user)
  if (!user.team_id) {
    throw createError({
      statusCode: 403,
      message: 'Your account is not assigned to a team. Ask an administrator to assign one.',
    })
  }
  return user.team_id
}

/**
 * Explicit opt-out from team scoping, for the genuinely install-wide screens.
 *
 * A super admin administers users and teams across the whole deployment, so
 * those reads must not be narrowed to their current team. This is a deliberate,
 * named exception so it reads as a decision rather than an oversight — if you
 * are reaching for it anywhere else, you almost certainly want getTeamFilter().
 */
export function readsAllTeams(user: AuthUser): boolean {
  return user.is_super_admin
}

/**
 * Returns the team_id to stamp on records this user CREATES.
 *
 * Always the user's own assigned team — including super admins. This differs
 * from getTeamFilter (used for reads, where super admins get null so they can
 * see every team): a super admin still belongs to a team, and their saves
 * should land in that team so the rest of the team can see them, rather than
 * being orphaned with team_id = NULL.
 *
 * A super admin moves their "write target" by changing their own team
 * assignment in Settings; their reads remain unfiltered (they see all teams).
 *
 * Throws 403 for an account with no team, rather than stamping team_id = NULL.
 * Orphaned NULL rows are invisible to every team-scoped read and have caused
 * real "the data vanished" incidents — refusing the write is far better than
 * silently creating one.
 */
export function getWriteTeamId(user: AuthUser): string {
  refuseViewer(user)
  requireTeamRole(user)
  if (!user.team_id) {
    throw createError({
      statusCode: 403,
      message: 'Your account is not assigned to a team, so it cannot save data. Ask an administrator to assign one.',
    })
  }
  return user.team_id
}

/**
 * Returns the site_id for filtering reads of SITE-wide data (migration 029):
 * Supplies Management and Site Metrics, shared by every team at the site. The site is the one the
 * session's team belongs to, so switching team can switch site.
 *
 * Like getTeamFilter, it throws rather than return null: a null filter would read
 * every site. A team a Super Admin hasn't put in a site yet gets a 403 that says so.
 */
export function getSiteFilter(user: AuthUser): string {
  requireRole(user)
  if (!user.team_id) {
    throw createError({
      statusCode: 403,
      message: 'Your account is not assigned to a team. Ask an administrator to assign one.',
    })
  }
  if (!user.site_id) {
    throw createError({
      statusCode: 403,
      message: "This team isn't part of a site yet, so it has no site-wide data (supplies, Site Metrics) to show. A Super Admin sets the site in Settings → Teams.",
    })
  }
  return user.site_id
}

/**
 * Returns the site_id to stamp on site-wide rows this user CREATES (Supplies), and
 * to scope their updates and deletes. The same site as getSiteFilter; the separate
 * name keeps reads and writes on their own helper, as with teams.
 */
export function getWriteSiteId(user: AuthUser): string {
  refuseViewer(user)
  requireRole(user)
  if (!user.team_id || !user.site_id) {
    throw createError({
      statusCode: 403,
      message: "This team isn't part of a site yet, so nothing site-wide can be saved for it. A Super Admin sets the site in Settings → Teams.",
    })
  }
  return user.site_id
}
