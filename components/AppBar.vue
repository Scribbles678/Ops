<!--
  The bar across the top of every page (app.vue): the app's name, which goes Home (on Home
  itself the page says it, large and in the middle: Michael, Jan 2027); the site
  and team being worked in, which is also how to change it; and the person's own menu. Not on
  the sign-in pages or the wall display.

  Someone with one team sees its name with nothing to press. Everyone else gets one list, the
  teams under their sites: picking one changes site and team together, in this browser only
  (useAuth().switchTeam, a form POST, so the browser asks about unsaved edits first).

  Also, after a switch (the server redirects back with ?team_switched=1): tells this
  browser's other tabs to reload into the new team, and tidies the address. A failed
  switch comes back as ?team_switch_failed=<reason> and is shown as a toast.
-->
<template>
  <header v-if="shown" class="border-b border-gray-300 bg-white">
    <div class="flex h-[60px] items-center gap-2 px-3 sm:h-14 sm:gap-3 sm:px-6">
      <NuxtLink v-if="route.path !== '/'" :to="homePath(user)" class="flex min-h-[44px] shrink-0 items-center rounded-lg font-bold text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600" :aria-label="`${APP_NAME}, home`">
        <span class="text-base max-md:hidden">{{ APP_NAME }}</span>
        <span class="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-700 text-sm text-white md:hidden" aria-hidden="true">OH</span>
      </NuxtLink>

      <template v-if="place">
        <p v-if="myTeams.length < 2" class="flex min-w-0 flex-1 items-center gap-2 px-2 text-sm text-gray-900 md:ml-2">
          <svg class="h-[18px] w-[18px] shrink-0 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="BUILDING" /></svg>
          <span class="truncate"><span class="sr-only">You're working in </span><b class="font-semibold">{{ place.site }}</b><span v-if="place.team" class="text-gray-600">&ensp;{{ place.team }}</span></span>
        </p>
        <UiPopover
          v-else
          ref="siteMenu"
          label="Sites and teams"
          sheet
          width="sm:w-[360px]"
          class="flex min-h-[44px] w-full min-w-0 items-center gap-2 rounded-lg border border-gray-400 bg-white px-3 text-sm text-gray-900 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60 sm:min-h-[40px]"
          box-class="min-w-0 max-sm:flex-1 sm:max-w-[420px] md:ml-2"
          :disabled="switching"
          @open="find = ''"
        >
          <template #button>
            <svg class="h-[18px] w-[18px] shrink-0 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="BUILDING" /></svg>
            <span class="min-w-0 flex-1 truncate text-left"><span class="sr-only">Working in </span><b class="font-semibold">{{ place.site }}</b><span v-if="place.team" class="text-gray-600">&ensp;{{ place.team }}</span><span class="sr-only">. Change site or team</span></span>
            <svg class="h-4 w-4 shrink-0 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 9l6 6 6-6" /></svg>
          </template>
          <div v-if="myTeams.length > SEARCH_FROM" class="border-b border-gray-200 p-3">
            <label for="find-team" class="sr-only">Find a site or team</label>
            <input id="find-team" v-model="find" type="search" autocomplete="off" placeholder="Find a site or team" class="field" @keydown.enter.prevent="found.length === 1 && found[0]!.teams.length === 1 && pick(found[0]!.teams[0]!.id)" />
          </div>
          <div class="max-h-[60vh] overflow-y-auto p-2 max-sm:pb-6">
            <p v-if="!found.length" class="px-3 py-4 text-sm text-gray-600">Nothing called that.</p>
            <section v-for="s in found" :key="s.site" class="mb-1" :aria-label="s.site">
              <h2 class="flex items-center gap-2 px-3 pb-1 pt-2 text-[13px] font-semibold text-gray-600">{{ s.site }}</h2>
              <button
                v-for="t in s.teams"
                :key="t.id"
                type="button"
                :aria-current="t.id === user?.team_id"
                class="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-md px-3 text-left text-base hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 sm:min-h-[36px] sm:text-sm"
                :class="t.id === user?.team_id ? 'bg-blue-50 font-semibold text-blue-800' : 'text-gray-900'"
                @click="pick(t.id)"
              >
                <span class="min-w-0 truncate">{{ teamInSite(t) }}<span v-if="t.home" class="font-normal text-gray-600"> (home)</span></span>
                <svg v-if="t.id === user?.team_id" class="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7" /></svg>
              </button>
            </section>
          </div>
        </UiPopover>
      </template>

      <UiPopover
        ref="accountMenu"
        label="Your account"
        side="right"
        box-class="ml-auto shrink-0"
        class="flex min-h-[44px] items-center gap-2 rounded-lg px-1.5 text-sm font-medium text-gray-900 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:min-h-[40px] sm:px-2"
      >
        <template #button>
          <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-900" aria-hidden="true">{{ initials }}</span>
          <span class="max-w-[12rem] truncate max-md:sr-only">{{ name }}</span>
          <svg class="h-4 w-4 shrink-0 text-gray-600 max-md:hidden" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 9l6 6 6-6" /></svg>
        </template>
        <div class="p-2">
          <p class="border-b border-gray-200 px-3 pb-2 pt-1 text-sm"><span class="block truncate font-semibold text-gray-900">{{ name }}</span><span class="text-gray-600">{{ roleLabel(roleOf(user)) }}</span></p>
          <NuxtLink v-for="l in accountLinks" :key="l.to" :to="l.to" :class="LINE" class="mt-1" @click="accountMenu?.close(false)">{{ l.label }}</NuxtLink>
          <button type="button" :class="LINE" class="mt-1" @click="accountMenu?.close(); loggingOut = true">Log out</button>
        </div>
      </UiPopover>
    </div>
    <UiConfirmDialog v-if="loggingOut" title="Log out?" confirm-label="Log out" :busy="leaving" @confirm="leave" @cancel="loggingOut = false" />
  </header>
</template>

<script setup lang="ts">
import { announceAuthChange } from '~/composables/useAuth'
import { APP_NAME } from '~/utils/appName'
import { canLead, homePath, roleLabel, roleOf } from '~/utils/roles'
import { placeOf, teamInSite, teamsBySite } from '~/utils/siteTeams'

const BUILDING = 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4'
const LINE = 'flex min-h-[44px] w-full items-center rounded-md px-3 text-left text-base text-gray-900 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 sm:min-h-[36px] sm:text-sm'
const HIDDEN_ON = ['/login', '/display', '/reset-password']
/** More teams than this and the list gets a box to find one. */
const SEARCH_FROM = 8

const { user, myTeams, switchTeam, logout } = useAuth()
const route = useRoute()
const router = useRouter()
const toast = useToast()

const shown = computed(() => !!user.value && roleOf(user.value) !== 'kiosk' && !HIDDEN_ON.includes(route.path))
const team = computed(() => myTeams.value.find((t) => t.id === user.value?.team_id) ?? null)
const place = computed(() => (team.value ? placeOf(team.value) : null))

const find = ref('')
const found = computed(() => teamsBySite(myTeams.value, find.value))
const siteMenu = ref<{ close: (back?: boolean) => void } | null>(null)
const accountMenu = ref<{ close: (back?: boolean) => void } | null>(null)

const switching = ref(false)
const pick = (teamId: string) => {
  siteMenu.value?.close()
  if (teamId === user.value?.team_id) return
  switching.value = true
  switchTeam(teamId)
  // If the browser's "leave this page?" prompt is cancelled, nothing switched and the page
  // stays: let the menu be used again.
  setTimeout(() => { switching.value = false }, 1500)
}

const name = computed(() => user.value?.full_name || user.value?.username || user.value?.email || '')
const initials = computed(() => {
  const words = name.value.split(/[\s@.]+/).filter(Boolean)
  return `${words[0]?.[0] ?? ''}${words.length > 1 && !name.value.includes('@') ? words.at(-1)![0] : ''}`.toUpperCase()
})
const accountLinks = computed(() => [
  { to: '/settings', label: 'My account' },
  ...(canLead(user.value) ? [{ to: '/settings?tab=rules', label: 'Settings' }] : []),
])
const loggingOut = ref(false)
const leaving = ref(false)
const leave = async () => {
  leaving.value = true
  await logout()
  leaving.value = loggingOut.value = false
}

watch(
  () => [user.value?.id, route.query.team_switched, route.query.team_switch_failed] as const,
  ([id, switched, failed]) => {
    if (!id || (switched === undefined && failed === undefined)) return
    if (switched !== undefined) announceAuthChange({ id, team_id: user.value?.team_id ?? null })
    if (failed !== undefined) toast.error(`Couldn't change team: ${String(failed)}`)
    const { team_switched: _s, team_switch_failed: _f, ...rest } = route.query
    router.replace({ query: rest })
  },
  { immediate: true }
)
</script>
