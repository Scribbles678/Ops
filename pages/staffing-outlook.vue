<!--
  Staffing Outlook (docs/STAFFING-OUTLOOK.md): how well staffed each upcoming working day
  looks, and where training is thin — the team lead's ask, Oct 2026. Team Leads and above,
  for the team they're working in. Every number comes from GET /api/staffing-outlook
  (server/utils/staffingOutlook.ts, the builder's own engine run per day); this page only
  lays them out. ?period=, ?tab= and ?day= keep the view in the address.
-->
<template>
  <div class="min-h-screen bg-gray-50 py-8">
    <div class="mx-auto max-w-7xl space-y-5 px-4 sm:px-6 lg:px-8">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div class="min-w-0">
          <ViewOnlyNav path="/staffing-outlook" class="mb-3" />
          <h1 class="text-2xl font-bold text-gray-900">Staffing Outlook <UiBadge v-if="viewOnly" class="align-middle">View only</UiBadge></h1>
          <p class="mt-1 max-w-3xl text-sm text-gray-600">
            <template v-if="o">{{ o.team.name }} · each</template><template v-else>Each</template> upcoming working day as if its
            schedule were built today, from approved time off, leaves of absence, shift swaps and {{ viewOnly ? 'the' : 'your' }} Staffing Targets.
          </p>
        </div>
        <div v-if="allowed" class="flex flex-wrap items-center gap-2">
          <label class="flex items-center gap-2 text-sm font-semibold text-gray-700">
            Showing
            <select
              aria-label="Showing"
              class="h-10 rounded-lg border border-gray-400 bg-white px-2 text-sm font-semibold text-gray-900 disabled:opacity-60"
              :value="period"
              :disabled="loading"
              @change="pickPeriod(($event.target as HTMLSelectElement).value as OutlookPeriodKey)"
            >
              <option v-for="p in PERIOD_CHOICES" :key="p.key" :value="p.key">{{ p.label }}</option>
            </select>
          </label>
          <button
            type="button"
            class="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            :disabled="!o || loading"
            @click="downloadReport"
          >Download CSV</button>
        </div>
      </div>

      <div v-if="!allowed" class="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        The Staffing Outlook is for Team Leads, Supervisors, Site Managers and Super Admins.
      </div>

      <!-- Working it out: one builder run per working day, so a quarter takes a few seconds. -->
      <div
        v-else-if="loading"
        role="status"
        aria-live="polite"
        class="flex flex-col items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-16 text-center shadow-sm"
      >
        <svg class="h-10 w-10 animate-spin text-blue-600" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3" class="opacity-20" />
          <path d="M22 12a10 10 0 00-10-10" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
        </svg>
        <p class="text-base font-semibold text-gray-900">Working out {{ choiceLabel.toLowerCase() }}…</p>
        <p class="max-w-md text-sm text-gray-600">
          Running the schedule builder for each working day. This takes a few seconds{{ period === 'this-quarter' ? ' — a quarter is the longest' : '' }}.
        </p>
      </div>

      <div v-else-if="loadError" role="alert" class="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        {{ loadError }}
        <button type="button" class="ml-2 font-medium underline" @click="load">Retry</button>
      </div>

      <div v-else-if="o && o.problems.length" class="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        <p v-for="p in o.problems" :key="p">{{ p }}</p>
      </div>

      <template v-else-if="o">
        <StaffingOutlookDayView
          v-if="openDay"
          :day="openDay"
          :back-label="tab === 'training' ? 'the training gaps' : 'the calendar'"
          @back="pickDay('')"
        />
        <template v-else>
          <p class="text-sm text-gray-700"><strong class="text-gray-900">{{ o.period.label }}</strong> · {{ countOf(o.summary.workingDays, 'working day') }}</p>

          <p v-if="!o.days.length" class="rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
            No working days in this period.
          </p>
          <template v-else>
            <!-- The gap a normal day leaves even with everyone in: said once, not on every day. -->
            <section v-if="o.usualGap" class="rounded-lg border border-gray-300 bg-white px-4 py-3 shadow-sm" aria-label="A normal day">
              <p class="text-xs font-bold uppercase tracking-wide text-gray-600">A normal day, with everyone in</p>
              <p class="mt-1 text-sm text-gray-800">
                The builder still leaves <strong>{{ o.usualGap.worstShort }} {{ o.usualGap.worstShort === 1 ? 'person' : 'people' }} short around {{ o.usualGap.worstAt }}</strong>:
                {{ o.usualGap.jobs.slice(0, 4).map((j) => `${j.name} −${j.short}`).join(', ') }}{{ o.usualGap.jobs.length > 4 ? ' and more' : '' }}.
                <template v-if="viewOnly">The Staffing Targets</template><template v-else>Your <NuxtLink to="/admin/business-rules" class="font-semibold text-blue-700 underline">Staffing Targets</NuxtLink></template> ask for more
                people than {{ viewOnly ? 'the' : 'your' }} shifts have then. That gap is there every day, so the colours below show only what time off and leaves add to it.
              </p>
            </section>

            <div class="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
              <div v-for="t in tiles" :key="t.key" class="flex flex-col gap-1 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm">
                <div class="flex items-center justify-between gap-1">
                  <span class="text-xs font-semibold uppercase tracking-wide text-gray-600">{{ t.label }}</span>
                  <UiHelpButton :title="OUTLOOK_HELP[t.key].title" :how="OUTLOOK_HELP[t.key].how" />
                </div>
                <div class="text-3xl font-bold tabular-nums" :class="t.ink">{{ t.value }}<span class="text-base font-semibold text-gray-600">{{ t.unit }}</span></div>
                <div class="text-sm text-gray-700">{{ t.sub }}</div>
              </div>
            </div>

            <div role="tablist" aria-label="View" class="flex gap-1 border-b border-gray-200">
              <button
                v-for="t in TABS"
                :key="t.key"
                type="button"
                role="tab"
                :aria-selected="tab === t.key"
                class="-mb-px border-b-2 px-3.5 py-2.5 text-sm font-semibold"
                :class="tab === t.key ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-600 hover:text-gray-900'"
                @click="pickTab(t.key)"
              >{{ t.label }}</button>
            </div>

            <template v-if="tab === 'calendar'">
              <StaffingOutlookCalendar :days="o.days" @pick="pickDay" />

              <section class="rounded-lg border border-gray-200 bg-white shadow-sm">
                <div class="px-4 pt-4">
                  <h2 class="text-base font-bold text-gray-900">Days that need a look</h2>
                  <p class="mt-1 text-sm text-gray-600">Worst first: the days time off and leaves leave more people short than a normal day. In people, at the worst 15 minutes — breaks and lunch don't count.</p>
                </div>
                <p v-if="!needLook.length" class="px-4 py-4 text-sm text-gray-700">Time off doesn't leave any day more short than a normal day.</p>
                <ul class="mt-2">
                  <li v-for="d in needLookShown" :key="d.date" class="border-t border-gray-100">
                    <button type="button" class="flex w-full flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-gray-50" @click="pickDay(d.date)">
                      <span class="w-28 font-bold text-blue-700 underline">{{ dayShort(d.date) }}</span>
                      <span class="w-40 font-bold" :class="STATUS_STYLE[d.status].ink">{{ statusText(d) }}</span>
                      <span class="min-w-0 flex-[1_1_360px] text-sm text-gray-700">{{ d.summary }}</span>
                      <span v-if="d.trainingGaps.length" class="rounded border px-1.5 text-xs font-bold" :class="CAUSE_STYLE.training.chip">Training gap</span>
                    </button>
                  </li>
                </ul>
                <div v-if="needLook.length > NEED_LOOK_SHOWN" class="border-t border-gray-100 px-4 py-3">
                  <button type="button" class="text-sm font-semibold text-blue-700 underline" @click="showAllNeedLook = !showAllNeedLook">
                    {{ showAllNeedLook ? 'Show fewer' : `Show all ${needLook.length}` }}
                  </button>
                </div>
              </section>
            </template>
            <StaffingOutlookTrainingGaps v-else :outlook="o" @pick="pickDay" />
          </template>
        </template>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { canSeeOutlook } from '~/utils/roles'
import { downloadCsv } from '~/utils/csv'
import { countOf } from '~/utils/siteMetricsDisplay'
import type { OutlookPeriodKey, StaffingOutlook } from '~/utils/staffingOutlookTypes'
import {
  CAUSE_STYLE, CSV_HEADER, OUTLOOK_HELP, PERIOD_CHOICES, STATUS_STYLE, csvRows, dayShort, statusText,
} from '~/utils/staffingOutlookDisplay'

useHead({ title: 'Staffing Outlook' })

const { user, viewOnly } = useAuth()
const allowed = computed(() => canSeeOutlook(user.value))

// ---- The view, kept in the address so Back and Forward work -------------------------------
const route = useRoute()
const router = useRouter()
const TABS = [
  { key: 'calendar', label: 'Calendar' },
  { key: 'training', label: 'Training gaps' },
] as const
const period = computed<OutlookPeriodKey>(() =>
  PERIOD_CHOICES.some((p) => p.key === route.query.period) ? (route.query.period as OutlookPeriodKey) : 'next-month'
)
const choiceLabel = computed(() => PERIOD_CHOICES.find((p) => p.key === period.value)!.label)
const tab = computed(() => (route.query.tab === 'training' ? 'training' : 'calendar'))
const dayKey = computed(() => (typeof route.query.day === 'string' ? route.query.day : ''))
const setQuery = (patch: Record<string, string | undefined>, push = false) => {
  const to = { query: { ...route.query, ...patch } }
  return push ? router.push(to) : router.replace(to)
}
const pickPeriod = (key: OutlookPeriodKey) => setQuery({ period: key === 'next-month' ? undefined : key, day: undefined })
const pickTab = (key: 'calendar' | 'training') => setQuery({ tab: key === 'calendar' ? undefined : key })
// Opening a day is a step of its own (Back returns to the calendar); closing one isn't.
const pickDay = (date: string) => {
  setQuery({ day: date || undefined }, !!date)
  if (import.meta.client) window.scrollTo({ top: 0 })
}

// ---- Loading ------------------------------------------------------------------------------
const o = ref<StaffingOutlook | null>(null)
const loading = ref(false)
const loadError = ref('')
let seq = 0
const load = async () => {
  if (!allowed.value) return
  const mine = ++seq
  loading.value = true
  loadError.value = ''
  try {
    const data = await $fetch<StaffingOutlook>('/api/staffing-outlook', { params: { period: period.value } })
    if (mine === seq) o.value = data
  } catch (e: any) {
    if (mine === seq) loadError.value = e?.data?.message || e?.message || "Couldn't work out the outlook"
  } finally {
    if (mine === seq) loading.value = false
  }
}
onMounted(load)
watch(period, load)

// ---- What's shown ---------------------------------------------------------------------------
const openDay = computed(() => (dayKey.value ? o.value?.days.find((d) => d.date === dayKey.value) ?? null : null))

const tiles = computed(() => {
  const x = o.value
  if (!x) return []
  const s = x.summary
  return [
    { key: 'usual' as const, label: 'Days as usual', value: s.usual, unit: ` of ${s.workingDays}`, sub: 'time off leaves no one more short than a normal day', ink: 'text-emerald-800' },
    { key: 'tight' as const, label: 'Tight days', value: s.tight, unit: '', sub: 'time off leaves 1–2 more people short', ink: 'text-amber-800' },
    {
      key: 'short' as const,
      label: 'Short days',
      value: s.short,
      unit: '',
      sub: s.shortDates.length
        ? `3 or more extra short · ${s.shortDates.slice(0, 3).map(dayShort).join(', ')}${s.shortDates.length > 3 ? ', …' : ''}`
        : 'time off leaves 3 or more extra people short',
      ink: 'text-red-800',
    },
    {
      key: 'training' as const,
      label: 'Training gaps',
      value: trainingJobs.value.all,
      unit: trainingJobs.value.all === 1 ? ' job' : ' jobs',
      sub: trainingJobs.value.text,
      ink: 'text-violet-800',
    },
    {
      key: 'off' as const,
      label: 'People off',
      value: s.offPerDay,
      unit: ' a day',
      // View only accounts aren't told who is on leave, or that anyone is.
      sub: `${countOf(s.offPersonDays, 'person-day')}${viewOnly.value ? '' : ` · ${countOf(s.peopleOnLeave, 'person', 'people')} on leave`}`,
      ink: 'text-gray-900',
    },
  ]
})

/** "Help desk, Runner every day · 3 more with time off" — each job named once. */
const trainingJobs = computed(() => {
  const needs = o.value?.trainingNeeds ?? []
  const everyDay = needs.filter((n) => n.kind === 'every-day').map((n) => n.name)
  const timeOff = [...new Set(needs.filter((n) => n.kind === 'time-off' && !everyDay.includes(n.name)).map((n) => n.name))]
  const parts = [
    everyDay.length ? `${everyDay.join(', ')} every day` : '',
    timeOff.length ? (everyDay.length ? `${timeOff.length} more with time off` : `${timeOff.join(', ')} with time off`) : '',
  ].filter(Boolean)
  return { all: everyDay.length + timeOff.length, text: parts.join(' · ') || 'none in this period' }
})

/** Every day time off makes worse than a normal day, worst first. */
const NEED_LOOK_SHOWN = 8
const showAllNeedLook = ref(false)
const needLook = computed(() =>
  (o.value?.days ?? []).filter((d) => d.status !== 'usual').sort((a, b) => b.extraShort - a.extraShort || a.date.localeCompare(b.date))
)
const needLookShown = computed(() => (showAllNeedLook.value ? needLook.value : needLook.value.slice(0, NEED_LOOK_SHOWN)))

const downloadReport = () => {
  const x = o.value
  if (!x) return
  const slug = x.team.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  downloadCsv(`staffing-outlook-${slug}-${x.period.from}-to-${x.period.to}.csv`, CSV_HEADER, csvRows(x))
}
</script>
