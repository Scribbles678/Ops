<!--
  Site Metrics (docs/SITE-METRICS.md): staffing, absence, attrition and leave for a whole
  site, or one team at it. Supervisors, Site Managers and Super Admins, for any site (the
  Site menu; it opens on their own). Every number comes from GET /api/site-metrics
  (server/utils/siteMetrics.ts); this page only lays them out, and the CSV is the same
  numbers. ?site= and ?team= keep the choice in the address.
-->
<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <!-- A View only account with just this page has no home page (utils/roles.ts homePath),
           so it gets its account and sign-out here instead. -->
      <UiPageHeader title="Site Metrics" :badge="viewOnly ? 'View only' : ''" :back="livesHere ? null : { to: '/', label: 'Home' }" :actions="actions" />

      <p v-if="!allowed" class="form-error">Site Metrics is for Supervisors, Site Managers and Super Admins.</p>
      <template v-else>
        <!-- What to show. Any site can be viewed, not only the one you work at. -->
        <div v-if="m" class="mb-5 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
          <div v-if="m.sites.length > 1" class="min-w-0 sm:w-56">
            <label for="sm-site" class="field-label">Site</label>
            <select id="sm-site" class="field" :value="siteId || m.site.id" @change="pickSite(picked($event))">
              <option v-for="s in m.sites" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </div>
          <div v-if="m.siteTeams.length > 1" class="min-w-0 sm:w-56">
            <label for="sm-team" class="field-label">Team</label>
            <select id="sm-team" class="field" :value="teamId" @change="pickTeam(picked($event))">
              <option value="">Whole site</option>
              <option v-for="t in m.siteTeams" :key="t.id" :value="t.id">{{ t.name }}</option>
            </select>
          </div>
          <div class="col-span-2 min-w-0 sm:w-56">
            <label for="sm-period" class="field-label">Period</label>
            <select id="sm-period" class="field" :value="periodKey" @change="pickPeriod(picked($event))">
              <option :value="months[0]!.key">{{ months[0]!.label }}</option>
              <option value="ytd">Year to date</option>
              <option value="custom">Choose dates…</option>
              <optgroup label="Earlier months">
                <option v-for="mo in months.slice(1)" :key="mo.key" :value="mo.key">{{ mo.label }}</option>
              </optgroup>
            </select>
          </div>
          <form v-if="periodKey === 'custom'" class="col-span-2 flex flex-wrap items-end gap-3" @submit.prevent="load">
            <div class="flex-1 sm:flex-none"><label for="sm-from" class="field-label">From</label><input id="sm-from" v-model="customFrom" type="date" required class="field" /></div>
            <div class="flex-1 sm:flex-none"><label for="sm-to" class="field-label">To</label><input id="sm-to" v-model="customTo" type="date" required class="field" /></div>
            <button type="submit" class="btn-main">Show</button>
          </form>
        </div>

        <UiLoadState :state="loadError ? 'error' : m ? 'ready' : 'loading'" :message="loadError" @retry="load" />

        <div v-if="m && !loadError" class="space-y-5" :class="loading ? 'opacity-50' : ''" :aria-busy="loading">
          <!-- What every number below is for. -->
          <div>
            <h2 class="text-base font-semibold text-gray-900">{{ scopeTitle }}</h2>
            <p class="text-sm text-gray-600">
              {{ rangeText(m.period.from, m.period.through) }}<template v-if="m.period.through < m.period.to">, so far</template>
              <button v-if="m.team" type="button" class="link ml-3" @click="pickTeam('')">Back to the whole site</button>
            </p>
          </div>

          <p v-if="!m.siteTeams.length" class="panel px-4 py-10 text-center text-sm text-gray-600">This site has no teams yet. A Super Admin adds them in Settings → Teams.</p>
          <template v-else>
            <div>
              <div class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <UiStatTile v-for="k in kpis" :key="k.label" :label="k.label" :value="k.value" :sub="k.sub" :tone="k.past ? 'act' : 'none'">
                  <template #help><SiteMetricsHelpButton :topic="k.topic" :metrics="m" /></template>
                  <span v-for="line in k.lines" :key="line" class="text-[13px] text-gray-600">{{ line }}</span>
                </UiStatTile>
              </div>
              <p v-if="gapNotes.length" class="mt-2 text-[13px] text-gray-600">{{ gapNotes.join(' ') }}</p>
            </div>

            <div class="grid gap-5 lg:grid-cols-3">
              <section class="panel min-w-0 p-4 lg:col-span-2">
                <SiteMetricsAbsenceChart :trend="m.trend">
                  <template #help><SiteMetricsHelpButton topic="weeks" :metrics="m" /></template>
                </SiteMetricsAbsenceChart>
              </section>
              <section class="panel min-w-0 p-4">
                <h2 class="flex items-center gap-1 text-base font-semibold text-gray-900">
                  Unplanned absences by weekday<SiteMetricsHelpButton topic="weekdays" :metrics="m" />
                </h2>
                <p class="mt-1 text-sm text-gray-600">{{ m.total.unplannedCount ? `${fmtNum(m.total.unplannedCount)} in this period` : 'None in this period.' }}</p>
                <ul v-if="m.total.unplannedCount" class="mt-4 space-y-3">
                  <li v-for="d in weekdayBars" :key="d.day" class="flex items-center gap-2.5 text-sm">
                    <span class="w-9 text-gray-700">{{ d.label }}</span>
                    <span class="h-5 flex-1 rounded-r bg-gray-100" aria-hidden="true">
                      <span class="block h-5 rounded-r bg-[#eb6834]" :style="{ width: d.width }"></span>
                    </span>
                    <span class="w-10 text-right font-semibold tabular-nums text-gray-900">{{ d.pct }}</span>
                  </li>
                </ul>
              </section>
            </div>

            <!-- Team by team: only on the whole site, and only when there's more than one. -->
            <SiteMetricsTeamTable v-if="!m.team && m.siteTeams.length > 1" :teams="m.teams" :total="m.total" :settings="m.settings" @pick="pickTeam">
              <template #help><SiteMetricsHelpButton topic="teams" :metrics="m" /></template>
            </SiteMetricsTeamTable>
          </template>
        </div>
      </template>
    </div>

    <SiteMetricsSettingsModal v-if="showSettings && m" :metrics="m" @close="showSettings = false" @saved="onSettingsSaved" />
    <UiConfirmDialog v-if="loggingOut" title="Log out?" confirm-label="Log out" @confirm="logout()" @cancel="loggingOut = false" />
  </div>
</template>

<script setup lang="ts">
import type { SiteMetricsPage } from '~/utils/siteMetricsTypes'
import type { HelpTopic } from '~/utils/siteMetricsHelp'
import { canViewSiteMetrics, homePath } from '~/utils/roles'
import { getTZISODate } from '~/utils/localDate'
import { WEEKDAYS } from '~/utils/requestRuleSettings'
import { downloadCsv } from '~/utils/csv'
import {
  CSV_HEADER, attritionOverText, countOf, csvRow, fmtNum, fmtPct, monthName, pastAttrition, pastUnplanned, priorName, rangeText, targetText,
} from '~/utils/siteMetricsDisplay'

useHead({ title: 'Site Metrics' })

const { user, viewOnly, logout } = useAuth()
const livesHere = computed(() => homePath(user.value) === '/site-metrics')
const loggingOut = ref(false)
const allowed = computed(() => canViewSiteMetrics(user.value))
const picked = (e: Event) => (e.target as HTMLSelectElement).value

// ---- The period: a month, the year to date, or chosen dates --------------------------------
/** Today at the team's site: the periods end here. */
const today = computed(() => getTZISODate(user.value?.team_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone))
const MONTHS_LISTED = 12
const months = computed(() => {
  const [y, mo] = today.value.split('-').map(Number) as [number, number]
  return Array.from({ length: MONTHS_LISTED }, (_, i) => {
    const first = new Date(Date.UTC(y, mo - 1 - i, 1)).toISOString().slice(0, 10)
    return { key: `month:${first.slice(0, 7)}`, label: `${monthName(first)} ${first.slice(0, 4)}${i === 0 ? ' so far' : ''}` }
  })
})

// Opens on this month so far — the first of the month choices.
const periodKey = ref(months.value[0]!.key)
const customFrom = ref('')
const customTo = ref('')
const range = computed((): { from: string; to: string } => {
  const key = periodKey.value
  if (key.startsWith('month:')) {
    const [y, mo] = key.slice('month:'.length).split('-').map(Number) as [number, number]
    const last = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10)
    return { from: `${key.slice(6)}-01`, to: last }
  }
  if (key === 'ytd') return { from: `${today.value.slice(0, 4)}-01-01`, to: today.value }
  return { from: customFrom.value, to: customTo.value }
})
const pickPeriod = (key: string) => {
  if (key === 'custom') {
    customFrom.value ||= range.value.from
    customTo.value ||= range.value.to < today.value ? range.value.to : today.value
    periodKey.value = key
    return // the form's Show button loads it
  }
  periodKey.value = key
  load()
}

// ---- Which site, and the whole site or one team: kept in the address -----------------------
const route = useRoute()
const router = useRouter()
const queryId = (v: unknown) => (typeof v === 'string' ? v : '')
/** '' = the viewer's own site (the server's default). */
const siteId = ref(queryId(route.query.site))
/** '' = the whole site. */
const teamId = ref(queryId(route.query.team))
const show = (site: string, team: string): Promise<void> => {
  siteId.value = site
  teamId.value = team
  router.replace({ query: { ...route.query, site: site || undefined, team: team || undefined } })
  return load()
}
const pickSite = (id: string) => show(id, '') // a team belongs to one site
const pickTeam = (id: string) => {
  show(siteId.value, id)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

// ---- Loading ------------------------------------------------------------------------------
const m = ref<SiteMetricsPage | null>(null)
const loading = ref(false)
const loadError = ref('')
let seq = 0
const load = async (): Promise<void> => {
  if (!allowed.value) return
  const { from, to } = range.value
  if (!from || !to) return
  const mine = ++seq
  loading.value = true
  try {
    const params: Record<string, string> = { from, to }
    if (siteId.value) params.site = siteId.value
    if (teamId.value) params.team = teamId.value
    const data = await $fetch<SiteMetricsPage>('/api/site-metrics', { params })
    if (mine !== seq) return
    m.value = data
    loadError.value = ''
  } catch (e: any) {
    if (mine !== seq) return
    // An old link to a site or team that's gone, or that a View only account wasn't given:
    // show the viewer's own site instead.
    if ([403, 404].includes(e?.statusCode) && (siteId.value || teamId.value)) return show('', '')
    // No site yet (getSiteFilter's 403 says what to do), a bad period, or anything else.
    loadError.value = e?.data?.message || e?.message || "Couldn't load Site Metrics"
  } finally {
    if (mine === seq) loading.value = false
  }
}
onMounted(load)

const showSettings = ref(false)
const onSettingsSaved = () => {
  showSettings.value = false
  load()
}
const actions = computed(() => [
  ...(m.value && !loadError.value ? [{ label: 'Download CSV', run: downloadReport }] : []),
  ...(m.value?.canEditSettings ? [{ label: 'Settings', run: () => { showSettings.value = true } }] : []),
  ...(livesHere.value ? [{ label: 'My account', to: '/settings' }, { label: 'Log out', run: () => { loggingOut.value = true } }] : []),
])

// ---- What's shown ---------------------------------------------------------------------------
/** "Lakeside DC: all 5 teams", "Main DC: Default Team" (its only one), "Returns, at Lakeside DC". */
const scopeTitle = computed(() => {
  const x = m.value!
  if (x.team) return `${x.team.name}, at ${x.site.name}`
  if (x.siteTeams.length === 1) return `${x.site.name}: ${x.siteTeams[0]!.name}`
  return x.siteTeams.length ? `${x.site.name}: all ${x.siteTeams.length} teams` : x.site.name
})

const kpis = computed(() => {
  const x = m.value!
  const t = x.total
  const { goalUnplannedPct: goalU, goalAttritionPct: goalA, attritionCounts } = x.settings
  const pastU = pastUnplanned(t, x.settings)
  const pastA = pastAttrition(t, x.settings)
  /** "November: 3.4%", or nothing when nothing was recorded then. */
  const before = (rate: number | null, digits = 1) => (rate === null ? '' : `${priorName(x)}: ${fmtPct(rate, digits)}`)
  const sick = (rate: number | null) => (rate ? `Includes ${fmtPct(rate)} protected sick time` : '')
  const goal = (pct: number, past: boolean) => (past ? `Past the goal of ${pct}%` : `Goal: under ${pct}%`)
  const [one, many] = { employees: ['employee', 'employees'], contractors: ['contractor', 'contractors'], both: ['person', 'people'] }[attritionCounts] as [string, string]
  const tiles: { label: string; topic: HelpTopic; value: string; sub: string; past?: boolean; lines: string[] }[] = [
    {
      label: 'People', topic: 'people', value: fmtNum(t.people), sub: t.target === null ? '' : targetText(x),
      lines: [`${countOf(t.employees, 'employee')}, ${countOf(t.contractors, 'contractor')}`, t.target === null ? targetText(x) : ''],
    },
    {
      label: 'Contractors', topic: 'contractors', value: fmtPct(t.contractorPct, 0), sub: 'of people',
      lines: [before(x.prior.contractorPct, 0)],
    },
    {
      label: 'Planned absence', topic: 'planned', value: fmtPct(t.plannedPct), sub: 'of scheduled hours',
      lines: [before(x.prior.plannedPct), sick(x.planned.sickPct)],
    },
    {
      label: 'Unplanned absence', topic: 'unplanned', value: fmtPct(t.unplannedPct), sub: goalU === null ? 'of scheduled hours' : goal(goalU, pastU), past: pastU,
      lines: [before(x.prior.unplannedPct), sick(x.unplanned.sickPct)],
    },
    {
      label: 'Attrition', topic: 'attrition', value: fmtPct(t.attritionPct), past: pastA,
      sub: goalA === null ? '' : goal(goalA, pastA),
      lines: [attritionOverText(x), `${t.leftCounted ? countOf(t.leftCounted, one, many) : 'Nobody'} left in this period`],
    },
    {
      label: 'On leave', topic: 'onLeave', value: fmtNum(t.onLeave), sub: t.onLeave ? `${fmtPct(t.onLeavePct)} of people` : '',
      lines: [t.backSoon ? `${t.backSoon} back within 14 days` : '', t.noReturnDate ? `${t.noReturnDate} with no return date` : ''],
    },
  ]
  return tiles.map((k) => ({ ...k, lines: k.lines.filter(Boolean) }))
})

const gapNotes = computed(() => {
  const { withoutStartDate, untracked, noHolidays } = m.value!.gaps
  return [
    withoutStartDate ? `${countOf(withoutStartDate, 'person has', 'people have')} no start date (Team Setup), so they count from the day they were added.` : '',
    untracked ? `${countOf(untracked, 'person', 'people')} deactivated without a last day ${untracked === 1 ? "isn't" : "aren't"} counted.` : '',
    noHolidays ? `No holidays are entered for ${m.value!.period.through.slice(0, 4)}, so they count as working days. The supplies coordinator adds them in Supplies → Settings → Closed days.` : '',
  ].filter(Boolean)
})

const weekdayBars = computed(() => {
  const { weekdays, total } = m.value!
  const top = Math.max(1, ...weekdays.map((d) => d.count))
  return weekdays.map((d) => ({
    day: d.day,
    label: WEEKDAYS.find((w) => w.key === d.day)?.label ?? d.day,
    pct: fmtPct((d.count / total.unplannedCount) * 100, 0),
    width: `${(d.count / top) * 100}%`,
  }))
})

// The CSV is what's on screen: every team and the site's total, or the one team.
function downloadReport() {
  const x = m.value
  if (!x) return
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const what = x.team ? `${slug(x.site.name)}-${slug(x.team.name)}` : slug(x.site.name)
  downloadCsv(
    `site-metrics-${what}-${x.period.from}-to-${x.period.through}.csv`,
    CSV_HEADER,
    x.team ? [csvRow(x, x.team.name, x.total)] : [...x.teams.map((t) => csvRow(x, t.name, t)), csvRow(x, 'Site total', x.total)]
  )
}
</script>
