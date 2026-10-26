/**
 * The role universe — ONE place, shared by the server (authorize.ts, the user
 * endpoints) and the client (Settings page, route middleware).
 *
 * Roles are stored as six boolean flags on user_profiles, for history's sake
 * (is_team_lead arrived in migration 021, is_supplies_coordinator in 030,
 * is_site_manager in 035; the other three predate them). An
 * account holds exactly ONE role: the user endpoints write all six flags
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
export type Role = 'super_admin' | 'site_manager' | 'supervisor' | 'team_lead' | 'supplies_coordinator' | 'kiosk'

export interface RoleFlags {
  is_super_admin?: boolean | null
  is_site_manager?: boolean | null
  is_admin?: boolean | null
  is_team_lead?: boolean | null
  is_supplies_coordinator?: boolean | null
  is_display_user?: boolean | null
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
    description: "Runs the team: schedules, approvals, review notes, request rules, blocked dates, the team's user accounts and Site Metrics.",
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
  if (u.is_display_user) return 'kiosk'
  return null
}

/** The six flags for a role — exactly one true. */
export function flagsForRole(role: Role): Required<{ [K in keyof RoleFlags]: boolean }> {
  return {
    is_super_admin: role === 'super_admin',
    is_site_manager: role === 'site_manager',
    is_admin: role === 'supervisor',
    is_team_lead: role === 'team_lead',
    is_supplies_coordinator: role === 'supplies_coordinator',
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
    kiosk: 'bg-amber-100 text-amber-800',
  } as Record<Role, string>)[role as Role] ?? 'bg-gray-100 text-gray-800'

/**
 * Supervisor or above: request rules, blocked dates, the team's user accounts. A Site
 * Manager has exactly a Supervisor's rights for now (Oct 2026), so it passes every
 * check a Supervisor does.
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

/**
 * Site Metrics (docs/SITE-METRICS.md): staffing, absence, attrition and leave for the
 * whole site of the session's team. Supervisors, Site Managers and Super Admins.
 */
export const canViewSiteMetrics = (u: RoleFlags | null | undefined): boolean => canManageTeam(u)

/** Roles only a Super Admin may give an account, or take away from one. */
export const SUPER_ADMIN_ASSIGNED_ROLES: readonly Role[] = ['super_admin', 'site_manager']

/**
 * Roles that may work in more than one team (migration 027): a Super Admin gives
 * them extra teams. A Super Admin already has every team; a kiosk or a Supplies
 * Coordinator is one screen or one job at one site.
 */
export const roleHoldsExtraTeams = (role: Role | null | ''): boolean =>
  role === 'site_manager' || role === 'supervisor' || role === 'team_lead'

/**
 * Supplies Management (docs/SUPPLIES.md): the coordinator runs it; Supervisors and
 * Super Admins see it and can cover for the coordinator. Team Leads don't open it.
 */
export const canUseSupplies = (u: RoleFlags | null | undefined): boolean => {
  const r = roleOf(u)
  return r === 'super_admin' || r === 'site_manager' || r === 'supervisor' || r === 'supplies_coordinator'
}

/**
 * Where an account lands after signing in, and the one place it may stay: a kiosk
 * is locked to the display board, a Supplies Coordinator to Supplies Management
 * (plus Settings, for their own account). middleware/auth.global.ts enforces it.
 */
export const homePath = (u: RoleFlags | null | undefined): string => {
  const r = roleOf(u)
  if (r === 'kiosk') return '/display'
  if (r === 'supplies_coordinator') return '/supplies'
  return '/'
}
