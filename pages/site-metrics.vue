<!--
  Site Metrics (docs/SITE-METRICS.md): staffing, absence, attrition and leave for a whole
  site, or one team at it. Supervisors, Site Managers and Super Admins, for any site (the
  Site menu; it opens on their own). Every number comes from GET /api/site-metrics
  (server/utils/siteMetrics.ts); this page only lays them out, and the CSV is the same
  numbers. ?site= and ?team= keep the choice in the address.
-->
<template>
  <div class="min-h-screen bg-gray-50 py-8">
    <div class="mx-auto max-w-7xl space-y-5 px-4 sm:px-6 lg:px-8">
      <!-- Header and period -->
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <ViewOnlyNav path="/site-metrics" class="mb-3" />
          <h1 class="text-2xl font-bold text-gray-900">Site Metrics <UiBadge v-if="viewOnly" class="align-middle">View only</UiBadge></h1>
        </div>
        <div v-if="allowed" class="flex flex-wrap items-center gap-2">
          <!-- Sites only (not the teams you work in): any site can be viewed. -->
          <label v-if="m && m.sites.length > 1" class="flex items-center gap-2 text-sm font-semibold text-gray-700">
            Site
            <select
              aria-label="Site"
              class="h-10 rounded-lg border border-gray-400 bg-white px-2 text-sm font-semibold text-gray-900"
              :value="m.site.id"
              @change="pickSite(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="s in m.sites" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </label>
          <!-- Wraps onto a second line on a phone rather than pushing the page sideways. -->
          <div role="group" aria-label="Period" class="flex flex-wrap overflow-hidden rounded-lg border border-gray-300 bg-white text-sm">
            <label class="sr-only" for="sm-month">Month</label>
            <select
              id="sm-month"
              class="h-10 border-0 bg-white px-2 text-sm text-gray-700"
              :class="periodKey.startsWith('month:') ? 'font-semibold text-blue-700' : ''"
              :value="periodKey.startsWith('month:') ? periodKey : ''"
              @change="pickPeriod(($event.target as HTMLSelectElement).value)"
            >
              <option value="" disabled>Month…</option>
              <option v-for="mo in months" :key="mo.key" :value="mo.key">{{ mo.label }}</option>
            </select>
            <button
              v-for="p in PRESETS"
              :key="p.key"
              type="button"
              :aria-pressed="periodKey === p.key"
              class="h-10 whitespace-nowrap border-l border-gray-300 px-3"
              :class="periodKey === p.key ? 'bg-blue-600 font-semibold text-white' : 'text-gray-700 hover:bg-gray-50'"
              @click="pickPeriod(p.key)"
            >{{ p.label }}</button>
          </div>
          <button
            type="button"
            class="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            :disabled="!m"
            @click="downloadReport"
          >Download CSV</button>
          <button
            v-if="m?.canEditSettings"
            type="button"
            class="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-700 hover:bg-gray-50"
            @click="showSettings = true"
          >Settings</button>
        </div>
      </div>

      <!-- Custom period -->
      <form v-if="allowed && periodKey === 'custom'" class="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-white p-3" @submit.prevent="load">
        <label class="text-sm text-gray-700">From
          <input v-model="customFrom" type="date" class="mt-1 block rounded-md border border-gray-300 px-2 py-1.5" />
        </label>
        <label class="text-sm text-gray-700">To
          <input v-model="customTo" type="date" class="mt-1 block rounded-md border border-gray-300 px-2 py-1.5" />
        </label>
        <button type="submit" class="h-10 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700">Show</button>
      </form>

      <div v-if="!allowed" class="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Site Metrics is for Supervisors, Site Managers and Super Admins.
      </div>
      <div v-else-if="loading && !m" class="py-12 text-center text-gray-500">Loading…</div>
      <div v-else-if="loadError" role="alert" class="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        {{ loadError }}
        <button type="button" class="ml-2 font-medium underline" @click="load">Retry</button>
      </div>

      <template v-if="allowed && m">
        <!-- What every number below is for: the whole site, or one team at it. -->
        <section
          class="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3"
          :class="m.team ? 'border-blue-200 bg-blue-50' : 'border-gray-200 bg-white'"
          aria-label="What's shown"
        >
          <div class="min-w-0">
            <p class="text-xs font-bold uppercase tracking-wide text-blue-700">{{ m.team ? 'One team' : 'Whole site' }}</p>
            <h2 class="text-lg font-bold text-gray-900">{{ scopeTitle }}</h2>
            <p class="text-sm text-gray-700">
              {{ countOf(m.total.people, 'person', 'people') }} · {{ longDay(m.period.from) }} – {{ longDay(m.period.through) }}<span v-if="m.period.through < m.period.to"> (so far)</span>
              <template v-if="m.team"> · <button type="button" class="font-semibold text-blue-700 underline hover:text-blue-900" @click="pickTeam('')">← Back to the whole site</button></template>
            </p>
          </div>
          <label v-if="m.siteTeams.length > 1" class="flex items-center gap-2 text-sm font-semibold text-gray-700">
            Showing
            <select
              aria-label="Showing"
              class="h-10 rounded-lg border border-gray-400 bg-white px-2 text-sm font-semibold text-gray-900"
              :value="m.team?.id ?? ''"
              @change="pickTeam(($event.target as HTMLSelectElement).value)"
            >
              <option value="">Whole site (all teams)</option>
              <option v-for="t in m.siteTeams" :key="t.id" :value="t.id">{{ t.name }}</option>
            </select>
          </label>
        </section>

        <!-- The six numbers -->
        <div class="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3" :class="loading ? 'opacity-60' : ''">
          <div
            v-for="k in kpis"
            :key="k.label"
            class="flex flex-col gap-1 rounded-lg border bg-white px-4 py-3 shadow-sm"
            :class="k.amber ? 'border-amber-300' : 'border-gray-200'"
          >
            <div class="flex items-center justify-between gap-1">
              <span class="text-xs font-semibold uppercase tracking-wide text-gray-600">{{ k.label }}</span>
              <SiteMetricsHelpButton :topic="k.topic" :metrics="m" />
            </div>
            <div class="flex items-center gap-1.5 text-3xl font-bold tabular-nums text-gray-900">
              <svg v-if="k.amber" class="h-5 w-5 text-amber-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /></svg>
              {{ k.value }}<span v-if="k.amber" class="sr-only"> (past the goal)</span>
            </div>
            <div class="text-sm text-gray-700">{{ k.sub }}</div>
            <div class="text-xs text-gray-500">{{ k.foot }}</div>
          </div>
        </div>

        <p v-if="gapNotes.length" class="text-xs text-gray-600">{{ gapNotes.join(' ') }}</p>

        <!-- Absence by week, and unplanned by weekday -->
        <div class="flex flex-wrap gap-4">
          <section class="min-w-0 flex-[2_1_560px] rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <SiteMetricsWeekBars :weeks="m.weeks" title="Absence rate by week">
              <template #help><SiteMetricsHelpButton topic="weeks" :metrics="m" /></template>
            </SiteMetricsWeekBars>
            <p class="mt-3 text-xs text-gray-500">
              Hours absent ÷ hours scheduled, priced the same way the PTO limits are. Leave of absence is counted under On leave, not here.
            </p>
          </section>
          <section class="min-w-0 flex-[1_1_300px] rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
            <h2 class="flex items-center gap-1 text-base font-bold text-gray-900">
              Unplanned absences by weekday<SiteMetricsHelpButton topic="weekdays" :metrics="m" />
            </h2>
            <p class="mt-1 text-sm text-gray-600">Share of the period's {{ fmtNum(m.total.unplannedCount) }} unplanned absences</p>
            <ul class="mt-4 space-y-3">
              <li v-for="d in weekdayBars" :key="d.day" :title="d.tip" class="flex items-center gap-2.5">
                <span class="w-9 text-sm text-gray-700">{{ d.label }}</span>
                <span class="h-5 flex-1 rounded-r bg-gray-100" aria-hidden="true">
                  <span class="block h-5 rounded-r bg-[#eb6834]" :style="{ width: d.width }"></span>
                </span>
                <span class="w-12 text-right text-sm font-semibold tabular-nums">{{ d.pct }}</span>
              </li>
            </ul>
          </section>
        </div>

        <!-- Team by team: only on the whole site, and only when there's more than one. -->
        <SiteMetricsTeamTable
          v-if="!m.team && m.siteTeams.length > 1"
          :site-name="m.site.name"
          :teams="m.teams"
          :total="m.total"
          :goal-unplanned-pct="m.settings.goalUnplannedPct"
          :goal-attrition-pct="m.settings.goalAttritionPct"
          @pick="pickTeam"
        >
          <template #help><SiteMetricsHelpButton topic="teams" :metrics="m" /></template>
        </SiteMetricsTeamTable>
        <p v-else-if="!m.team && m.siteTeams.length === 1" class="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          <strong class="text-gray-900">{{ m.site.name }} has one team, {{ m.siteTeams[0]!.name }}</strong>, so the numbers above are that team's.
          A Teams table shows up once a site has two or more teams.
        </p>
        <p v-else-if="!m.team && !m.siteTeams.length" class="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
          {{ m.site.name }} has no teams yet. A Super Admin adds a team to a site in Settings → Teams.
        </p>
      </template>
    </div>

    <SiteMetricsSettingsModal v-if="showSettings && m" :metrics="m" @close="showSettings = false" @saved="onSettingsSaved" />
  </div>
</template>

<script setup lang="ts">
import type { SiteMetricsPage } from '~/utils/siteMetricsTypes'
import { canViewSiteMetrics } from '~/utils/roles'
import { getTZISODate } from '~/utils/localDate'
import { WEEKDAYS } from '~/utils/requestRuleSettings'
import { downloadCsv } from '~/utils/csv'
import {
  ATTRITION_COUNTS_LABEL, CSV_HEADER, changeText, countOf, csvRow, fmtNum, fmtPct,
} from '~/utils/siteMetricsDisplay'
import type { HelpTopic } from '~/utils/siteMetricsHelp'

useHead({ title: 'Site Metrics' })

const { user, viewOnly } = useAuth()
const allowed = computed(() => canViewSiteMetrics(user.value))

// ---- The period: a month, year to date, or custom ------------------------------------------
/** Today at the team's site: the periods end here. */
const today = computed(() => getTZISODate(user.value?.team_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone))
const PRESETS = [
  { key: 'ytd', label: 'Year to date' },
  { key: 'custom', label: 'Custom…' },
] as const
const MONTHS_LISTED = 12
const months = computed(() => {
  const [y, mo] = today.value.split('-').map(Number) as [number, number]
  return Array.from({ length: MONTHS_LISTED }, (_, i) => {
    const d = new Date(Date.UTC(y, mo - 1 - i, 1))
    const key = `month:${d.toISOString().slice(0, 7)}`
    const label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) + (i === 0 ? ' (so far)' : '')
    return { key, label }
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
    customTo.value ||= range.value.to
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
const keepInAddress = () => {
  router.replace({ query: { ...route.query, site: siteId.value || undefined, team: teamId.value || undefined } })
}
const pickSite = (id: string) => {
  siteId.value = id
  teamId.value = '' // a team belongs to one site
  keepInAddress()
  load()
}
const pickTeam = (id: string) => {
  teamId.value = id
  keepInAddress()
  load()
  if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
}

// ---- Loading ------------------------------------------------------------------------------
const m = ref<SiteMetricsPage | null>(null)
const loading = ref(false)
const loadError = ref('')
let seq = 0
const load = async () => {
  if (!allowed.value) return
  const { from, to } = range.value
  if (!from || !to) return
  const mine = ++seq
  loading.value = true
  loadError.value = ''
  try {
    const params: Record<string, string> = { from, to }
    if (siteId.value) params.site = siteId.value
    if (teamId.value) params.team = teamId.value
    const data = await $fetch<SiteMetricsPage>('/api/site-metrics', { params })
    if (mine === seq) m.value = data
  } catch (e: any) {
    // No site yet (getSiteFilter's 403 says what to do), a bad period, or anything else.
    if (mine === seq) loadError.value = e?.data?.message || e?.message || "Couldn't load Site Metrics"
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

// ---- What's shown ---------------------------------------------------------------------------
const longDay = (ymd: string) => {
  const [y, mo, d] = ymd.split('-').map(Number)
  return new Date(y!, mo! - 1, d!).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

/** "Main DC — all 4 teams together", "Site B DC — 1 team", "Returns — at Main DC". */
const scopeTitle = computed(() => {
  const x = m.value
  if (!x) return ''
  if (x.team) return `${x.team.name} — at ${x.site.name}`
  const n = x.siteTeams.length
  return n > 1 ? `${x.site.name} — all ${n} teams together` : `${x.site.name} — ${countOf(n, 'team')}`
})

const kpis = computed(() => {
  const x = m.value
  if (!x) return []
  const t = x.total
  const goalU = x.settings.goalUnplannedPct
  const goalA = x.settings.goalAttritionPct
  const pastU = goalU !== null && t.unplannedPct !== null && t.unplannedPct > goalU
  const pastA = goalA !== null && t.attritionYearlyPct !== null && t.attritionYearlyPct > goalA
  return [
    {
      label: 'People',
      topic: 'people' as HelpTopic,
      value: fmtNum(t.people),
      sub: t.target !== null ? `${fmtPct(t.targetPct, 0)} of target (${fmtNum(t.target)})` : 'No target headcount set',
      foot: `${countOf(t.employees, 'employee')} · ${countOf(t.contractors, 'contractor')}`,
      amber: false,
    },
    {
      label: 'Contractors',
      topic: 'contractors' as HelpTopic,
      value: fmtPct(t.contractorPct, 0),
      sub: changeText(t.contractorPct, x.prior.contractorPct),
      foot: `${countOf(x.leavers.becameEmployees, 'contractor')} hired on as ${x.leavers.becameEmployees === 1 ? 'an employee' : 'employees'}`,
      amber: false,
    },
    {
      label: 'Planned absence',
      topic: 'planned' as HelpTopic,
      value: fmtPct(t.plannedPct),
      sub: 'of scheduled hours',
      foot: `Protected sick time ${fmtPct(x.planned.sickPct)}`,
      amber: false,
    },
    {
      label: 'Unplanned absence',
      topic: 'unplanned' as HelpTopic,
      value: fmtPct(t.unplannedPct),
      sub: goalU !== null ? `Goal: under ${goalU}%` : changeText(t.unplannedPct, x.prior.unplannedPct),
      foot: `${countOf(t.unplannedCount, 'absence')} · ${countOf(t.callIns, 'call-in')}`,
      amber: pastU,
    },
    {
      label: 'Attrition',
      topic: 'attrition' as HelpTopic,
      value: fmtPct(t.attritionPct),
      sub: `${ATTRITION_COUNTS_LABEL[x.settings.attritionCounts]} · ${
        t.attritionYearlyPct === null ? 'yearly rate from 3 weeks on' : `${fmtPct(t.attritionYearlyPct, 0)} yearly rate`
      }`,
      foot: `${goalA !== null ? `Goal: under ${goalA}% a year · ` : ''}${t.leftCounted} left`,
      amber: pastA,
    },
    {
      label: 'On leave',
      topic: 'onLeave' as HelpTopic,
      value: fmtNum(t.onLeave),
      sub: `${fmtPct(t.onLeavePct)} of people`,
      foot: `${t.backSoon} back within 14 days${t.noReturnDate ? ` · ${t.noReturnDate} with no return date` : ''}`,
      amber: false,
    },
  ]
})

const gapNotes = computed(() => {
  const g = m.value?.gaps
  if (!g) return []
  return [
    g.withoutStartDate
      ? `${g.withoutStartDate} ${g.withoutStartDate === 1 ? 'person has' : 'people have'} no start date, so they're counted from the day they were added (Team Setup → Edit).`
      : '',
    g.untracked
      ? `${g.untracked} ${g.untracked === 1 ? 'person was' : 'people were'} deactivated before Site Metrics with no last day on record, so they aren't counted.`
      : '',
  ].filter(Boolean)
})

const weekdayBars = computed(() => {
  const days = m.value?.weekdays ?? []
  const total = days.reduce((n, d) => n + d.count, 0)
  const top = Math.max(1, ...days.map((d) => d.count))
  return days.map((d) => {
    const label = WEEKDAYS.find((w) => w.key === d.day)?.label ?? d.day
    const share = total ? (d.count / total) * 100 : null
    return { day: d.day, label, pct: fmtPct(share, 0), width: `${(d.count / top) * 100}%`, tip: `${label}: ${d.count} unplanned absences (${fmtPct(share, 0)})` }
  })
})

// The CSV is what's on screen: every team and the site's total, or the one team.
const downloadReport = () => {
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
