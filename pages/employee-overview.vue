<!--
  Employee Overview: one person's attendance, work and notes, for Team Leads and up. Four
  numbers, then four tabs (components/employee/). Everything comes from one read,
  GET /api/employees/[id]/overview. Who, which period and which tab live in the address
  (?employee=&period=&tab=), so a view can be linked to. docs/PTO-AND-REQUESTS.md
-->
<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <UiPageHeader title="Employee Overview" :back="homeLink(user)" :actions="actions" />

      <section class="panel mb-4 space-y-3 p-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <EmployeeOverviewHeader v-if="data" :employee="data.employee" :leaves="data.leaves" :today="data.today" />
          <p v-else class="text-sm text-gray-600">{{ employeeId ? '' : 'Pick a person to see their overview.' }}</p>
          <EmployeePicker v-model="employeeId" class="w-full sm:w-auto" :people="employees" />
        </div>
        <UiSegments v-model="period" :options="[...OVERVIEW_PERIODS]" label="Period" />
      </section>

      <UiLoadState v-if="employeeId && !data" :state="failed ? 'error' : 'loading'" :message="failed" @retry="load" />

      <!-- Dimmed, not emptied, while the next person or period loads. -->
      <div v-if="data" :class="loading ? 'opacity-60 transition-opacity' : ''" :aria-busy="loading">
        <!-- On a phone the numbers are on the first tab only, so the others start near the top. -->
        <div class="mb-4 grid-cols-2 gap-3 lg:grid-cols-4" :class="tab === 'summary' ? 'grid' : 'hidden sm:grid'">
          <UiStatTile v-for="t in tiles" :key="t.label" :label="t.label" :value="t.value" :sub="t.sub" :tone="t.tone">
            <template v-if="t.help" #help><UiHelpButton v-bind="t.help" /></template>
          </UiStatTile>
        </div>

        <UiTabs v-model="tab" :tabs="[...OVERVIEW_TABS]" label="Employee Overview sections" />
        <EmployeeSummaryTab v-if="tab === 'summary'" :data="data" @go="tab = $event" @write="writeNote" @requests="showRequests" @point="giving = $event" @call-in="callingIn = $event" />
        <EmployeeAttendanceTab v-else-if="tab === 'attendance'" v-model:requests="requestsOpen" :data="data" @point="giving = $event" @call-in="callingIn = $event" @remove="removing = $event" />
        <EmployeeWorkTab v-else-if="tab === 'work'" :data="data" @log="logging = true" @remove="removing = $event" />
        <EmployeeNotesTab v-else-if="draft" :data="data" :draft="draft" @write="writeNote" @saved="load" @remove="removing = $event" />

        <EmployeePointWindow v-if="giving" :person="data.employee" :about="giving" :today="data.today" @close="giving = null" @saved="saved" />
        <EmployeeCallInWindow v-if="callingIn" :person="data.employee" :date="callingIn" @close="callingIn = ''" @saved="saved" />
        <EmployeeErrorWindow v-if="logging" :person="data.employee" :today="data.today" :job-functions="jobFunctions" @close="logging = false" @saved="saved" />
        <AuditChangeLogModal
          v-if="logOpen" :title="`Change log: ${data.employee.name}`" :employee-id="data.employee.id"
          subtitle="Every manual change to this person's requests, time off, leaves of absence, attendance points, notes and errors."
          @close="logOpen = false"
        />
      </div>

      <!-- Names the exact record, so a slip can't quietly take something off someone's history. -->
      <UiConfirmDialog v-if="removing" :title="removing.title" :message="removing.message" confirm-label="Remove" busy-label="Removing…" danger :busy="deleting" :error="removeFailed" @confirm="remove" @cancel="removing = null">
        <div class="mt-3 rounded-md border border-gray-200 bg-gray-50 p-3">
          <p class="whitespace-pre-wrap break-words text-sm text-gray-900">{{ removing.detail }}</p>
          <p v-if="removing.sub" class="mt-1 break-words text-[13px] text-gray-600">{{ removing.sub }}</p>
        </div>
      </UiConfirmDialog>

      <EmployeeUploadErrors v-if="uploading" :team="teamName" :people="employees" :job-functions="jobFunctions" @changed="load" @close="uploading = false" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { downloadCsv } from '~/utils/csv'
import { absenceHelp, fmtPoints, ON_TIME_HELP, onTimePct, OVERVIEW_PERIODS, OVERVIEW_TABS, periodRange, type NoteDraft, type OverviewData, type OverviewPeriod, type OverviewTab, type PointFor, type Removal } from '~/utils/employeeOverview'
import { overviewRows } from '~/utils/employeeOverviewCsv'
import { MIN_HOURS } from '~/utils/errorRate'
import { canManageTeam, homeLink } from '~/utils/roles'
import { countOf, fmtPct } from '~/utils/siteMetricsDisplay'
import { dayLabel } from '~/utils/supplyMath'

useHead({ title: 'Employee Overview' })

const route = useRoute()
const router = useRouter()
const { user, myTeams } = useAuth()
const { employees, fetchEmployees } = useEmployees()
const { jobFunctions, fetchJobFunctions } = useJobFunctions()

// ---- who, when and which tab, in the address ---------------------------------------------
const fromAddress = <K extends string>(name: string, options: readonly { key: K }[], otherwise: K): K =>
  options.find((o) => o.key === route.query[name])?.key ?? otherwise
const employeeId = ref(String(route.query.employee ?? ''))
const period = ref<OverviewPeriod>(fromAddress('period', OVERVIEW_PERIODS, 'all'))
const tab = ref<OverviewTab>(fromAddress('tab', OVERVIEW_TABS, 'summary'))
watch([employeeId, period, tab], () => {
  const query = {
    ...(employeeId.value ? { employee: employeeId.value } : {}),
    ...(period.value !== 'all' ? { period: period.value } : {}),
    ...(tab.value !== 'summary' ? { tab: tab.value } : {}),
  }
  if ((['employee', 'period', 'tab'] as const).some((k) => (query as Record<string, string>)[k] !== route.query[k])) router.replace({ query })
})
watch(() => route.query, () => {
  employeeId.value = String(route.query.employee ?? '')
  period.value = fromAddress('period', OVERVIEW_PERIODS, 'all')
  tab.value = fromAddress('tab', OVERVIEW_TABS, 'summary')
})

// ---- the read --------------------------------------------------------------------------
const data = ref<OverviewData | null>(null)
const loading = ref(false)
const failed = ref('')
// Only the newest load may land: a slow one for the person before must not show under this name.
let newest = 0
const load = async () => {
  const mine = ++newest
  failed.value = ''
  if (!employeeId.value) { data.value = null; loading.value = false; return }
  loading.value = true
  try {
    const result = await $fetch<OverviewData>(`/api/employees/${employeeId.value}/overview`, { params: periodRange(period.value) })
    if (mine === newest) data.value = result
  } catch (e: any) {
    if (mine !== newest) return
    data.value = null
    failed.value = e.data?.message || e.message || "This didn't load."
  } finally {
    if (mine === newest) loading.value = false
  }
}
watch([employeeId, period], load)
onMounted(() => Promise.all([fetchEmployees(false), fetchJobFunctions(), load()]))

// ---- the four numbers --------------------------------------------------------------------
/** This far under the team's on-time share, in points of a percent, and the tile turns orange. */
const WELL_BELOW = 5
const ERROR_RATE_HELP = [
  'Errors on a job ÷ the hours they were scheduled on that job × 100. Scheduled hours, so a move the schedule never got counts for the wrong job.',
  'The team number is what the team’s own rates would give somebody with the same hours on the same jobs, so working a harder job doesn’t count against anyone.',
  `Under ${MIN_HOURS} hours on a job there is no rate: one error would say too much.`,
  'More or Fewer errors means at least one error, and a fifth, away from the team. Anything closer is About the same.',
  'Only days the uploaded error log covers are counted, hours and errors alike.',
]
interface Tile { label: string; value: string; sub: string; tone?: 'act'; help?: { title: string; how: readonly any[]; numbers?: string[] } | null }
const tiles = computed((): Tile[] => {
  const d = data.value!
  const r = d.rates
  const s = d.standUps
  const pct = s && onTimePct(s)
  const team = s && onTimePct(s.team)
  const planned: Tile = { label: 'Planned absence', value: fmtPct(r?.person.plannedPct), sub: `Team ${fmtPct(r?.team.plannedPct)}`, help: absenceHelp('planned', d) }
  const onTime: Tile = {
    label: 'On time at the start', help: { title: 'On time at the start', how: ON_TIME_HELP },
    ...(s && pct !== null && team !== null
      ? { value: `${Math.round(pct!)}%`, sub: `${s.onTime} of ${countOf(s.onTime + s.late + s.notHere, 'start')} · team ${Math.round(team!)}%`, tone: team! - pct! >= WELL_BELOW ? 'act' as const : undefined }
      : { value: '—', sub: 'No attendance taken' }),
  }
  const missed = r?.person.unplannedCount ?? 0
  const goal = r?.goalUnplannedPct ?? null
  const rate = d.performance.rate
  return [
    s ? onTime : planned,
    {
      label: 'Unplanned absence', value: fmtPct(r?.person.unplannedPct), help: absenceHelp('unplanned', d),
      sub: [countOf(missed, missed && missed === r?.person.callIns ? 'call-in' : 'absence'), `team ${fmtPct(r?.team.unplannedPct)}`, goal !== null && `goal under ${goal}%`].filter(Boolean).join(' · '),
      tone: goal !== null && (r?.person.unplannedPct ?? 0) > goal ? 'act' : undefined,
    },
    { label: 'Attendance points', help: { title: 'Attendance points', how: ['Half and full points given for days in this period. The app never gives one by itself.'] }, value: fmtPoints(d.attendancePoints.total), sub: d.attendancePoints.entries[0] ? `Last one ${dayLabel(d.attendancePoints.entries[0].point_date)}` : 'None in this period' },
    {
      label: 'Errors per 100 hours', value: rate?.rate?.toFixed(1) ?? '—', help: { title: 'How the error rate is worked out', how: ERROR_RATE_HELP },
      sub: !rate ? 'No error log uploaded yet' : rate.rate === null ? `Needs ${MIN_HOURS} hours on logged jobs` : `Team ${rate.teamRate!.toFixed(1)} on the same jobs`,
    },
  ]
})

// ---- windows -----------------------------------------------------------------------------
const giving = ref<PointFor | null>(null)
const callingIn = ref('')
const logging = ref(false)
const logOpen = ref(false)
const closeWindows = () => { giving.value = null; callingIn.value = ''; logging.value = false; logOpen.value = false; removing.value = null }
const saved = () => { closeWindows(); return load() }

const removing = ref<Removal | null>(null)
const deleting = ref(false)
const removeFailed = ref('')
watch(removing, () => { removeFailed.value = '' })
const remove = async () => {
  deleting.value = true
  removeFailed.value = ''
  try {
    await $fetch(removing.value!.url, { method: 'DELETE' })
    removing.value = null
    await load()
  } catch (e: any) {
    removeFailed.value = e.data?.message || e.message || "It couldn't be removed."
  } finally {
    deleting.value = false
  }
}

const requestsOpen = ref(false)
const showRequests = () => { requestsOpen.value = true; tab.value = 'attendance' }

// ---- a note being written ------------------------------------------------------------------
// One draft per person (and per account), kept while the app is open: looking somebody else up
// used to carry the half-written note over to them.
const drafts = useState<Record<string, NoteDraft>>('note-drafts', () => ({}))
const draft = computed(() => (data.value ? drafts.value[`${user.value?.id} ${data.value.employee.id}`] : undefined))
watch(() => data.value?.employee.id, (id) => {
  requestsOpen.value = false
  closeWindows()
  const key = `${user.value?.id} ${id}`
  if (id && !drafts.value[key]) drafts.value[key] = { category: 'general', body: '', date: data.value!.today }
})
const writeNote = async () => {
  tab.value = 'notes'
  await nextTick()
  document.getElementById('note-body')?.focus()
}

// ---- the header's buttons ----------------------------------------------------------------
const uploading = ref(false)
const teamName = computed(() => myTeams.value.find((t) => t.id === user.value?.team_id)?.name ?? 'your team')
const actions = computed(() => [
  ...(data.value && canManageTeam(user.value) ? [{ label: 'Change log', run: () => { logOpen.value = true } }] : []),
  ...(data.value ? [{ label: 'Download', run: () => downloadCsv(`overview-${data.value!.employee.name.replace(/[^a-z0-9]+/gi, '_')}.csv`, ['Employee Overview', data.value!.employee.name], overviewRows(data.value!)) }] : []),
  ...(canManageTeam(user.value) ? [{ label: 'Upload errors', run: async () => { await Promise.all([fetchEmployees(false), fetchJobFunctions()]); uploading.value = true } }] : []),
])
</script>
