<!--
  What a View only account may open (Settings → Users, Create / Edit; migration 047): a
  site, a team, and a tick per page. A Super Admin can add more teams; a supervisor ticks
  pages for the team they're in, and sees what a Super Admin gave elsewhere. The first team
  is the account's home team. The server checks all of it (readViewAccess).
-->
<template>
  <div class="space-y-3">
    <fieldset v-for="(a, n) in modelValue" :key="n" class="rounded-lg border border-gray-300 px-3 pb-2 pt-1">
      <legend class="px-1 text-sm font-medium text-gray-700">{{ n ? 'Another team' : 'What they can see' }}</legend>

      <div v-if="canPickTeam" class="grid grid-cols-2 gap-2">
        <div>
          <label :for="`${id}-site-${n}`" class="field-label">Site</label>
          <select :id="`${id}-site-${n}`" class="field" :value="siteKey(teamOf(a))" @change="pickSite(n, ($event.target as HTMLSelectElement).value)">
            <option v-for="s in sites" :key="s.key" :value="s.key" :disabled="s.key !== siteKey(teamOf(a)) && !firstFree(s.key)">{{ s.name }}</option>
          </select>
        </div>
        <div>
          <label :for="`${id}-team-${n}`" class="field-label">Team</label>
          <select :id="`${id}-team-${n}`" class="field" :value="a.team_id" @change="set(n, { team_id: ($event.target as HTMLSelectElement).value })">
            <option v-for="t in teamsAt(siteKey(teamOf(a)))" :key="t.id" :value="t.id" :disabled="t.id !== a.team_id && taken(t.id)">{{ t.name }}</option>
          </select>
        </div>
      </div>

      <div v-for="g in groups(a)" :key="g.title" class="mt-2">
        <p class="text-[13px] text-gray-600">{{ g.title }}</p>
        <p v-if="g.why" class="py-1 text-sm text-gray-700">{{ g.why }}</p>
        <template v-else>
          <label v-for="p in g.pages" :key="p.key" class="flex min-h-[44px] cursor-pointer items-center gap-3 py-1 sm:min-h-0">
            <input type="checkbox" class="h-5 w-5 shrink-0 sm:h-4 sm:w-4" :checked="a.pages.includes(p.key)" @change="toggle(n, p.key)" />
            <span class="text-sm text-gray-900">{{ p.label }}<span class="block text-[13px] text-gray-600">{{ p.description }}</span></span>
          </label>
        </template>
      </div>

      <p v-if="!a.pages.length" class="mt-1 text-sm font-medium text-orange-800">Tick at least one page.</p>
      <button v-if="n" type="button" class="link text-sm" @click="emit('update:modelValue', modelValue.filter((_, i) => i !== n))">Remove this team</button>
    </fieldset>

    <button v-if="canPickTeam && anyFree" type="button" class="link text-sm" @click="addTeam">+ Add another team</button>
    <p v-if="elsewhere.length" class="text-sm text-gray-700">
      Also: {{ accessLines(elsewhere).join('; ') }}. Only a Super Admin changes other teams.
    </p>
  </div>
</template>

<script setup lang="ts">
import { VIEW_PAGES, type ViewAccess, type ViewPage } from '~/utils/roles'
import { accessLines, type AccessNamed } from '~/utils/roleHelp'

interface Team { id: string; name: string; site_id?: string | null; site_name?: string | null }
const props = withDefaults(defineProps<{
  modelValue: ViewAccess[]
  teams: Team[]
  /** A Super Admin: any team, and more than one. */
  canPickTeam: boolean
  /** For a supervisor: what the account has on teams that aren't theirs to change. */
  elsewhere?: AccessNamed[]
}>(), { elsewhere: () => [] })
const emit = defineEmits<{ 'update:modelValue': [access: ViewAccess[]] }>()
const id = useId()

/** Teams a Super Admin hasn't put in a site yet group under this. */
const NO_SITE = 'none'
const teamOf = (a: ViewAccess) => props.teams.find((t) => t.id === a.team_id)
const siteKey = (t?: Team) => t?.site_id ?? NO_SITE
const teamsAt = (site: string) => props.teams.filter((t) => siteKey(t) === site)
const sites = computed(() => {
  const all = new Map(props.teams.map((t) => [siteKey(t), t.site_name ?? 'No site yet']))
  return [...all].map(([key, name]) => ({ key, name })).sort((a, b) => Number(a.key === NO_SITE) - Number(b.key === NO_SITE) || a.name.localeCompare(b.name))
})
const taken = (teamId: string) => props.modelValue.some((a) => a.team_id === teamId)
const firstFree = (site: string) => teamsAt(site).find((t) => !taken(t.id))
const anyFree = computed(() => props.teams.some((t) => !taken(t.id)))

/** The team's pages, then the ones about its whole site. */
const groups = (a: ViewAccess) => {
  const team = teamOf(a)
  return [
    { title: `${team?.name ?? 'This team'} only`, pages: VIEW_PAGES.filter((p) => !p.site), why: '' },
    {
      title: team?.site_name ? `All of ${team.site_name}` : 'The whole site',
      pages: VIEW_PAGES.filter((p) => p.site),
      why: team?.site_id ? '' : "Supplies and Site Metrics need this team to be in a site first (Settings → Teams).",
    },
  ]
}

const set = (n: number, change: Partial<ViewAccess>) =>
  emit('update:modelValue', props.modelValue.map((a, i) => (i === n ? { ...a, ...change } : a)))
const toggle = (n: number, page: ViewPage) => {
  const pages = props.modelValue[n]!.pages
  set(n, { pages: pages.includes(page) ? pages.filter((p) => p !== page) : [...pages, page] })
}
const pickSite = (n: number, site: string) => {
  const team = firstFree(site)
  if (team) set(n, { team_id: team.id })
}
/** Another team at the same site first: that's the usual reason for a second one. */
const addTeam = () => {
  const here = siteKey(teamOf(props.modelValue.at(-1)!))
  const team = firstFree(here) ?? props.teams.find((t) => !taken(t.id))
  if (team) emit('update:modelValue', [...props.modelValue, { team_id: team.id, pages: [] }])
}
</script>
