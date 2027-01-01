/**
 * What each role can do, in words: ROLE_TABLE for the comparison on Settings → Users
 * (components/settings/RoleCompare.vue), ROLE_POWERS for the ⓘ on My account (RoleHelp.vue).
 * Keep it in step with what the server allows: server/utils/authorize.ts, and the tables in
 * docs/ROLES.md. A View only account's own list is built from its ticks, so it can't be wrong.
 */
import { VIEW_PAGES, type Role } from './roles'

export interface Powers { lead: string; items: string[] }

/** What a View only account has on one team, with the names to say it with. */
export interface AccessNamed { name: string; site_name?: string | null; pages: readonly string[] }

// ---- Every role side by side ----------------------------------------------------------------
/** A Site Manager can do exactly what a Supervisor can, so they share a column. */
export const ROLE_COLUMNS = ['Super Admin', 'Site Manager, Supervisor', 'Team Lead', 'Supplies Coordinator', 'View only', 'Kiosk'] as const
/** '' = can't open it. In the order of ROLE_COLUMNS. */
export const ROLE_TABLE: { area: string; cells: [string, string, string, string, string, string] }[] = [
  { area: 'Schedules', cells: ['Edit', 'Edit', 'Edit', '', 'If ticked', "Today's board"] },
  { area: 'Time off and requests', cells: ['Edit', 'Edit', 'Within limits', '', '', 'Ask only'] },
  { area: 'Team Setup', cells: ['Edit', 'Edit', 'Edit', '', '', ''] },
  { area: 'Employee Overview', cells: ['Edit', 'Edit', 'Edit', '', '', ''] },
  { area: 'Staffing Outlook', cells: ['View', 'View', 'View', '', 'If ticked', ''] },
  { area: 'Site Metrics', cells: ['Edit', 'View', '', '', 'If ticked', ''] },
  { area: 'Supplies', cells: ['Edit', 'Ask only', 'Ask only', 'Edit', 'If ticked', ''] },
  { area: 'Leaves and request rules', cells: ['Edit', 'Edit', 'View', '', '', ''] },
  { area: 'User accounts', cells: ['Edit', 'Own team', '', '', '', ''] },
  { area: 'Teams and sites', cells: ['Edit', '', '', '', '', ''] },
]
export const ROLE_NOTES = [
  'If ticked: view only, and only the pages and teams ticked for that person. Press Edit on their row to see them.',
  "Ask only, for Supplies: send purchase requests, and see what's coming in on a calendar.",
  'Within limits: a blocked day, or one with no hours left, takes a Supervisor or above.',
  'Only a Super Admin makes someone a Site Manager or a Super Admin.',
]

const NOT_THEIRS = 'Everything else, including Employee Overview'

export const ROLE_POWERS: Record<Role, Powers[]> = {
  super_admin: [
    { lead: 'Can change', items: ['Everything a Supervisor can, on every team', 'Supplies and its settings', 'Teams, their time zones and sites', 'Every account, Super Admins and Site Managers included', "Site Metrics' settings"] },
    { lead: 'Can only see', items: ['Staffing Outlook', 'Site Metrics, for any site', 'The change logs'] },
  ],
  site_manager: [
    { lead: 'Can change', items: ["Everything a Supervisor can, on each team they're given"] },
    { lead: 'Can only see', items: ['Staffing Outlook', 'Site Metrics, for any site', 'What supplies are coming in', 'The change log'] },
    { lead: "Can't open", items: ['Supplies', 'Teams and sites'] },
  ],
  supervisor: [
    { lead: 'Can change', items: ['Everything a Team Lead can', 'Time off over the limits: a blocked day, or no hours left', 'Request rules and blocked dates', 'Leaves of absence', 'The pick-error log, uploaded from Excel', "Their own team's accounts, except Super Admins'"] },
    { lead: 'Can only see', items: ['Staffing Outlook', 'Site Metrics, for any site', 'What supplies are coming in', 'The change log', 'Who was late to the start of a shift'] },
    { lead: "Can't open", items: ['Supplies', 'Teams and sites'] },
  ],
  team_lead: [
    { lead: 'Can change', items: ['Team Setup: employees, training, jobs, shifts and targets', 'Schedules and attendance', 'Time off, and the requests for it, within the limits', 'Employee Overview: notes, errors and attendance points', 'Their own purchase requests'] },
    { lead: 'Can only see', items: ['Staffing Outlook', 'What supplies are coming in', 'Leaves of absence', 'Request rules'] },
    { lead: "Can't open", items: ['Supplies', 'Site Metrics', 'User accounts', 'The change log', 'Late history'] },
  ],
  supplies_coordinator: [
    { lead: 'Can change', items: ['Supplies: counts, orders, deliveries, vendors and purchase requests', "Its settings: the count day, the site's working days and holidays"] },
    { lead: "Can't open", items: ["Supplies' change log", 'Every other page'] },
  ],
  viewer: [
    { lead: 'Can only see', items: ['The pages ticked for them, on the teams picked for them'] },
    { lead: 'Can change', items: ['Their own password'] },
    { lead: "Can't open", items: [NOT_THEIRS] },
  ],
  kiosk: [
    { lead: 'Can only see', items: ['The display board'] },
    { lead: 'Can do', items: ["Send a request in, and look one person's requests up by their UPI"] },
    { lead: "Can't open", items: ['Every other page'] },
  ],
}

/** "Schedule, Mock DC Days" for a team's page; "Supplies, all of Mock DC" for a site's. */
export const accessLines = (access: readonly AccessNamed[]): string[] => [
  ...new Set(VIEW_PAGES.flatMap((p) =>
    access.filter((a) => a.pages.includes(p.key)).map((a) => `${p.label}, ${p.site && a.site_name ? `all of ${a.site_name}` : a.name}`)
  )),
]

/** The same lines said to the person themselves, on My account. */
export const toYou = (powers: Powers[]): Powers[] =>
  powers.map((p) => ({ ...p, items: p.items.map((i) => i.replace(/\bTheir own\b/, 'Your own').replace(/\btheir\b/g, 'your').replace("they're given", "you're given").replace(/\bthem\b/g, 'you')) }))

/** One person's powers: their role's, and for View only exactly what's ticked. */
export const powersOf = (role: Role | null, access?: readonly AccessNamed[] | null): Powers[] => {
  if (!role) return [{ lead: "Can't open", items: ['Anything, until someone gives them a role'] }]
  if (role !== 'viewer' || !access) return ROLE_POWERS[role]
  const lines = accessLines(access)
  return [{ lead: 'Can only see', items: lines.length ? lines : ['Nothing yet: no page is ticked'] }, ...ROLE_POWERS.viewer.slice(1)]
}
