<!--
  The site this session works in — the current team's site (migration 029) — beside
  Logout on the home page. For a Super Admin, who may work in every team, it's also how
  to change site: picking one switches to a team there (their home team if it's at that
  site, else the first by name), and the home page's team pills then list that site's
  teams (TeamSwitcher site-only). Everyone else sees it as a label.
-->
<template>
  <div v-if="current">
    <div v-if="canPick" class="relative">
      <svg class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="BUILDING" />
      </svg>
      <select
        :key="resets"
        aria-label="Site"
        :value="current.key"
        :disabled="switching"
        class="h-9 rounded-full border border-gray-300 bg-white pl-9 pr-8 text-sm font-medium text-gray-800 hover:border-blue-400 disabled:opacity-60"
        @change="pick(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="s in sites" :key="s.key" :value="s.key">{{ s.name }}</option>
      </select>
    </div>
    <span
      v-else
      class="inline-flex h-9 items-center gap-1.5 rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-800"
    >
      <svg class="h-4 w-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="BUILDING" />
      </svg>
      <span class="sr-only">Site: </span><span>{{ current.name }}</span>
    </span>
  </div>
</template>

<script setup lang="ts">
import type { TeamOption } from '~/composables/useAuth'

const BUILDING = 'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4'
/** A team that isn't in a site yet (Settings → Teams) groups under this. */
const NO_SITE = 'none'

const { user, myTeams, switchTeam } = useAuth()

const siteKey = (t: TeamOption) => t.site_id ?? NO_SITE
const siteName = (t: TeamOption) => t.site_name ?? 'No site'

const current = computed(() => {
  const team = myTeams.value.find((t) => t.id === user.value?.team_id)
  return team ? { key: siteKey(team), name: siteName(team) } : null
})
/** Every site among the account's teams, by name; "No site" last. */
const sites = computed(() => {
  const bySite = new Map<string, string>()
  for (const t of myTeams.value) bySite.set(siteKey(t), siteName(t))
  return [...bySite].map(([key, name]) => ({ key, name }))
    .sort((a, b) => Number(a.key === NO_SITE) - Number(b.key === NO_SITE) || a.name.localeCompare(b.name))
})
const canPick = computed(() => !!user.value?.is_super_admin && sites.value.length > 1)

const switching = ref(false)
const resets = ref(0)
const pick = (key: string) => {
  if (key === current.value?.key) return
  const there = myTeams.value.filter((t) => siteKey(t) === key)
  const team = there.find((t) => t.home) ?? there[0]
  if (!team) return
  switching.value = true
  switchTeam(team.id)
  // If the browser's "leave this page?" prompt is cancelled, nothing switched: show
  // the current site again and let the control be used (as TeamSwitcher does).
  setTimeout(() => {
    switching.value = false
    resets.value++
  }, 1500)
}
</script>
