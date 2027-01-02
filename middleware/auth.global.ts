/**
 * Global route middleware - replaces @nuxtjs/supabase auth redirect handling.
 * On server: skip composables (useState/useRequestEvent cause "instance unavailable" in Nitro SSR).
 * On client: use useAuth for redirects.
 */
import { roleOf, homePath, mayOpen, isHowTo, canLead, canManageTeam, canSeeSupplies, viewPageAt } from '~/utils/roles'

export default defineNuxtRouteMiddleware(async (to) => {
  const publicRoutes = ['/login', '/display', '/reset-password']
  const isPublicRoute = publicRoutes.includes(to.path)

  // SERVER: Skip auth check to avoid useState/useNuxtApp - let page render, client will redirect
  if (import.meta.server) {
    return
  }

  // CLIENT: Use useAuth composable
  const { user, fetchCurrentUser } = useAuth()

  // /display is public (a wall board signs in on the page itself) but still needs to
  // know who is signed in, so a Supplies Coordinator who opens it is sent on below.
  // The board loads the account anyway, so this costs no extra request.
  if (user.value === null && (!isPublicRoute || to.path === '/display')) {
    await fetchCurrentUser()
  }

  // Display-only (kiosk) accounts are locked to the display page: they can't reach
  // any other route, even by typing the URL. /display is public, so this only fires
  // for an authenticated display user trying to go elsewhere.
  if (user.value?.is_display_user && to.path !== '/display') {
    return navigateTo('/display')
  }

  // No role = no access. Every data endpoint refuses such an account, so keep it
  // on My account, where it can see why and change its password, until a Super
  // Admin assigns a role.
  if (user.value && roleOf(user.value) === null && to.path !== '/account') {
    return navigateTo('/account')
  }

  // A Supplies Coordinator works on the site's supplies only: Supplies Management,
  // plus Home, the how-to guides and My account. The API refuses them every team read
  // (getTeamFilter), so any other page would only show errors.
  if (
    user.value && roleOf(user.value) === 'supplies_coordinator' &&
    to.path !== '/supplies' && !to.path.startsWith('/supplies/') && to.path !== '/account' && to.path !== '/' && !isHowTo(to.path)
  ) {
    return navigateTo('/supplies')
  }

  // View only: Home, the how-to guides, the pages ticked for it on this team, and its own account. Every other
  // address, the display board included, goes back to where it starts.
  if (user.value && to.path !== '/reset-password' && !mayOpen(user.value, to.path)) {
    return navigateTo(homePath(user.value))
  }

  // Team Leads don't open Supplies Management: they ask for what they need on Purchase
  // requests, so its address goes there instead of to an error.
  if (canLead(user.value) && viewPageAt(to.path) === 'supplies' && !canSeeSupplies(user.value)) {
    return navigateTo('/purchase-requests')
  }

  // Accounts are for Supervisors and up. The API refuses the rest; an old link goes where they start.
  if (user.value && to.path === '/users' && !canManageTeam(user.value)) {
    return navigateTo(homePath(user.value))
  }

  // Signed in already; and Home is only for an account with something to open.
  if (user.value && (to.path === '/login' || (to.path === '/' && homePath(user.value) !== '/'))) {
    return navigateTo(homePath(user.value))
  }
  if (!user.value && !isPublicRoute) return navigateTo('/login')
})
