import { toLocalISO } from './localDate'

/**
 * The role universe — ONE place, shared by the server (authorize.ts, the user
 * endpoints) and the client (Settings page, route middleware).
 *
 * Roles are stored as seven boolean flags on user_profiles, for history's sake
 * (is_team_lead arrived in migration 021, is_supplies_coordinator in 030,
 * is_site_manager in 035, is_viewer in 047; the other three predate them). An
 * account holds exactly ONE role: the user endpoints write all seven flags
 * together from `flagsForRole`, and anything reading an account derives its
 * role with `roleOf`, which takes the highest flag set — so a row that still
 * carries two flags from before Sep 2026 behaves as its stronger role until it
 * is next edited, at which point it is normalised.
 *
 * An account with no flag at all has NO role and can do nothing: every
 * team-scoped read and write is refused (see getTeamFilter / getWriteTeamId),
 * and the route middleware keeps it on the Settings page so a Super Admin can
 * assign one.
 */
export type Role = 'super_admin' | 'site_manager' | 'supervisor' | 'team_lead' | 'supplies_coordinator' | 'viewer' | 'kiosk'

/**
 * The pages a View only account can be given, one tick each, per team (user_view_access,
 * migration 047). `site`: the page is about the whole site, so a tick on any team opens it
 * for that team's site. Employee Overview is left out on purpose (Michael, Dec 2026): it
 * shows private things about people. To add a page: a row here, `requireView` on every
 * read it makes (server/utils/authorize.ts), and a read-only version of its screen.
 */
export type ViewPage = 'schedule' | 'staffing_outlook' | 'supplies' | 'site_metrics'
export const VIEW_PAGES: readonly { key: ViewPage; label: string; description: string; site: boolean }[] = [
  { key: 'schedule', label: 'Schedule', description: "Any day's schedule and hours by job, for this team. Time off shows only as Off.", site: false },
  { key: 'staffing_outlook', label: 'Staffing Outlook', description: 'How well staffed the coming weeks look', site: false },
  { key: 'supplies', label: 'Supplies', description: 'Stock, counts, orders and reports, prices included', site: true },
  { key: 'site_metrics', label: 'Site Metrics', description: 'Staffing and absence totals, no names', site: true },
]
export const isViewPage = (v: unknown): v is ViewPage => VIEW_PAGES.some((p) => p.key === v)

/** What a View only account may open on one team. */
export interface ViewAccess { team_id: string; pages: ViewPage[] }

export interface RoleFlags {
  is_super_admin?: boolean | null
  is_site_manager?: boolean | null
  is_admin?: boolean | null
  is_team_lead?: boolean | null
  is_supplies_coordinator?: boolean | null
  is_viewer?: boolean | null
  is_display_user?: boolean | null
}

/** An account in a session: its role, and for View only the pages it has on the team it's working in. */
export interface Viewer extends RoleFlags {
  view_pages?: string[] | null
}

export const ROLES: { key: Role; label: string; description: string }[] = [
  {
    key: 'super_admin',
    label: 'Super Admin',
    description: 'Everything, on every team, including creating teams. System administrators only.',
  },
  {
    key: 'site_manager',
    label: 'Site Manager',
    description: "Everything a Supervisor can do on their teams, including Site Metrics for the whole site. Only a Super Admin makes someone a Site Manager.",
  },
  {
    key: 'supervisor',
    label: 'Supervisor',
    description: "Runs the team: schedules, approvals, review notes, request rules, blocked dates, the team's user accounts and Site Metrics. Only a Site Manager or Super Admin makes someone a Supervisor.",
  },
  {
    key: 'team_lead',
    label: 'Team Lead / Coordinator',
    description: 'Same as Supervisor, except changing request rules, blocked dates and user accounts. They can see the request rules, locked.',
  },
  {
    key: 'supplies_coordinator',
    label: 'Supplies Coordinator',
    description: "Runs the site's supplies: weekly counts, orders, deliveries and purchase requests. Sees Supplies Management only.",
  },
  {
    key: 'viewer',
    label: 'View only',
    description: 'Opens only the pages you tick, on the teams you pick, and changes nothing.',
  },
  {
    key: 'kiosk',
    label: 'Kiosk',
    description: 'The shared wall iPad: locked to the display board; can submit requests and look them up by UPI.',
  },
]

export const isRole = (v: unknown): v is Role => ROLES.some((r) => r.key === v)

/** Highest flag wins, so a legacy multi-flag row behaves as its stronger role. */
export function roleOf(u: RoleFlags | null | undefined): Role | null {
  if (!u) return null
  if (u.is_super_admin) return 'super_admin'
  if (u.is_site_manager) return 'site_manager'
  if (u.is_admin) return 'supervisor'
  if (u.is_team_lead) return 'team_lead'
  if (u.is_supplies_coordinator) return 'supplies_coordinator'
  if (u.is_viewer) return 'viewer'
  if (u.is_display_user) return 'kiosk'
  return null
}

/** The seven flags for a role — exactly one true. */
export function flagsForRole(role: Role): Required<{ [K in keyof RoleFlags]: boolean }> {
  return {
    is_super_admin: role === 'super_admin',
    is_site_manager: role === 'site_manager',
    is_admin: role === 'supervisor',
    is_team_lead: role === 'team_lead',
    is_supplies_coordinator: role === 'supplies_coordinator',
    is_viewer: role === 'viewer',
    is_display_user: role === 'kiosk',
  }
}

export const roleLabel = (role: Role | null): string =>
  ROLES.find((r) => r.key === role)?.label ?? 'No role'

/** Badge colours for a role, shared by Settings' account card and user list. */
export const roleBadgeClass = (role: Role | null): string =>
  ({
    super_admin: 'bg-purple-100 text-purple-800',
    site_manager: 'bg-cyan-100 text-cyan-800',
    supervisor: 'bg-blue-100 text-blue-800',
    team_lead: 'bg-teal-100 text-teal-800',
    supplies_coordinator: 'bg-orange-100 text-orange-800',
    viewer: 'bg-gray-200 text-gray-800',
    kiosk: 'bg-amber-100 text-amber-800',
  } as Record<Role, string>)[role as Role] ?? 'bg-gray-100 text-gray-800'

/**
 * Supervisor or above: request rules, blocked dates, the team's user accounts. A Site
 * Manager passes every check a Supervisor does; the one thing more is making Supervisors
 * (canGiveRole).
 */
export const canManageTeam = (u: RoleFlags | null | undefined): boolean => {
  const r = roleOf(u)
  return r === 'super_admin' || r === 'site_manager' || r === 'supervisor'
}

/** Team Lead or above: approvals, review notes, errors, attendance points. */
export const canLead = (u: RoleFlags | null | undefined): boolean => {
  const r = roleOf(u)
  return r === 'super_admin' || r === 'site_manager' || r === 'supervisor' || r === 'team_lead'
}

export const isViewer = (u: RoleFlags | null | undefined): boolean => roleOf(u) === 'viewer'

/** A View only account that was given `page` on the team it's working in. */
export const canView = (u: Viewer | null | undefined, page: ViewPage): boolean =>
  isViewer(u) && !!u?.view_pages?.includes(page)

/** Who can open these pages at all: the roles that use them, and View only where ticked. */
export const canSeeSchedule = (u: Viewer | null | undefined): boolean => canLead(u) || canView(u, 'schedule')
export const canSeeOutlook = (u: Viewer | null | undefined): boolean => canLead(u) || canView(u, 'staffing_outlook')
export const canSeeSupplies = (u: Viewer | null | undefined): boolean => canUseSupplies(u) || canView(u, 'supplies')

/**
 * Site Metrics (docs/SITE-METRICS.md): staffing, absence, attrition and leave for the
 * whole site of the session's team. Supervisors, Site Managers and Super Admins, and
 * View only where ticked.
 */
export const canViewSiteMetrics = (u: Viewer | null | undefined): boolean => canManageTeam(u) || canView(u, 'site_metrics')

/** Who gives a role to an account, or takes it away: the lowest role that may (Michael, Jan 2027). */
const GIVEN_BY: Record<Role, 'super_admin' | 'site_manager' | 'supervisor'> = {
  super_admin: 'super_admin',
  site_manager: 'super_admin',
  supervisor: 'site_manager',
  team_lead: 'supervisor',
  supplies_coordinator: 'supervisor',
  viewer: 'supervisor',
  kiosk: 'supervisor',
}
/** May this person make someone a `role`, or change the role of someone who is one? */
export const canGiveRole = (u: RoleFlags | null | undefined, role: Role): boolean => {
  const r = roleOf(u)
  return r === 'super_admin' || (r === 'site_manager' && GIVEN_BY[role] !== 'super_admin') || (r === 'supervisor' && GIVEN_BY[role] === 'supervisor')
}
/** "a Super Admin": who to ask for a role this person can't give. */
export const giversOf = (role: Role): string =>
  GIVEN_BY[role] === 'super_admin' ? 'a Super Admin' : GIVEN_BY[role] === 'site_manager' ? 'a Site Manager or Super Admin' : 'a Supervisor or above'

/**
 * Roles that may work in more than one team (migration 027): a Super Admin gives
 * them extra teams. A Super Admin already has every team; a kiosk or a Supplies
 * Coordinator is one screen or one job at one site.
 */
export const roleHoldsExtraTeams = (role: Role | null | ''): boolean =>
  role === 'site_manager' || role === 'supervisor' || role === 'team_lead'

/**
 * WORKING in Supplies Management (docs/SUPPLIES.md): the coordinator runs it; Supervisors and
 * Super Admins see it and can cover for the coordinator. Team Leads don't open it. Only
 * looking at it is canSeeSupplies.
 */
export const canUseSupplies = (u: RoleFlags | null | undefined): boolean => {
  const r = roleOf(u)
  return r === 'super_admin' || r === 'site_manager' || r === 'supervisor' || r === 'supplies_coordinator'
}

/** Where each View only page is. The schedule opens on today, by this device's calendar. */
export const viewPagePath = (page: ViewPage): string =>
  page === 'schedule' ? `/schedule/${toLocalISO(new Date())}` : page === 'staffing_outlook' ? '/staffing-outlook' : page === 'supplies' ? '/supplies' : '/site-metrics'

/** The View only page an address belongs to, or null. Create Schedule (/schedule/tomorrow) is an editor, not a view. */
export const viewPageAt = (path: string): ViewPage | null => {
  if (/^\/schedule\/\d{4}-\d{2}-\d{2}$/.test(path)) return 'schedule'
  if (path === '/staffing-outlook') return 'staffing_outlook'
  if (path === '/supplies' || path.startsWith('/supplies/')) return 'supplies'
  if (path === '/site-metrics') return 'site_metrics'
  return null
}

/**
 * Where an account lands after signing in, and for some the one place they may stay: a
 * kiosk is locked to the display board, a Supplies Coordinator to Supplies Management
 * (plus Settings, for their own account). View only goes straight to its page when it has
 * one, to the home page when it has more. middleware/auth.global.ts enforces it.
 */
export const homePath = (u: Viewer | null | undefined): string => {
  const r = roleOf(u)
  if (r === 'kiosk') return '/display'
  if (r === 'supplies_coordinator') return '/supplies'
  if (r === 'viewer') {
    const pages = VIEW_PAGES.filter((p) => canView(u, p.key))
    return pages.length === 1 ? viewPagePath(pages[0]!.key) : pages.length ? '/' : '/settings'
  }
  return '/'
}

/** A page's way back (UiPageHeader `back`): nowhere for an account whose home is the page it's on. */
export const homeLink = (u: Viewer | null | undefined): { to: string; label: string } | null =>
  homePath(u) === '/' ? { to: '/', label: 'Home' } : null

/** May this account open this page of the app? Only View only is walled page by page. */
export const mayOpen = (u: Viewer | null | undefined, path: string): boolean => {
  if (!isViewer(u) || path === '/settings') return true
  if (path === '/') return homePath(u) === '/'
  const page = viewPageAt(path)
  return !!page && canView(u, page)
}
