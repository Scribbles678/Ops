import { toLocalISO } from './localDate'
import { canLead, canSeeOutlook, canSeeSchedule, canSeeSupplies, canUseSupplies, canViewSiteMetrics, type Viewer } from './roles'

/**
 * How fast the side menu is, in milliseconds (Michael, Jan 2027: "snappier, just a hair").
 * From the mouse leaving to the menu folded is closeAfter + slide.
 */
export const MENU_MS = {
  /** The mouse has to stay this long before it opens: one passing by does nothing. */
  openAfter: 120,
  /** And be gone this long before it closes: a slip off the edge does nothing. */
  closeAfter: 180,
  /** The slide itself, both ways. */
  slide: 140,
}
/** Kept open beside the page only from this width: narrower, the page would be squeezed. */
export const PIN_FROM = 1280

// Michael, Jan 1, 2027: not wanted for now, but keep it. The page itself still works at
// /staffing-outlook; true puts it in the menu.
const SHOW_STAFFING_OUTLOOK = false

export const MENU_ICONS = {
  team: 'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z',
  schedule: 'M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01',
  create: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  pto: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z M12 11v4m0 0h-2m2 0h2',
  person: 'M16 7a4 4 0 11-8 0 4 4 0 018 0z M6 21v-1a5 5 0 015-5h1 M15 21v-4m3 4v-7m3 7v-2',
  outlook: 'M3 17l6-6 4 4 8-8M14 7h7v7',
  metrics: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  supplies: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  cart: 'M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z',
  settings: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z',
  display: 'M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
}

export interface MenuPage { to: string; name: string; icon: keyof typeof MENU_ICONS; here: boolean }

/** Every page this account may open, in groups, each called what the page is called. `path` is the page on screen. */
export const menuPages = (u: Viewer | null | undefined, path: string, now = new Date()): { title: string; pages: MenuPage[] }[] => {
  const lead = canLead(u)
  const page = (show: boolean, to: string, name: string, icon: MenuPage['icon'], here = path === to || path.startsWith(`${to}/`)) => (show ? [{ to, name, icon, here }] : [])
  return [
    {
      title: 'Schedule',
      pages: [
        ...page(canSeeSchedule(u), `/schedule/${toLocalISO(now)}`, 'Schedule', 'schedule', /^\/schedule(-old)?\/\d/.test(path)),
        ...page(lead, '/schedule/tomorrow', 'Create Schedule', 'create'),
        ...page(lead, '/pto-calendar', 'PTO Calendar', 'pto'),
        ...page(SHOW_STAFFING_OUTLOOK && canSeeOutlook(u), '/staffing-outlook', 'Staffing Outlook', 'outlook'),
      ],
    },
    {
      title: 'Team',
      pages: [
        ...page(lead, '/details', 'Team Setup', 'team'),
        ...page(lead, '/employee-overview', 'Employee Overview', 'person'),
        ...page(lead, '/settings', 'Settings', 'settings'),
      ],
    },
    {
      title: 'Site',
      pages: [
        ...page(canViewSiteMetrics(u), '/site-metrics', 'Site Metrics', 'metrics'),
        ...page(canSeeSupplies(u), '/supplies', 'Supplies', 'supplies'),
        // Team Leads ask the Supplies Coordinator for things; supervisors ask from the Supplies page.
        ...page(lead && !canUseSupplies(u), '/purchase-requests', 'Purchase requests', 'cart'),
        ...page(lead, '/display', 'Display board', 'display'),
      ],
    },
  ].filter((g) => g.pages.length)
}
