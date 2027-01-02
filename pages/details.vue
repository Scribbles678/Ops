<!-- Team Setup: the team's people and training, its jobs, its shifts, the daily hours goal of each job, and the rules its time off requests are answered by. Team Leads and up. -->
<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <UiPageHeader title="Team Setup" />
      <UiTabs v-model="activeTab" :tabs="TABS" label="Team Setup" />

      <!-- Once opened it stays, hidden: a half-edited rule isn't lost by looking at another tab. -->
      <TeamRequestRules v-if="rulesOpened" v-show="activeTab === 'request-rules'" />

      <!-- v-if (not v-show) on purpose: remounting refetches, so a job added on the next tab shows up here. -->
      <TeamEmployeesTraining v-if="activeTab === 'employees'" />
      <TeamTrainingMatrix v-else-if="activeTab === 'training-matrix'" />

      <!-- Jobs. Active ones first, in their sort order, then inactive ones, so a deactivated job can be brought back. -->
      <section v-else-if="activeTab === 'job-functions'" aria-labelledby="jobs-title">
        <div class="mb-3 flex items-start justify-between gap-3">
          <h2 id="jobs-title" class="text-base font-semibold text-gray-900">Jobs</h2>
          <button type="button" class="btn-main" @click="openAddJob">Add job</button>
        </div>
        <UiLoadState v-if="jobsView === 'loading' || jobsView === 'error'" :state="jobsView" :message="`Couldn't load the jobs: ${jobsLoadError}`" @retry="loadJobs()" />
        <p v-else-if="jobsView === 'empty'" class="panel px-4 py-6 text-center text-sm text-gray-600">No jobs yet.</p>
        <ul v-else class="panel divide-y divide-gray-200">
          <li v-for="jobFunction in orderedJobFunctions" :key="jobFunction.id" class="flex items-center gap-3 px-4 py-2.5">
            <span class="h-6 w-6 shrink-0 rounded border border-gray-300" :class="isActive(jobFunction) ? '' : 'opacity-40'" :style="{ backgroundColor: jobFunction.color_code }" aria-hidden="true"></span>
            <span class="min-w-0 flex-1 break-words text-[15px] font-semibold" :class="isActive(jobFunction) ? 'text-gray-900' : 'text-gray-600'">{{ jobFunction.name }} <UiBadge v-if="!isActive(jobFunction)">Inactive</UiBadge></span>
            <span class="flex flex-wrap justify-end gap-x-4 text-sm">
                  <button v-if="!isActive(jobFunction)" type="button" class="link" :disabled="reactivating.has(`job:${jobFunction.id}`)" :aria-label="`Reactivate ${jobFunction.name}`" @click="reactivate('job', jobFunction)">{{ reactivating.has(`job:${jobFunction.id}`) ? 'Reactivating…' : 'Reactivate' }}</button>
                  <button type="button" class="link" :aria-label="`Edit ${jobFunction.name}`" @click="openEditJob(jobFunction)">Edit</button>
                  <button type="button" class="link" :aria-label="`Delete ${jobFunction.name}`" @click="openDelete('job', jobFunction)">Delete</button>
            </span>
          </li>
        </ul>
      </section>

      <!-- Shifts. Active ones first, by start time, then inactive. -->
      <section v-else-if="activeTab === 'shifts'" aria-labelledby="shifts-title">
        <div class="mb-3 flex items-start justify-between gap-3">
          <h2 id="shifts-title" class="text-base font-semibold text-gray-900">Shifts</h2>
          <button type="button" class="btn-main" @click="openAddShift">Add shift</button>
        </div>
        <UiLoadState v-if="shiftsView === 'loading' || shiftsView === 'error'" :state="shiftsView" :message="`Couldn't load the shifts: ${shiftsLoadError}`" @retry="loadShifts()" />
        <p v-else-if="shiftsView === 'empty'" class="panel px-4 py-6 text-center text-sm text-gray-600">No shifts yet.</p>
        <div v-else class="panel overflow-hidden">
          <table class="table-std">
            <thead><tr><th class="w-[20%]">Shift</th><th class="w-[20%]">Hours</th><th class="w-[40%]">Breaks and lunch</th><th class="w-[20%]"><span class="sr-only">Change it</span></th></tr></thead>
            <tbody>
              <tr v-for="shift in orderedShifts" :key="shift.id">
                <th scope="row" class="fold-main">{{ shift.name }} <UiBadge v-if="!isActive(shift)">Inactive</UiBadge></th>
                <td class="fold-main">{{ timeRange(shift.start_time, shift.end_time) }}</td>
                <td class="fold-main">
                  <span v-for="b in shiftBreaks(shift)" :key="b.label" class="mr-4 inline-block"><span class="text-gray-600">{{ b.label }}</span> {{ b.range }}</span>
                  <span v-if="!shiftBreaks(shift).length" class="text-gray-600">None</span>
                </td>
                <td class="fold-main">
                  <span class="flex flex-wrap gap-x-4">
                  <button v-if="!isActive(shift)" type="button" class="link" :disabled="reactivating.has(`shift:${shift.id}`)" :aria-label="`Reactivate ${shift.name}`" @click="reactivate('shift', shift)">{{ reactivating.has(`shift:${shift.id}`) ? 'Reactivating…' : 'Reactivate' }}</button>
                  <button type="button" class="link" :aria-label="`Edit ${shift.name}`" @click="openEditShift(shift)">Edit</button>
                  <button type="button" class="link" :aria-label="`Delete ${shift.name}`" @click="openDelete('shift', shift)">Delete</button>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Daily hours goal. Active jobs only; each box saves on its own when you leave it. -->
      <section v-else-if="activeTab === 'target-hours'" aria-labelledby="hours-title">
        <h2 id="hours-title" class="mb-3 flex items-center gap-1 text-base font-semibold text-gray-900">Daily hours goal <UiHelpButton title="Daily hours goal" :how="HOURS_HELP" /></h2>
        <UiLoadState v-if="!targetHoursLoaded" :state="targetHoursLoadError ? 'error' : 'loading'" :message="`Couldn't load the goals: ${targetHoursLoadError}`" @retry="loadTargetHours()" />
        <p v-else-if="!activeJobFunctions.length" class="panel px-4 py-6 text-center text-sm text-gray-600">No jobs yet. Add one under Jobs.</p>
        <ul v-else class="panel max-w-2xl divide-y divide-gray-200">
          <li v-for="jobFunction in activeJobFunctions" :key="jobFunction.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
            <span class="h-4 w-4 shrink-0 rounded border border-gray-300" :style="{ backgroundColor: jobFunction.color_code }" aria-hidden="true"></span>
            <label :for="`target-hours-${jobFunction.id}`" class="min-w-0 flex-1 break-words text-[15px] font-semibold text-gray-900">{{ jobFunction.name }}</label>
            <UiSaveStatus
              :state="targetBoxes.stateOf(jobFunction.id)"
              :message="targetBoxes.messageOf(jobFunction.id)"
              :label="`${jobFunction.name}, daily hours goal`"
              :retryable="targetBoxes.retryableOf(jobFunction.id)"
              undoable
              @retry="targetBoxes.retry(jobFunction.id)"
              @undo="undoHours(jobFunction.id)"
            />
            <span class="w-24 shrink-0">
              <!-- Disabled only for a job added since the last load, until the
                   refetch gives it a box; typing there would go nowhere. -->
              <input
                :id="`target-hours-${jobFunction.id}`"
                type="number"
                min="0"
                max="10000"
                step="0.25"
                inputmode="decimal"
                :value="hoursTyping[jobFunction.id] ?? hoursText(jobFunction.id)"
                :disabled="!targetBoxes.has(jobFunction.id)"
                :placeholder="targetBoxes.has(jobFunction.id) ? 'Not set' : '…'"
                :aria-invalid="targetBoxes.stateOf(jobFunction.id) === 'error' || undefined"
                class="field text-right tabular-nums"
                @input="onHoursInput(jobFunction.id, $event)"
                @change="commitHours(jobFunction.id, $event)"
                @blur="onHoursBlur(jobFunction.id)"
              />
            </span>
          </li>
        </ul>
      </section>
    </div>

    <!-- A job. Only settings that change something. Productivity rate,
         unit, "exclude from targets grid" and the break/lunch coverage boxes were
         removed in Sep 2026: none of them changed what the builder did. "Max people at
         once" and "Send spare people here first" went in Jan 2027: no dev job used them (see
         docs/SCHEDULE-BUILDER.md). Their database columns stay, unread. -->
    <UiModal v-if="jobForm" :title="jobForm.id ? 'Edit job' : 'Add a job'" :busy="jobFormBusy" @close="closeJobForm">
      <form id="job-function-form" novalidate class="space-y-3" @submit.prevent="submitJobForm">
        <div class="flex gap-3">
          <div class="min-w-0 flex-1">
            <label for="jobFunction_name" class="field-label">Name</label>
            <input id="jobFunction_name" v-model="jobForm.name" type="text" required maxlength="100" autocomplete="off" class="field" />
          </div>
          <div class="w-16 shrink-0">
            <label for="jobFunction_color" class="field-label">Color</label>
            <input id="jobFunction_color" v-model="jobForm.color_code" type="color" class="field h-[44px] !p-1 sm:h-[36px]" />
          </div>
        </div>

        <!-- Edit only: a new job is always created active. -->
        <div v-if="jobForm.id">
          <UiCheck id="jobFunction_active" v-model="jobForm.is_active" label="Active" hint="An inactive job is left out of new schedules and the staffing targets." />
          <!-- Unticked on an active job: what that means, before Save. -->
          <div v-if="jobDeactivate.checking" class="mt-1 rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-900">
            <p v-if="jobDeactivate.loading" class="text-gray-600">Checking what this affects…</p>
            <UiLoadState v-else-if="jobDeactivate.error" state="error" :message="`Couldn't check what this affects: ${jobDeactivate.error}`" @retry="jobDeactivate.retry()" />
            <div v-else-if="jobDeactivate.blockers.length" role="alert" class="text-red-800">
              <p class="font-medium">It can't be deactivated yet:</p>
              <ul class="mt-1 list-disc space-y-1 pl-5"><li v-for="(l, i) in jobDeactivate.blockers" :key="i">{{ l }}</li></ul>
              <p class="mt-1">Tick Active again to save your other changes.</p>
            </div>
            <template v-else>
              <p>It's kept, with its history. You can bring it back at any time.</p>
              <ul v-if="jobDeactivate.notes.length" class="mt-1 list-disc space-y-1 pl-5"><li v-for="(l, i) in jobDeactivate.notes" :key="i">{{ l }}</li></ul>
            </template>
          </div>
        </div>

        <div v-if="jobFormError" role="alert" class="form-error">
          <p>{{ jobFormError }}</p>
          <button v-if="inactiveTwin && !jobForm.id" type="button" :disabled="jobFormBusy" class="btn-line mt-2" @click="reactivateTwin">{{ jobFormReactivating ? 'Reactivating…' : 'Reactivate it' }}</button>
        </div>
      </form>
      <template #footer>
        <button type="button" :disabled="jobFormBusy" class="btn-line" @click="closeJobForm">Cancel</button>
        <button type="submit" form="job-function-form" :disabled="jobFormBusy || jobDeactivate.blockers.length > 0" class="btn-main">{{ jobFormSaving ? 'Saving…' : jobForm.id ? 'Save' : 'Add job' }}</button>
      </template>
    </UiModal>

    <!-- A shift -->
    <UiModal v-if="shiftForm" :title="shiftForm.id ? 'Edit shift' : 'Add a shift'" :busy="shiftFormSaving" size="lg" @close="closeShiftForm">
      <!-- step: the clock offers quarter hours. An odd time like 8:50 can still be typed (novalidate). -->
      <form id="shift-form" novalidate class="space-y-3" @submit.prevent="submitShiftForm">
        <div>
          <label for="shift_name" class="field-label">Name</label>
          <input id="shift_name" v-model="shiftForm.name" type="text" required maxlength="100" autocomplete="off" class="field" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="shift_start" class="field-label">Starts</label>
            <input id="shift_start" v-model="shiftForm.start_time" type="time" step="900" required class="field" />
          </div>
          <div>
            <label for="shift_end" class="field-label">Ends</label>
            <input id="shift_end" v-model="shiftForm.end_time" type="time" step="900" required class="field" />
          </div>
        </div>
        <p class="text-[13px] text-gray-600">Breaks and lunch: both times, or leave both empty.</p>
        <div v-for="pair in SHIFT_PAIRS" :key="pair.label" class="grid grid-cols-2 gap-3">
          <div>
            <label :for="`shift_${pair.start}`" class="field-label">{{ pair.label }} starts</label>
            <input :id="`shift_${pair.start}`" v-model="shiftForm[pair.start]" type="time" step="900" class="field" />
          </div>
          <div>
            <label :for="`shift_${pair.end}`" class="field-label">{{ pair.label }} ends</label>
            <input :id="`shift_${pair.end}`" v-model="shiftForm[pair.end]" type="time" step="900" class="field" />
          </div>
        </div>

        <!-- Edit only: a new shift is always created active. -->
        <div v-if="shiftForm.id">
          <UiCheck id="shift_active" v-model="shiftForm.is_active" label="Active" hint="An inactive shift is left out of new schedules and the display board." />
          <!-- Unticked on an active shift: what that means, before Save. -->
          <div v-if="shiftDeactivate.checking" class="mt-1 rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-900">
            <p v-if="shiftDeactivate.loading" class="text-gray-600">Checking what this affects…</p>
            <UiLoadState v-else-if="shiftDeactivate.error" state="error" :message="`Couldn't check what this affects: ${shiftDeactivate.error}`" @retry="shiftDeactivate.retry()" />
            <div v-else-if="shiftDeactivate.blockers.length" role="alert" class="text-red-800">
              <p class="font-medium">It can't be deactivated yet:</p>
              <ul class="mt-1 list-disc space-y-1 pl-5"><li v-for="(l, i) in shiftDeactivate.blockers" :key="i">{{ l }}</li></ul>
              <p class="mt-1">Tick Active again to save your other changes.</p>
            </div>
            <template v-else>
              <p>It's kept, with its history. You can bring it back at any time.</p>
              <ul v-if="shiftDeactivate.notes.length" class="mt-1 list-disc space-y-1 pl-5"><li v-for="(l, i) in shiftDeactivate.notes" :key="i">{{ l }}</li></ul>
            </template>
          </div>
        </div>

        <p v-if="shiftFormError" role="alert" class="form-error">{{ shiftFormError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="shiftFormSaving" class="btn-line" @click="closeShiftForm">Cancel</button>
        <button type="submit" form="shift-form" :disabled="shiftFormSaving || shiftDeactivate.blockers.length > 0" class="btn-main">{{ shiftFormSaving ? 'Saving…' : shiftForm.id ? 'Save' : 'Add shift' }}</button>
      </template>
    </UiModal>

    <!-- Delete window, for a job or a shift. It says what "Delete for good"
         would erase before anything happens, and offers Deactivate instead. -->
    <UiConfirmDialog
      v-if="delTarget"
      :title="`Delete ${delTarget.name}?`"
      message="This can't be undone."
      :loading="delLoading"
      confirm-label="Delete for good"
      :busy-label="delBusy === 'delete' ? 'Deleting…' : 'Delete for good'"
      danger
      :confirm-disabled="!delUsage || delLines.blockers.length > 0"
      :secondary-label="delTarget.isActive ? (delBusy === 'deactivate' ? 'Deactivating…' : 'Deactivate instead') : undefined"
      :secondary-disabled="delLines.deactivateBlockers.length > 0"
      :busy="!!delBusy"
      :error="delError"
      @confirm="confirmDelete"
      @secondary="deactivateInstead"
      @cancel="closeDelete"
    >
      <UiLoadState v-if="delLoadError" state="error" class="mt-3" :message="`Couldn't check what this would erase, so Delete stays off: ${delLoadError}`" @retry="loadDeleteUsage()" />
      <div v-else-if="delUsage" class="mt-3 space-y-3 text-sm text-gray-900">
        <div v-if="delLines.blockers.length" class="text-red-800">
          <p class="font-medium">It can't be deleted:</p>
          <ul class="mt-1 list-disc space-y-1 pl-5"><li v-for="(l, i) in delLines.blockers" :key="i">{{ l }}</li></ul>
        </div>
        <template v-else>
          <div v-if="delLines.erases.length">
            <p class="font-medium">It erases:</p>
            <ul class="mt-1 list-disc space-y-1 pl-5"><li v-for="(l, i) in delLines.erases" :key="i">{{ l }}</li></ul>
          </div>
          <div v-if="delLines.changes.length">
            <p class="font-medium">It changes:</p>
            <ul class="mt-1 list-disc space-y-1 pl-5"><li v-for="(l, i) in delLines.changes" :key="i">{{ l }}</li></ul>
          </div>
          <p v-if="!delLines.erases.length && !delLines.changes.length">Nothing else uses it.</p>
        </template>

        <div v-if="delTarget.isActive" class="border-t border-gray-200 pt-3">
          <p class="font-medium">Or deactivate it</p>
          <p>It's kept, with its history, and left out of new schedules. You can bring it back at any time.</p>
          <ul v-if="delLines.notes.length" class="mt-1 list-disc space-y-1 pl-5"><li v-for="(l, i) in delLines.notes" :key="i">{{ l }}</li></ul>
          <div v-if="delLines.deactivateBlockers.length" class="mt-2 text-red-800">
            <p class="font-medium">It can't be deactivated yet:</p>
            <ul class="mt-1 list-disc space-y-1 pl-5"><li v-for="(l, i) in delLines.deactivateBlockers" :key="i">{{ l }}</li></ul>
          </div>
        </div>
        <p v-else>It's inactive already, so it's out of new schedules.</p>
      </div>
    </UiConfirmDialog>
  </div>
</template>

<script setup lang="ts">
import type { Ref } from 'vue'
import { toLocalISO } from '~/utils/localDate'

useHead({ title: 'Team Setup' })

// The tab lives in the URL (?tab=…) so links can land on a specific one — the
// Staffing Outlook points at the Training Matrix, /training
// redirects here — and the back button behaves.
const TABS = [
  { key: 'employees', label: 'Employees' },
  { key: 'training-matrix', label: 'Training Matrix', short: 'Training' },
  { key: 'job-functions', label: 'Jobs' },
  { key: 'shifts', label: 'Shifts' },
  { key: 'target-hours', label: 'Daily hours goal', short: 'Hours' },
  { key: 'request-rules', label: 'Request rules', short: 'Rules' },
]
const route = useRoute()
const router = useRouter()
const tabFromQuery = () => TABS.find((t) => t.key === route.query.tab)?.key ?? 'employees'
const activeTab = ref(tabFromQuery())
const rulesOpened = ref(activeTab.value === 'request-rules')
watch(activeTab, (tab) => {
  if (tab === 'request-rules') rulesOpened.value = true
  if (route.query.tab !== tab) router.replace({ query: { ...route.query, tab } })
})
watch(() => route.query.tab, () => { activeTab.value = tabFromQuery() })

// Every inline save on the page — the daily hours goals here and the child tabs'
// saves — holds a route change until it lands, and leaving with one still failed
// asks first. The savers outlive the tabs, so this one guard covers all of them.
useLeaveGuard()

const toast = useToast()

const {
  jobFunctions,
  error: jobFunctionsError,
  fetchJobFunctions,
  createJobFunction,
  updateJobFunction,
  deleteJobFunction
} = useJobFunctions()

const {
  shifts,
  error: shiftsError,
  fetchShifts,
  createShift,
  updateShift,
  deleteShift,
  fetchTargetHours
} = useSchedule()

// ---------------------------------------------------------------- shared helpers

interface ImpactLine { count: number; label: string }
interface Usage {
  name: string
  erases: ImpactLine[]
  changes: ImpactLine[]
  blockers: ImpactLine[]
  deactivate: { notes: ImpactLine[]; blockers: ImpactLine[] }
}

/** A $fetch error in words: the server's own message when it sent one. */
const reason = (e: any): string => e?.data?.message || e?.statusMessage || e?.message || 'unknown error'

/**
 * The composable's last error, cleared as it's read. Left set, it used to replace
 * the whole list with "Error loading …" after any failed save or delete.
 */
const takeError = (error: Ref<string | null>): string | null => {
  const message = error.value
  error.value = null
  return message
}

/** A save that worked but whose refetch didn't: say so, and keep the list shown. */
const toastRefreshFailure = (error: Ref<string | null>, what: string) => {
  const failed = takeError(error)
  if (failed) toast.error(`Couldn't refresh ${what}: ${failed}`)
}

/** What deleting or deactivating would do, counted from the viewer's own today. */
const fetchUsage = (api: 'job-functions' | 'shifts', id: string) =>
  $fetch<Usage>(`/api/${api}/${id}/usage`, { params: { from: toLocalISO(new Date()) } })
const impactLine = (l: ImpactLine) => `${l.count.toLocaleString()} ${l.label}`

const isActive = (row: any) => row.is_active !== false
const activeFirst = (rows: any[]) => [...rows.filter(isActive), ...rows.filter((r) => !isActive(r))]

type ListView = 'loading' | 'error' | 'empty' | 'list'

/**
 * One list's load. The spinner and the load error show only while there is no list:
 * every save refetches through the composable's shared `loading`, which used to blink
 * the whole list to a spinner, and a failed refresh of a list already on screen is a
 * toast instead. Overlapping calls share one request.
 */
const listLoader = (rows: Ref<any[]>, fetchRows: () => Promise<unknown>, error: Ref<string | null>, what: string) => {
  const loading = ref(false)
  const loaded = ref(false)
  const loadError = ref('')
  let inFlight: Promise<boolean> | null = null
  const load = (): Promise<boolean> => (inFlight ??= (async () => {
    loading.value = true
    try {
      await fetchRows()
      const failed = takeError(error)
      if (!failed) {
        loaded.value = true
        loadError.value = ''
        return true
      }
      if (loaded.value) toast.error(`Couldn't refresh ${what}: ${failed}`)
      else loadError.value = failed
      return false
    } finally {
      loading.value = false
      inFlight = null
    }
  })())
  const view = computed<ListView>(() => {
    if (rows.value.length) return 'list'
    if (loading.value || (!loaded.value && !loadError.value)) return 'loading'
    return loadError.value ? 'error' : 'empty'
  })
  return { load, loaded, loadError, view }
}

// ------------------------------------------------------------------------ lists

// include_inactive, remembered by the composables for their refetches after a save.
// (This used to call fetchJobFunctions(false), which it ignores, so an inactive job
// vanished from Team Setup and could never be switched back on.)
const {
  load: loadJobs,
  loaded: jobsLoaded,
  loadError: jobsLoadError,
  view: jobsView
} = listLoader(jobFunctions, () => fetchJobFunctions({ includeInactive: true }), jobFunctionsError, 'job functions')
const {
  load: loadShifts,
  loadError: shiftsLoadError,
  view: shiftsView
} = listLoader(shifts, () => fetchShifts({ includeInactive: true }), shiftsError, 'shifts')

const orderedJobFunctions = computed(() => activeFirst(jobFunctions.value))
const orderedShifts = computed(() => activeFirst(shifts.value))
const activeJobFunctions = computed(() => jobFunctions.value.filter(isActive))

/** "07:00:00" → "7:00 AM". */
const clockTime = (t: string | null | undefined): string => {
  if (!t) return ''
  const [h = 0, m = 0] = String(t).split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
const timeRange = (start: string | null | undefined, end: string | null | undefined) => `${clockTime(start)} – ${clockTime(end)}`

const SHIFT_PAIRS = [
  { label: 'Break 1', start: 'break_1_start', end: 'break_1_end' },
  { label: 'Break 2', start: 'break_2_start', end: 'break_2_end' },
  { label: 'Lunch', start: 'lunch_start', end: 'lunch_end' },
] as const

const shiftBreaks = (shift: any) =>
  SHIFT_PAIRS
    .filter((p) => shift[p.start] && shift[p.end])
    .map((p) => ({ label: p.label, range: timeRange(shift[p.start], shift[p.end]) }))

// ------------------------------------------------ switching on / off, deleting

const KINDS = {
  job: { api: 'job-functions', list: 'job functions', update: updateJobFunction, remove: deleteJobFunction, error: jobFunctionsError },
  shift: { api: 'shifts', list: 'shifts', update: updateShift, remove: deleteShift, error: shiftsError },
} as const
type Kind = keyof typeof KINDS

/** Switch a job function or shift on or off. '' when it worked, else the server's reason. */
const setActive = async (kind: Kind, id: string, active: boolean): Promise<string> => {
  const k = KINDS[kind]
  if (!(await k.update(id, { is_active: active }))) return takeError(k.error) || 'unknown error'
  toastRefreshFailure(k.error, k.list)
  if (kind === 'job' && !active) dropTargetBox(id)
  return ''
}

// "job:<id>" / "shift:<id>" while its Reactivate request is out.
const reactivating = reactive(new Set<string>())

const reactivate = async (kind: Kind, row: any) => {
  const key = `${kind}:${row.id}`
  if (reactivating.has(key)) return
  reactivating.add(key)
  const failed = await setActive(kind, row.id, true)
  reactivating.delete(key)
  if (failed) toast.error(`Couldn't reactivate ${row.name}: ${failed}`)
  else toast.success(`Reactivated ${row.name}`)
}

/**
 * For an edit window: while `target()` names an item whose Active box was just
 * unticked, what deactivating it would mean (notes) or why it can't be (blockers).
 */
const deactivateCheck = (api: 'job-functions' | 'shifts', target: () => string | null) => {
  let seq = 0
  const run = async (id: string | null) => {
    const mine = ++seq
    Object.assign(state, { checking: !!id, loading: !!id, error: '', notes: [], blockers: [] })
    if (!id) return
    try {
      const usage = await fetchUsage(api, id)
      if (mine !== seq) return
      state.notes = usage.deactivate.notes.map(impactLine)
      state.blockers = usage.deactivate.blockers.map(impactLine)
    } catch (e) {
      if (mine === seq) state.error = reason(e)
    } finally {
      if (mine === seq) state.loading = false
    }
  }
  const state = reactive({
    checking: false, loading: false, error: '', notes: [] as string[], blockers: [] as string[],
    retry: () => run(target()),
  })
  watch(target, run)
  return state
}

// The delete window.
const delTarget = ref<{ kind: Kind; id: string; name: string; isActive: boolean } | null>(null)
const delUsage = ref<Usage | null>(null)
const delLoading = ref(false)
const delLoadError = ref('')
const delBusy = ref<'' | 'delete' | 'deactivate'>('')
const delError = ref('')
let delSeq = 0

const delLines = computed(() => {
  const u = delUsage.value
  return {
    erases: u?.erases.map(impactLine) ?? [],
    changes: u?.changes.map(impactLine) ?? [],
    blockers: u?.blockers.map(impactLine) ?? [],
    notes: u?.deactivate.notes.map(impactLine) ?? [],
    deactivateBlockers: u?.deactivate.blockers.map(impactLine) ?? [],
  }
})

const loadDeleteUsage = async () => {
  const t = delTarget.value
  if (!t) return
  const mine = ++delSeq
  delUsage.value = null
  delLoadError.value = ''
  delLoading.value = true
  try {
    const usage = await fetchUsage(KINDS[t.kind].api, t.id)
    if (mine === delSeq) delUsage.value = usage
  } catch (e) {
    if (mine === delSeq) delLoadError.value = reason(e)
  } finally {
    if (mine === delSeq) delLoading.value = false
  }
}

const openDelete = (kind: Kind, row: any) => {
  delTarget.value = { kind, id: row.id, name: row.name, isActive: isActive(row) }
  delError.value = ''
  loadDeleteUsage()
}

const closeDelete = () => {
  if (delBusy.value) return
  delSeq++ // a usage reply still on its way is for a window that's gone
  delTarget.value = null
}

const confirmDelete = async () => {
  const t = delTarget.value
  if (!t || delBusy.value) return
  const k = KINDS[t.kind]
  delBusy.value = 'delete'
  delError.value = ''
  const ok = await k.remove(t.id)
  delBusy.value = ''
  if (!ok) {
    delError.value = takeError(k.error) || "Couldn't delete"
    return
  }
  toastRefreshFailure(k.error, k.list)
  if (t.kind === 'job') dropTargetBox(t.id)
  closeDelete()
  toast.success(`Deleted ${t.name}`)
}

const deactivateInstead = async () => {
  const t = delTarget.value
  if (!t || delBusy.value) return
  delBusy.value = 'deactivate'
  delError.value = ''
  const failed = await setActive(t.kind, t.id, false)
  delBusy.value = ''
  if (failed) {
    delError.value = failed
    return
  }
  closeDelete()
  toast.success(`Deactivated ${t.name}`)
}

// ---------------------------------------------------------- job function window

interface JobForm {
  id: string | null // null while adding
  wasActive: boolean
  name: string
  color_code: string
  is_active: boolean
}
const jobForm = ref<JobForm | null>(null)
const jobFormSaving = ref(false)
const jobFormReactivating = ref(false)
const jobFormBusy = computed(() => jobFormSaving.value || jobFormReactivating.value)
const jobFormError = ref('')
// The name the server said an inactive job already has (see inactiveTwin).
const jobFormTwinName = ref('')

const jobDeactivate = deactivateCheck('job-functions', () => {
  const f = jobForm.value
  return f?.id && f.wasActive && !f.is_active ? f.id : null
})

// rethrowJobFunctionError's 409 when the name belongs to a deactivated job.
const INACTIVE_TWIN = /^An inactive job function named "/

/** The inactive job the server said already has this name, when the list has it. */
const inactiveTwin = computed(() =>
  jobFormTwinName.value
    ? jobFunctions.value.find((j) => !isActive(j) && j.name === jobFormTwinName.value) ?? null
    : null
)

// Typing another name makes that answer stale; don't offer to reactivate a job
// that's no longer what's in the box.
watch(() => jobForm.value?.name.trim(), (name) => {
  if (jobFormTwinName.value && name !== jobFormTwinName.value) {
    jobFormTwinName.value = ''
    jobFormError.value = ''
  }
})

const openJobForm = (form: JobForm) => {
  jobFormError.value = ''
  jobFormTwinName.value = ''
  jobForm.value = form
}

const openAddJob = () => openJobForm({
  id: null,
  wasActive: true,
  name: '',
  color_code: '#3B82F6',
  is_active: true
})

const openEditJob = (jobFunction: any) => openJobForm({
  id: jobFunction.id,
  wasActive: isActive(jobFunction),
  name: jobFunction.name,
  color_code: jobFunction.color_code,
  is_active: isActive(jobFunction)
})

const closeJobForm = () => {
  if (jobFormBusy.value) return
  jobForm.value = null
}

// The form sends only the fields it shows. The update route leaves anything not
// sent as it is, so the retired columns keep whatever they held.
const submitJobForm = async () => {
  const f = jobForm.value
  if (!f || jobFormBusy.value || jobDeactivate.blockers.length) return
  jobFormError.value = ''
  jobFormTwinName.value = ''

  const name = f.name.trim()
  if (!name) {
    jobFormError.value = 'Enter a name.'
    return
  }

  const body: Record<string, unknown> = {
    name,
    color_code: f.color_code
  }
  if (f.id) body.is_active = f.is_active
  // Last in the list. A count of the list (the old default) can collide now that
  // inactive jobs are in it too.
  else body.sort_order = jobFunctions.value.reduce((m, j) => Math.max(m, Number(j.sort_order) || 0), -1) + 1

  jobFormSaving.value = true
  const saved = f.id ? await updateJobFunction(f.id, body) : await createJobFunction(body)
  jobFormSaving.value = false
  if (!saved) {
    jobFormError.value = takeError(jobFunctionsError) || "Couldn't save"
    // Renaming onto a deactivated job's name: reactivating that one would throw away
    // this edit, so just ask for another name.
    if (f.id && INACTIVE_TWIN.test(jobFormError.value)) {
      jobFormError.value = `An inactive job function is already named "${name}". Pick another name.`
    } else if (INACTIVE_TWIN.test(jobFormError.value)) {
      jobFormTwinName.value = name
      // Deactivated from another session, so not in this list yet: fetch it.
      if (!inactiveTwin.value) loadJobs()
    }
    return
  }
  toastRefreshFailure(jobFunctionsError, 'job functions')
  if (f.id && f.wasActive && !f.is_active) dropTargetBox(f.id)
  jobForm.value = null
  toast.success(`${f.id ? 'Saved' : 'Added'} ${name}`)
}

const reactivateTwin = async () => {
  const twin = inactiveTwin.value
  if (!twin || jobFormBusy.value) return
  jobFormReactivating.value = true
  const failed = await setActive('job', twin.id, true)
  jobFormReactivating.value = false
  if (failed) {
    jobFormError.value = `Couldn't reactivate ${twin.name}: ${failed}`
    return
  }
  jobForm.value = null
  toast.success(`Reactivated ${twin.name}`)
}

// ------------------------------------------------------------------ shift window

interface ShiftForm {
  id: string | null // null while adding
  wasActive: boolean
  name: string
  start_time: string
  end_time: string
  break_1_start: string
  break_1_end: string
  break_2_start: string
  break_2_end: string
  lunch_start: string
  lunch_end: string
  is_active: boolean
}
const shiftForm = ref<ShiftForm | null>(null)
const shiftFormSaving = ref(false)
const shiftFormError = ref('')

const shiftDeactivate = deactivateCheck('shifts', () => {
  const f = shiftForm.value
  return f?.id && f.wasActive && !f.is_active ? f.id : null
})

/** "07:00:00" → "07:00", the time box's own format; null → '' (no time). */
const hhmm = (t: string | null | undefined) => (t ? String(t).slice(0, 5) : '')

const openShiftForm = (form: ShiftForm) => {
  shiftFormError.value = ''
  shiftForm.value = form
}

const openAddShift = () => openShiftForm({
  id: null,
  wasActive: true,
  name: '',
  start_time: '',
  end_time: '',
  break_1_start: '',
  break_1_end: '',
  break_2_start: '',
  break_2_end: '',
  lunch_start: '',
  lunch_end: '',
  is_active: true
})

const openEditShift = (shift: any) => openShiftForm({
  id: shift.id,
  wasActive: isActive(shift),
  name: shift.name,
  start_time: hhmm(shift.start_time),
  end_time: hhmm(shift.end_time),
  break_1_start: hhmm(shift.break_1_start),
  break_1_end: hhmm(shift.break_1_end),
  break_2_start: hhmm(shift.break_2_start),
  break_2_end: hhmm(shift.break_2_end),
  lunch_start: hhmm(shift.lunch_start),
  lunch_end: hhmm(shift.lunch_end),
  is_active: isActive(shift)
})

const closeShiftForm = () => {
  if (shiftFormSaving.value) return
  shiftForm.value = null
}

/**
 * What's wrong with the form, in words, or ''. The server holds the same rules
 * (server/utils/shiftInput.ts) and still has the last word. Times compare as
 * "HH:MM" strings, which sort in clock order.
 */
const shiftProblem = (f: ShiftForm): string => {
  if (!f.name.trim()) return 'Enter a shift name.'
  const start = hhmm(f.start_time)
  const end = hhmm(f.end_time)
  if (!start || !end) return 'A shift needs a start time and an end time.'
  // Same day only, as the server (server/utils/shiftInput.ts): no site runs one, and
  // an overnight shift lost its hours on save.
  if (end <= start) return "A shift must end after it starts — overnight shifts aren't supported."
  for (const p of SHIFT_PAIRS) {
    const s = hhmm(f[p.start])
    const e = hhmm(f[p.end])
    if (!s && !e) continue
    if (!s || !e) return `${p.label} needs both a start and an end time (or neither).`
    if (e <= s) return `${p.label} must end after it starts.`
    if (s < start || e > end) return `${p.label} must fall within the shift (${timeRange(start, end)}).`
  }
  return ''
}

const submitShiftForm = async () => {
  const f = shiftForm.value
  if (!f || shiftFormSaving.value || shiftDeactivate.blockers.length) return
  shiftFormError.value = shiftProblem(f)
  if (shiftFormError.value) return

  // A cleared time box is '' and goes as it is: the server reads '' as no time.
  const name = f.name.trim()
  const body: Record<string, unknown> = { name, start_time: f.start_time, end_time: f.end_time }
  for (const p of SHIFT_PAIRS) {
    body[p.start] = f[p.start]
    body[p.end] = f[p.end]
  }
  if (f.id) body.is_active = f.is_active

  shiftFormSaving.value = true
  const saved = f.id ? await updateShift(f.id, body) : await createShift(body)
  shiftFormSaving.value = false
  if (!saved) {
    // The old form closed as if it had saved and only logged the error.
    shiftFormError.value = takeError(shiftsError) || "Couldn't save"
    return
  }
  toastRefreshFailure(shiftsError, 'shifts')
  shiftForm.value = null
  toast.success(`${f.id ? 'Saved' : 'Added'} ${name}`)
}

// ------------------------------------------------------------- daily hours goal (target_hours)

const HOURS_HELP = [
  'How many hours a job should get on a normal day.',
  'The Schedule page shows it beside the hours the day really has, under By job: "32 of 40".',
  'In quarter hours, as in 7.75. Each one saves when you leave its box.',
]

const MAX_TARGET_HOURS = 10000 // as server/api/target-hours/index.post.ts
const HOURS_HINT = 'Enter hours from 0 to 10,000, in quarter hours (e.g. 7.75)'
const isQuarterHours = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= MAX_TARGET_HOURS && Number.isInteger(n * 4)

/** A refusal shaped like a $fetch 400, so the box shows it and offers no Retry. */
const refused = (message: string) => Object.assign(new Error(message), { statusCode: 400, data: { message } })

// One box per active job: value = hours, null = not set. The store outlives this
// page, so a save still out when the tab or page changes is finished, not lost.
const targetBoxes = useBoxSave<number | null>({
  namespace: 'target-hours',
  label: (id) => `${jobFunctions.value.find((j) => j.id === id)?.name ?? 'Job'}, daily hours goal`,
  save: async (id, hours) => {
    // commitHours never commits a bad value; this is the last line if one ever did.
    if (!isQuarterHours(hours)) throw refused(HOURS_HINT)
    await $fetch('/api/target-hours', {
      method: 'POST',
      body: { items: [{ job_function_id: id, target_hours: hours }] }
    })
  }
})

const hoursText = (id: string) => {
  const v = targetBoxes.draftOf(id)
  return v == null ? '' : String(v)
}

// What's in a box while it's being typed in. Vue puts every box's bound value back
// whenever the page re-renders — which any row's "Saving…" / "Saved" does — so
// without this, one row's save landing wiped what was half-typed in the next.
const hoursTyping = reactive<Record<string, string>>({})
const onHoursInput = (id: string, e: Event) => { hoursTyping[id] = (e.target as HTMLInputElement).value }
const onHoursBlur = (id: string) => { delete hoursTyping[id] }

const commitHours = (id: string, e: Event) => {
  const el = e.target as HTMLInputElement
  delete hoursTyping[id]
  const raw = el.value.trim()
  // A number box reports '' for text it can't read ("1e"), so badInput tells that
  // apart from a box that was really cleared.
  const hours = raw === '' || el.validity.badInput ? null : Number(raw)
  targetBoxes.setDraft(id, hours)
  // Emptied a box that was never set: nothing to save (and nothing to refuse).
  if (hours === null && !el.validity.badInput && targetBoxes.savedOf(id) == null) {
    targetBoxes.commit(id)
    return
  }
  if (!isQuarterHours(hours)) {
    targetBoxes.invalid(id, HOURS_HINT)
    return
  }
  targetBoxes.commit(id)
}

const undoHours = (id: string) => {
  targetBoxes.undo(id)
  // Text the box couldn't read ("1e") reads back as '', the same as "not set", so
  // Vue sees nothing to repaint; put the saved value back by hand.
  const el = document.getElementById(`target-hours-${id}`) as HTMLInputElement | null
  if (el) el.value = hoursText(id)
}

// A job leaving this table (deactivated or deleted) takes a refused value in its
// box with it; otherwise the leave guard would keep warning about a box nobody can
// see any more.
const dropTargetBox = (id: string) => {
  if (targetBoxes.stateOf(id) === 'error') targetBoxes.undo(id)
}

const targetHoursLoaded = ref(false)
const targetHoursLoadError = ref('')
let targetHoursSeq = 0
// The last values loaded, for jobs that join the table later.
let lastTargetHours: Record<string, number> = {}

/**
 * Strict: a failed load must not look like "nothing set" (it used to fill every box
 * with 8.00, which Save Changes then wrote over the real values). Refetched each
 * time the tab opens; boxes mid-edit or mid-save keep what's in them (init).
 */
const loadTargetHours = async () => {
  const mine = ++targetHoursSeq
  // Before the first load, trying again goes back to "Loading…".
  if (!targetHoursLoaded.value) targetHoursLoadError.value = ''
  try {
    // The rows are the active jobs, so they have to be in first — landing straight
    // on ?tab=target-hours starts both loads together.
    const [saved, jobsOk] = await Promise.all([
      fetchTargetHours({ strict: true }),
      jobsLoaded.value ? true : loadJobs()
    ])
    if (!jobsOk) throw new Error(`couldn't load job functions (${jobsLoadError.value || 'unknown error'})`)
    if (mine !== targetHoursSeq) return
    lastTargetHours = saved
    for (const jf of activeJobFunctions.value) targetBoxes.init(jf.id, saved[jf.id] ?? null)
    targetHoursLoaded.value = true
    targetHoursLoadError.value = ''
  } catch (e) {
    if (mine !== targetHoursSeq) return
    if (targetHoursLoaded.value) toast.error(`Couldn't refresh the daily hours goals: ${reason(e)}`)
    else targetHoursLoadError.value = reason(e)
  }
}

// ------------------------------------------------------------------------- load

onMounted(() => {
  loadJobs()
  loadShifts()
  // Landing straight on ?tab=target-hours skips the tab watcher.
  if (activeTab.value === 'target-hours') loadTargetHours()
})

// A job added or reactivated after the load gets its box straight away, with the
// value it had (none for a new job) — not a disabled box until the next refetch.
watch(activeJobFunctions, (jobs) => {
  if (!targetHoursLoaded.value) return
  for (const jf of jobs) if (!targetBoxes.has(jf.id)) targetBoxes.init(jf.id, lastTargetHours[jf.id] ?? null)
})

// Load per-tab data on demand
watch(activeTab, (newTab) => {
  // A box removed mid-typing: Chromium fires its change first (so it saves, as if
  // left). A browser that doesn't would bring the unsent text back as if it were
  // the value.
  for (const id of Object.keys(hoursTyping)) delete hoursTyping[id]
  if (newTab === 'target-hours') loadTargetHours()
})
</script>
