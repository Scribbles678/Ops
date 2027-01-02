<!--
  The menu down the left of every page (app.vue wraps the pages in it), in Abbott blue: every
  page this account may open, the site and team being worked in, which is also how to change
  it, and the person's own lines. Not on the sign-in pages or the wall display.

  Folded to its icons. It opens over the page when the mouse is on it, when Tab reaches it, or
  with ☰ where there's a finger; the pin keeps it open beside the page, on this computer. On a
  phone it's hidden behind ☰ in a blue bar. How fast: MENU_MS in utils/sideMenu.ts.

  Someone with one team sees its name with nothing to press. Everyone else gets one list, the
  teams under their sites: picking one changes site and team together, in this browser only
  (useAuth().switchTeam, a form POST, so the browser asks about unsaved edits first).

  Also, after a switch (the server redirects back with ?team_switched=1): tells this
  browser's other tabs to reload into the new team, and tidies the address. A failed
  switch comes back as ?team_switch_failed=<reason> and is shown as a toast.
-->
<template>
  <div>
    <template v-if="shown">
      <header class="flex h-14 items-center gap-1 bg-abbott px-1 text-white print:hidden sm:hidden">
        <button ref="burger" type="button" class="flex h-11 w-11 items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-white" aria-label="Open the menu" :aria-expanded="open" @click="opened = 'pressed'">
          <svg class="h-6 w-6" :class="LINES" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>
        <img src="/abbott_full_logo.png" alt="Abbott" class="h-[18px] w-auto shrink-0" />
        <p v-if="place" class="ml-auto min-w-0 truncate pl-3 pr-3 text-sm"><b class="font-semibold">{{ place.site }}</b><template v-if="place.team">&ensp;{{ place.team }}</template></p>
      </header>

      <div v-if="opened === 'pressed'" class="fixed inset-0 z-[45] bg-black/50 print:hidden" @click="shut()" />
      <aside
        ref="menu"
        aria-label="Menu"
        class="fixed inset-y-0 left-0 z-[45] flex flex-col overflow-hidden bg-abbott text-white transition-all motion-reduce:transition-none print:hidden max-sm:w-[272px]"
        :class="[open ? 'sm:w-[248px]' : 'max-sm:invisible max-sm:-translate-x-full sm:w-16', opened && !pinned ? 'shadow-2xl' : '']"
        :style="{ transitionDuration: `${MENU_MS.slide}ms` }"
        @pointerenter="onMouse($event, true)"
        @pointerleave="onMouse($event, false)"
        @focusin="onFocus"
        @focusout="onBlur"
        @keydown.esc="escape"
      >
        <div class="flex h-[60px] shrink-0 items-center pl-4 pr-2">
          <!-- Folded, only the logo's first letter shows: the rest is past the edge. -->
          <span class="block h-[26px] shrink-0 overflow-hidden" :class="open ? 'w-[166px]' : 'w-[166px] sm:w-[31px]'"><img src="/abbott_full_logo.png" alt="Abbott" class="h-[26px] w-[165px] max-w-none" /></span>
          <button v-if="roomy && open" type="button" class="ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-white" :class="pinned ? 'bg-white text-abbott' : 'hover:bg-white/15'" aria-label="Keep the menu open" :aria-pressed="pinned" @click="pin">
            <svg class="h-5 w-5" :class="LINES" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 7 4 4H6l4-4zM12 14v7" /></svg>
          </button>
        </div>
        <button v-if="!open" type="button" class="hidden sm:[@media(any-pointer:coarse)]:flex" :class="LINE" aria-label="Open the menu" @click="opened = 'pressed'">
          <svg :class="[ICON, LINES]" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>

        <component
          :is="myTeams.length > 1 ? 'button' : 'p'"
          v-if="place"
          :type="myTeams.length > 1 ? 'button' : undefined"
          class="flex"
          :class="[LINE, myTeams.length > 1 ? 'hover:bg-white/15 disabled:opacity-60' : '', open && myTeams.length > 1 ? 'ring-1 ring-inset ring-white/50' : '']"
          :aria-expanded="myTeams.length > 1 ? picking : undefined"
          :disabled="myTeams.length > 1 ? switching : undefined"
          @click="myTeams.length > 1 && choose($event)"
        >
          <svg :class="[ICON, LINES]" viewBox="0 0 24 24" aria-hidden="true"><path :d="BUILDING" /></svg>
          <span :class="WORDS" class="flex-1"><span class="sr-only">Working in </span><b class="font-semibold">{{ place.site }}</b><template v-if="place.team">&ensp;{{ place.team }}</template><span v-if="myTeams.length > 1" class="sr-only">. Change site or team</span></span>
          <svg v-if="myTeams.length > 1" class="h-4 w-4 shrink-0" :class="[LINES, open ? '' : 'sm:hidden', picking ? 'rotate-180' : '']" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </component>

        <div v-if="picking && open" role="group" aria-label="Sites and teams" class="min-h-0 w-[272px] flex-1 overflow-y-auto pb-3 sm:w-[248px]">
          <div v-if="myTeams.length > SEARCH_FROM" class="px-2 pt-2">
            <label for="find-team" class="sr-only">Find a site or team</label>
            <input id="find-team" ref="findBox" v-model="find" type="search" autocomplete="off" placeholder="Find a site or team" class="field" @keydown.enter.prevent="found.length === 1 && found[0]!.teams.length === 1 && pick(found[0]!.teams[0]!.id)" />
          </div>
          <p v-if="!found.length" class="px-5 py-4 text-sm">Nothing called that.</p>
          <section v-for="s in found" :key="s.site" :aria-label="s.site">
            <h2 class="px-5 pb-1 pt-3 text-[13px]">{{ s.site }}</h2>
            <button v-for="t in s.teams" :key="t.id" type="button" class="flex" :class="[LINE, t.id === user?.team_id ? HERE : 'hover:bg-white/15']" :aria-current="t.id === user?.team_id" @click="pick(t.id)">
              <span class="min-w-0 truncate">{{ teamInSite(t) }}<template v-if="t.home"> (home)</template></span>
            </button>
          </section>
        </div>

        <nav v-else aria-label="Pages" class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-2 [scrollbar-width:none]">
          <section v-for="g in groups" :key="g.title">
            <h2 v-if="g.title" class="relative flex h-6 items-end whitespace-nowrap px-5 text-[13px] leading-5">
              <span v-if="!open" class="absolute left-[18px] top-3 w-7 border-t border-white/50 max-sm:hidden" />
              <span :class="open ? '' : 'sm:opacity-0'">{{ g.title }}</span>
            </h2>
            <NuxtLink v-for="p in g.pages" :key="p.name" :to="p.to" class="flex" :class="[LINE, p.here ? HERE : 'hover:bg-white/15']" :aria-current="p.here ? 'page' : undefined" @click="opened === 'pressed' && shut()">
              <svg :class="[ICON, LINES]" viewBox="0 0 24 24" aria-hidden="true"><path :d="MENU_ICONS[p.icon]" /></svg>
              <span :class="WORDS">{{ p.name }}</span>
            </NuxtLink>
          </section>
        </nav>

        <div class="shrink-0 border-t border-white/30 py-1.5">
          <template v-if="account && open">
            <p class="truncate px-5 py-1 text-[13px]">{{ roleLabel(roleOf(user)) }}</p>
            <NuxtLink v-if="homePath(user) !== '/account'" to="/how-to" class="flex" :class="[LINE, route.path.startsWith('/how-to') ? HERE : 'hover:bg-white/15']" :aria-current="route.path === '/how-to' ? 'page' : undefined" @click="account = false; opened === 'pressed' && shut()">How-to guides</NuxtLink>
            <NuxtLink to="/account" class="flex" :class="[LINE, route.path === '/account' ? HERE : 'hover:bg-white/15']" :aria-current="route.path === '/account' ? 'page' : undefined" @click="account = false; opened === 'pressed' && shut()">My account</NuxtLink>
            <button v-if="homePath(user) === '/'" type="button" class="flex hover:bg-white/15" :class="LINE" @click="chooseBackground">Background</button>
            <button type="button" class="flex hover:bg-white/15" :class="LINE" @click="loggingOut = true">Log out</button>
          </template>
          <button ref="you" type="button" class="flex hover:bg-white/15" :class="LINE" :aria-expanded="account" @click="account = !account; show($event)">
            <span class="-ml-1 -mr-1 flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-[#D6DBFC] text-xs font-semibold text-[#000075]" aria-hidden="true">{{ initials }}</span>
            <span :class="WORDS" class="flex-1">{{ name }}</span>
            <svg class="h-4 w-4 shrink-0" :class="[LINES, open ? '' : 'sm:hidden', account ? '' : 'rotate-180']" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </button>
        </div>
      </aside>
      <!-- Beside the menu, at its foot, so the page behind can be seen changing. -->
      <LazyHomeBackground v-if="background" class="fixed inset-x-2 bottom-2 z-[46] transition-[left] motion-reduce:transition-none print:hidden sm:right-auto sm:w-[340px]" :class="open ? 'sm:left-[256px]' : 'sm:left-[72px]'" @close="closeBackground" />
      <UiConfirmDialog v-if="loggingOut" title="Log out?" confirm-label="Log out" :busy="leaving" @confirm="leave" @cancel="loggingOut = false" />
    </template>

    <div class="transition-[padding] motion-reduce:transition-none print:!pl-0" :class="shown ? (pinned ? 'sm:pl-[248px]' : 'sm:pl-16') : ''" :style="{ transitionDuration: `${MENU_MS.slide}ms` }"><slot /></div>
  </div>
</template>

<script setup lang="ts">
import { announceAuthChange } from '~/composables/useAuth'
import { homePath, roleLabel, roleOf } from '~/utils/roles'
import { MENU_ICONS, MENU_MS, PIN_FROM, menuPages } from '~/utils/sideMenu'
import { placeOf, teamInSite, teamsBySite } from '~/utils/siteTeams'

const BUILDING = 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4'
const LINES = 'fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]'
const ICON = 'h-[22px] w-[22px] shrink-0'
/** One line of the menu. Its icon stays where it is while the menu opens around it. */
const LINE = 'mx-2 mb-0.5 h-11 w-[calc(100%-16px)] shrink-0 items-center gap-4 overflow-hidden whitespace-nowrap rounded-lg px-[13px] text-left text-[15px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white sm:[@media(pointer:fine)]:h-10 sm:[@media(pointer:fine)]:text-sm'
const HERE = 'bg-white !font-semibold text-abbott-dark'
const HIDDEN_ON = ['/login', '/display', '/reset-password']
/** More teams than this and the list gets a box to find one. */
const SEARCH_FROM = 8
const PINNED = 'menu-pinned'

const { user, myTeams, switchTeam, logout } = useAuth()
const route = useRoute()
const router = useRouter()
const toast = useToast()

const shown = computed(() => !!user.value && roleOf(user.value) !== 'kiosk' && !HIDDEN_ON.includes(route.path))
const team = computed(() => myTeams.value.find((t) => t.id === user.value?.team_id) ?? null)
const place = computed(() => (team.value ? placeOf(team.value) : null))

// Open: pinned, or for now, because of a mouse, the keyboard, or a press (which puts a shade over the page).
const menu = ref<HTMLElement | null>(null)
const burger = ref<HTMLElement | null>(null)
const opened = ref<'' | 'mouse' | 'keys' | 'pressed'>('')
const wide = window.matchMedia(`(min-width: ${PIN_FROM}px)`)
const roomy = ref(wide.matches)
const keep = ref(localStorage.getItem(PINNED) === '1')
const pinned = computed(() => keep.value && roomy.value)
const open = computed(() => pinned.value || !!opened.value)
const WORDS = computed(() => `min-w-0 truncate transition-opacity ${open.value ? '' : 'sm:opacity-0'}`)

let timer: ReturnType<typeof setTimeout> | undefined
const shut = () => {
  clearTimeout(timer)
  const back = opened.value === 'pressed' && menu.value?.contains(document.activeElement)
  opened.value = ''
  if (back) burger.value?.focus()
}
/** A finger's "enter" comes with every tap: only a mouse hovers. */
const onMouse = (e: PointerEvent, over: boolean) => {
  if (e.pointerType !== 'mouse') return
  clearTimeout(timer)
  if (over) {
    now.value = new Date()
    if (!opened.value) timer = setTimeout(() => { opened.value = 'mouse' }, MENU_MS.openAfter)
  } else if (opened.value === 'mouse' && document.activeElement !== findBox.value) timer = setTimeout(shut, MENU_MS.closeAfter)
}
const onFocus = (e: FocusEvent) => { if (!opened.value && (e.target as HTMLElement).matches(':focus-visible')) opened.value = 'keys' }
const onBlur = (e: FocusEvent) => { if (opened.value && opened.value !== 'pressed' && !menu.value?.contains(e.relatedTarget as Node) && !menu.value?.matches(':hover')) shut() }
const escape = () => { if (picking.value) picking.value = false; else shut() }
/** Something in the folded menu was pressed that needs it open. */
const show = (e: MouseEvent) => { if (!opened.value) opened.value = (e as PointerEvent).pointerType === 'mouse' ? 'mouse' : e.detail ? 'pressed' : 'keys' }
const pin = () => {
  keep.value = !keep.value
  localStorage.setItem(PINNED, keep.value ? '1' : '')
  opened.value = 'mouse'
}
const onWide = () => { roomy.value = wide.matches }
onMounted(() => wide.addEventListener('change', onWide))
onBeforeUnmount(() => { wide.removeEventListener('change', onWide); clearTimeout(timer) })
watch(open, (is) => { if (!is) picking.value = account.value = false })
watch(shown, () => { background.value = false })

// The Schedule line goes to today: looked up again on every page and when the mouse comes, as a tab stays open overnight.
const now = ref(new Date())
watch(() => route.path, () => { now.value = new Date() })
const groups = computed(() => menuPages(user.value, route.path, now.value))

const picking = ref(false)
const find = ref('')
const findBox = ref<HTMLInputElement | null>(null)
const found = computed(() => teamsBySite(myTeams.value, find.value))
const choose = async (e: MouseEvent) => {
  show(e)
  find.value = ''
  picking.value = !picking.value
  await nextTick()
  // With a finger, a focused box brings up the keyboard over the list.
  if (picking.value && window.matchMedia('(pointer: fine)').matches) findBox.value?.focus()
}
const switching = ref(false)
const pick = (teamId: string) => {
  picking.value = false
  if (opened.value === 'pressed') shut()
  if (teamId === user.value?.team_id) return
  switching.value = true
  switchTeam(teamId)
  // If the browser's "leave this page?" prompt is cancelled, nothing switched and the page
  // stays: let the menu be used again.
  setTimeout(() => { switching.value = false }, 1500)
}

const account = ref(false)
const name = computed(() => user.value?.full_name || user.value?.username || user.value?.email || '')
const initials = computed(() => {
  const words = name.value.split(/[\s@.]+/).filter(Boolean)
  return `${words[0]?.[0] ?? ''}${words.length > 1 && !name.value.includes('@') ? words.at(-1)![0] : ''}`.toUpperCase()
})
/** Home's background, chosen on whatever page is open. The menu folds out of the way first. */
const you = ref<HTMLElement | null>(null)
const background = ref(false)
const chooseBackground = () => {
  account.value = false
  shut()
  background.value = true
}
const closeBackground = (back: boolean) => {
  background.value = false
  if (!back) return
  // Focus opens the menu for someone using Tab; here it only goes back to where it was.
  const was = opened.value
  ;(burger.value?.offsetParent ? burger.value : you.value)?.focus()
  opened.value = was
}
const loggingOut = ref(false)
const leaving = ref(false)
const leave = async () => {
  leaving.value = true
  await logout()
  leaving.value = loggingOut.value = false
  opened.value = ''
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
