<!--
  Employees, and what each is trained on — the first tab of Team Setup (pages/details.vue).
  One line per person: name, shift, how many jobs. Change opens the rest under it.

  Every change saves on its own, the moment it's made:
  - a training box sends just that change (useTrainingSaves → POST
    /api/employees/:id/training { add | remove }), one at a time per person;
  - the shift dropdown saves that one field (useBoxSave, namespace 'employee-shift');
  - add / edit / delete / deactivate go through a window and end in a toast.
  Each inline save shows its own status beside the control (<UiSaveStatus>).

  What this replaced: a 1.5 s debounce that sent each person's WHOLE training set,
  then reloaded everyone's training and wiped everyone's unsent clicks — so ticking
  two people a second apart lost the second tick, and a failed load ("trained on
  nothing") plus one tick erased all of someone's training.

  Both savers keep their state outside this component, so switching tabs mid-save
  loses nothing and a failure after the tab closed comes back as a toast. Warning
  on leaving the page mid-save is the page's job (useLeaveGuard), not this tab's.
-->

<template>
  <section aria-labelledby="employees-title">
    <div class="mb-3 flex flex-wrap items-start justify-between gap-3">
      <h2 id="employees-title" class="text-base font-semibold text-gray-900">Employees<template v-if="!listLoading && !listError"> ({{ activeCount }})</template></h2>
      <div class="flex flex-wrap gap-2">
        <!-- Deactivated people are kept in their own list at the bottom; this finds it. -->
        <button v-if="inactiveCount" type="button" class="btn-line" @click="showInactive">Inactive ({{ inactiveCount }})</button>
        <button type="button" :disabled="listLoading || !!listError" class="btn-main" @click="openForm(null)">Add employee</button>
      </div>
    </div>

    <!-- No list yet: the first load (names, shifts and training together, so a
         dropdown never renders before its options), its failure, or an empty team.
         load() only runs then, so once there is a list nothing here replaces it — a
         failed save or refetch leaves it on screen. -->
    <UiLoadState v-if="listLoading || (!employees.length && listError)" :state="listLoading ? 'loading' : 'error'" :message="`Couldn't load the employees: ${listError}`" @retry="load" />
    <p v-else-if="!employees.length" class="panel px-4 py-6 text-center text-sm text-gray-600">Nobody yet. Add your first employee.</p>

    <template v-else>
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <div class="w-full sm:w-64">
          <label :for="`${uid}-search`" class="sr-only">Find an employee by name or UPI</label>
          <input :id="`${uid}-search`" v-model="searchQuery" type="search" placeholder="Find a name or UPI" autocomplete="off" class="field" />
        </div>
        <div class="w-full sm:w-56">
          <label :for="`${uid}-job`" class="sr-only">Show who is trained on a job</label>
          <select :id="`${uid}-job`" v-model="jobFilter" :disabled="!trainingReady" class="field">
            <option value="">Trained on any job</option>
            <option v-for="jf in gridJobs" :key="jf.id" :value="jf.id">Trained on {{ jf.name }}</option>
          </select>
        </div>
        <!-- Employees, contractors or both (employees.is_contractor, migration 036). -->
        <UiSegments v-if="hasContractors" v-model="workerFilter" label="Show" :options="WORKER_FILTERS" />
      </div>

      <!-- A part that didn't load: say so above the list and keep the rest usable. -->
      <UiLoadState v-if="trainingError" class="mb-3" :state="retryingTraining ? 'loading' : 'error'" :message="`Couldn't load the training, so it can't be changed yet: ${trainingError}`" @retry="retryTraining" />
      <UiLoadState v-if="shiftsLoadError" class="mb-3" :state="retryingShifts ? 'loading' : 'error'" :message="`Couldn't load the shifts, so they can't be changed yet: ${shiftsLoadError}`" @retry="retryShifts" />
      <UiLoadState v-if="leavesError" class="mb-3" state="error" :message="`Couldn't load who is on leave: ${leavesError}`" @retry="loadLeaves" />

      <p v-if="!activeShown.length" class="panel px-4 py-6 text-center text-sm text-gray-600">
        {{ inactiveShown.length && filtering ? 'Nobody active matches. See Inactive below.' : filtering ? 'Nobody matches.' : 'Nobody active. Reactivate someone below, or add one.' }}
      </p>
      <ul v-else class="panel divide-y divide-gray-200">
        <li v-for="employee in activeShown" :key="employee.id" :data-employee-id="employee.id">
          <div class="flex items-center gap-3 px-4 py-2">
            <div class="grid min-w-0 flex-1 items-center gap-x-4 md:grid-cols-[minmax(0,5fr)_minmax(0,3fr)_minmax(0,2fr)]">
              <p class="flex flex-wrap items-center gap-x-2">
                <NuxtLink :to="{ path: '/employee-overview', query: { employee: employee.id } }" class="link text-[15px] !font-semibold">{{ fullName(employee) }}</NuxtLink>
                <span v-if="employee.upi" class="text-[13px] tabular-nums text-gray-600">UPI {{ employee.upi }}</span>
                <UiBadge v-if="employee.is_contractor">Contractor</UiBadge>
                <UiBadge v-if="leaveByEmployee.get(employee.id)" :tone="leaveState(leaveByEmployee.get(employee.id)!, today) === 'current' ? 'info' : 'none'">{{ leaveBadge(leaveByEmployee.get(employee.id)!, today) }}</UiBadge>
              </p>
              <p class="text-sm text-gray-900">{{ shiftName(employee.id) }}</p>
              <p class="text-sm tabular-nums text-gray-900">{{ trainingOpen(employee.id) ? `${trainedCount(employee.id)} of ${gridJobs.length} jobs` : '…' }}</p>
              <!-- Closed, a save that failed still has to be seen. -->
              <p v-if="!opened.has(employee.id) && busyReason(employee.id)" class="text-[13px] text-red-800 md:col-span-3">{{ busyReason(employee.id) }}</p>
            </div>
            <button type="button" class="btn-line w-20 !px-0" :aria-expanded="opened.has(employee.id)" :aria-label="`${opened.has(employee.id) ? 'Close' : 'Change'} ${fullName(employee)}`" @click="toggleOpen(employee.id)">{{ opened.has(employee.id) ? 'Close' : 'Change' }}</button>
          </div>

          <div v-if="opened.has(employee.id)" class="border-t border-gray-200 bg-gray-50 px-4 pb-3 pt-2">
            <!-- Each tick saves that one change. -->
            <fieldset>
              <legend class="flex flex-wrap items-center gap-x-3 text-[13px] font-semibold text-gray-700">Trained on
                  <UiSaveStatus
                    :state="trainingSaves.stateOf(employee.id)"
                    :message="trainingSaves.messageOf(employee.id)"
                    :label="`Training for ${fullName(employee)}`"
                    :retryable="trainingSaves.retryableOf(employee.id)"
                    undoable
                    @retry="trainingSaves.retry(employee.id)"
                    @undo="trainingSaves.undo(employee.id)"
                  />
              </legend>
              <div class="grid grid-cols-2 gap-x-1 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                <UiCheck
                  v-for="jobFunction in gridJobs"
                  :key="jobFunction.id"
                  :data-employee-id="employee.id"
                  :data-job-function-id="jobFunction.id"
                  :aria-label="`${jobFunction.name} training for ${fullName(employee)}`"
                  :model-value="isTrained(employee.id, jobFunction)"
                  :disabled="!trainingOpen(employee.id)"
                  @update:model-value="(on: boolean) => onTrainingChange(employee.id, jobFunction, on)"
                >
                  <span class="flex gap-1.5"><span class="mt-1 h-3 w-3 shrink-0 rounded-sm border border-gray-300" :style="{ backgroundColor: jobFunction.color_code }" aria-hidden="true"></span><span class="min-w-0 break-words">{{ jobFunction.name }}</span></span>
                </UiCheck>
              </div>
            </fieldset>

            <div class="mt-1 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <!-- Shift: saves on pick. Stays enabled while saving — the newest pick wins. -->
              <div>
                <label :for="`${uid}-shift-${employee.id}`" class="field-label">Shift</label>
                <div class="flex flex-wrap items-center gap-2">
                  <select :id="`${uid}-shift-${employee.id}`" :value="shiftBoxes.draftOf(employee.id) ?? ''" :disabled="!!shiftsLoadError" class="field !w-56" @change="onShiftChange(employee.id, $event)">
                    <option value="">No shift</option>
                    <option v-if="offListShifts[employee.id]" :value="offListShifts[employee.id]?.id" disabled>{{ offListShifts[employee.id]?.name }}</option>
                    <option v-for="shift in activeShifts" :key="shift.id" :value="shift.id">{{ shift.name }}</option>
                  </select>
                  <UiSaveStatus
                    :state="shiftBoxes.stateOf(employee.id)"
                    :message="shiftBoxes.messageOf(employee.id)"
                    :label="`Shift for ${fullName(employee)}`"
                    :retryable="shiftBoxes.retryableOf(employee.id)"
                    undoable
                    @retry="shiftBoxes.retry(employee.id)"
                    @undo="shiftBoxes.undo(employee.id)"
                  />
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-x-5 text-sm sm:min-h-[36px]">
                <button type="button" class="link" :aria-label="`Edit ${fullName(employee)}`" @click="openForm(employee)">Edit details</button>
                <!-- Supervisors set leaves; a Team Lead can open one that exists, read-only. -->
                <button v-if="canSetLeave || leaveByEmployee.get(employee.id)" type="button" class="link" :aria-label="`Leave of absence for ${fullName(employee)}`" @click="openLeave(employee)">Leave of absence</button>
                <button type="button" class="link" :disabled="!!busyReason(employee.id)" :aria-label="`Delete ${fullName(employee)}`" @click="openDelete(employee)">Delete</button>
              </div>
            </div>
          </div>
        </li>
      </ul>
      <button v-if="activeShown.length > 1" type="button" class="link mt-2 text-sm" @click="toggleAll">{{ allOpen ? 'Close everyone' : 'Open everyone' }}</button>

      <!-- Inactive employees: kept, with their history. -->
      <section v-if="inactiveShown.length" ref="inactiveCard" class="mt-6 scroll-mt-4" aria-labelledby="inactive-title">
        <div class="mb-2 flex items-center justify-between gap-3">
          <h2 id="inactive-title" class="text-base font-semibold text-gray-900">Inactive ({{ inactiveShown.length }})</h2>
          <button type="button" class="link text-sm" :aria-expanded="inactiveOpen" :aria-controls="`${uid}-inactive`" @click="inactiveOpen = !inactiveOpen">{{ inactiveOpen ? 'Hide' : 'Show' }}</button>
        </div>
        <ul v-show="inactiveOpen" :id="`${uid}-inactive`" class="panel divide-y divide-gray-200">
          <li v-for="employee in inactiveShown" :key="employee.id" :data-employee-id="employee.id" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2">
            <p class="flex flex-wrap items-center gap-x-2">
              <NuxtLink :to="{ path: '/employee-overview', query: { employee: employee.id } }" class="link text-[15px] !font-semibold">{{ fullName(employee) }}</NuxtLink>
              <span v-if="employee.upi" class="text-[13px] tabular-nums text-gray-600">UPI {{ employee.upi }}</span>
              <UiBadge v-if="employee.is_contractor">Contractor</UiBadge>
              <span v-if="employee.left_on" class="text-[13px] text-gray-600">Left {{ leaveDay(employee.left_on, true) }}: {{ separationReasonLabel(employee.left_reason) }}</span>
            </p>
            <div class="flex flex-wrap items-center gap-x-5 text-sm">
              <button type="button" class="link" :disabled="reactivating.has(employee.id)" :aria-label="`Reactivate ${fullName(employee)}`" @click="reactivate(employee)">{{ reactivating.has(employee.id) ? 'Reactivating…' : 'Reactivate' }}</button>
              <button type="button" class="link" :aria-label="`Edit ${fullName(employee)}`" @click="openForm(employee)">Edit details</button>
              <button type="button" class="link" :disabled="!!busyReason(employee.id)" :aria-label="`Delete ${fullName(employee)}`" @click="openDelete(employee)">Delete</button>
            </div>
          </li>
        </ul>
      </section>
    </template>

    <!-- Add / Edit -->
    <UiModal v-if="formOpen" :title="editing ? `Edit ${fullName(editing)}` : 'Add an employee'" :busy="formSaving" @close="closeForm">
      <form :id="`${uid}-form`" class="space-y-3" novalidate @submit.prevent="submitForm">
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label :for="`${uid}-first`" class="field-label">First name</label>
            <input :id="`${uid}-first`" v-model="form.first_name" type="text" required maxlength="100" autocomplete="off" class="field" />
          </div>
          <div>
            <label :for="`${uid}-last`" class="field-label">Last name</label>
            <input :id="`${uid}-last`" v-model="form.last_name" type="text" required maxlength="100" autocomplete="off" class="field" />
          </div>
        </div>
        <div>
          <label :for="`${uid}-upi`" class="field-label">UPI, if they have one</label>
          <input :id="`${uid}-upi`" v-model="form.upi" type="text" inputmode="numeric" maxlength="20" autocomplete="off" :aria-describedby="`${uid}-upi-help`" class="field" />
          <p :id="`${uid}-upi-help`" class="mt-1 text-[13px] text-gray-600">Numbers only. They type it on the kiosk to see their requests.</p>
        </div>
        <div>
          <label :for="`${uid}-start`" class="field-label">First day on this team</label>
          <input :id="`${uid}-start`" v-model="form.start_date" type="date" class="field" />
        </div>
        <div>
          <UiCheck v-model="form.is_contractor" label="Contractor" hint="Works here through a staffing agency." />
          <!-- A contractor hired on: Site Metrics counts them as a contractor until this day. -->
          <div v-if="converting" class="pl-[30px]">
            <label :for="`${uid}-converted`" class="field-label">Became an employee on</label>
            <input :id="`${uid}-converted`" v-model="convertedOn" type="date" class="field" />
          </div>
          <UiCheck v-model="form.is_active" label="Active" :hint="editing ? 'Untick when someone has left the team.' : ''" />
        </div>

        <!-- Unticking Active on someone active: what deactivating leaves behind, before Save. -->
        <div v-if="deactivating" class="space-y-3 rounded-lg border border-orange-200 bg-orange-50 px-3 py-3 text-sm text-gray-900">
          <!-- Recorded with the deactivation (employee_separations, migration 036): Site Metrics' attrition. -->
          <p class="font-semibold">{{ editing.first_name }} is leaving the team</p>
          <p v-if="canSetLeave">Only away for a while? <button type="button" class="link" @click="leaveInstead">Set a leave instead</button></p>
          <div>
            <label :for="`${uid}-last-day`" class="field-label">Last day worked</label>
            <input :id="`${uid}-last-day`" v-model="leaving.last_day" type="date" required class="field" />
          </div>
          <fieldset>
            <legend class="field-label !mb-0">Why</legend>
            <UiCheck v-for="r in SEPARATION_REASONS" :key="r.key" v-model="leaving.reason" type="radio" :name="`${uid}-reason`" :value="r.key" :label="r.label" />
          </fieldset>
          <div>
            <label :for="`${uid}-leaving-note`" class="field-label">Note, if you like</label>
            <textarea :id="`${uid}-leaving-note`" v-model="leaving.notes" rows="2" :maxlength="MAX_SEPARATION_NOTES" class="field"></textarea>
          </div>
          <p v-if="formUsage.loading" class="text-gray-600">Checking what this affects…</p>
          <p v-else-if="formUsage.error">Couldn't check what this affects ({{ formUsage.error }}). Nothing is erased, so you can still save.</p>
          <template v-else>
            <div v-if="formUsage.notes.length">
              <p class="font-medium">What happens:</p>
              <ul class="mt-1 list-disc space-y-0.5 pl-5"><li v-for="(note, i) in formUsage.notes" :key="i">{{ note }}</li></ul>
            </div>
            <p v-else>Everything is kept. You can reactivate them later.</p>
            <div v-if="formUsage.blockers.length" class="text-red-800">
              <p class="font-medium">They can't be deactivated yet:</p>
              <ul class="mt-1 list-disc space-y-0.5 pl-5"><li v-for="(blocker, i) in formUsage.blockers" :key="i">{{ blocker }}</li></ul>
            </div>
          </template>
          <p v-if="busyReason(editing.id)" class="font-medium text-red-800">{{ busyReason(editing.id) }}</p>
        </div>

        <p v-if="formError" role="alert" class="form-error">{{ formError }}</p>
      </form>

      <template #footer>
        <span v-if="deactivating && !leaving.reason" class="mr-auto self-center text-[13px] text-gray-600">Pick why first</span>
        <button type="button" :disabled="formSaving" class="btn-line" @click="closeForm">Cancel</button>
        <button type="submit" :form="`${uid}-form`" :disabled="!canSubmit" class="btn-main">{{ formSaving ? 'Saving…' : editing ? 'Save' : 'Add employee' }}</button>
      </template>
    </UiModal>

    <!-- Delete (or deactivate instead) -->
    <UiConfirmDialog
      v-if="del.employee"
      :title="`Delete ${fullName(del.employee)}?`"
      message="This can't be undone."
      :loading="del.loading"
      confirm-label="Delete for good"
      :busy-label="del.busy === 'delete' ? 'Deleting…' : 'Delete for good'"
      danger
      :confirm-disabled="!del.usage || del.usage.blockers.length > 0 || !!busyReason(del.employee.id)"
      :secondary-label="del.employee.is_active ? (del.busy === 'deactivate' ? 'Deactivating…' : 'Deactivate instead') : undefined"
      :secondary-disabled="!!deactivateRefusal"
      :busy="!!del.busy"
      :error="del.error || (del.loadError ? `Couldn't check what this would erase, so Delete stays off (${del.loadError}). Close this and try again.` : '')"
      @confirm="confirmDelete"
      @secondary="deactivateInstead"
      @cancel="closeDelete"
    >
      <div v-if="del.usage && !del.loading" class="mt-3 space-y-3 text-sm text-gray-900">
        <div v-if="del.usage.blockers.length" class="text-red-800">
          <p class="font-medium">They can't be deleted:</p>
          <ul class="mt-1 list-disc space-y-0.5 pl-5"><li v-for="(l, i) in del.usage.blockers" :key="i">{{ line(l) }}</li></ul>
        </div>
        <template v-else>
          <div v-if="del.usage.erases.length">
            <p class="font-medium">It erases:</p>
            <ul class="mt-1 list-disc space-y-0.5 pl-5"><li v-for="(l, i) in del.usage.erases" :key="i">{{ line(l) }}</li></ul>
          </div>
          <p v-else>Nothing else is on record for them.</p>
          <div v-if="del.usage.changes.length">
            <p class="font-medium">It changes:</p>
            <ul class="mt-1 list-disc space-y-0.5 pl-5"><li v-for="(l, i) in del.usage.changes" :key="i">{{ line(l) }}</li></ul>
          </div>
        </template>
        <div v-if="del.employee.is_active" class="border-t border-gray-200 pt-3">
          <p class="font-medium">Or deactivate them</p>
          <p>Everything is kept, and you can reactivate them later.</p>
          <ul v-if="del.usage.deactivate.notes.length" class="mt-1 list-disc space-y-0.5 pl-5"><li v-for="(l, i) in del.usage.deactivate.notes" :key="i">{{ line(l) }}</li></ul>
          <div v-if="del.usage.deactivate.blockers.length" class="mt-2 text-red-800">
            <p class="font-medium">They can't be deactivated yet:</p>
            <ul class="mt-1 list-disc space-y-0.5 pl-5"><li v-for="(l, i) in del.usage.deactivate.blockers" :key="i">{{ line(l) }}</li></ul>
          </div>
        </div>
      </div>
      <p v-if="busyReason(del.employee.id)" class="mt-3 text-sm font-medium text-orange-800">{{ busyReason(del.employee.id) }}</p>
    </UiConfirmDialog>

    <!-- Leave of absence -->
    <TeamLeaveModal v-if="leaveFor" :employee="leaveFor" :start-with-form="leaveStartForm" @close="leaveFor = null" @changed="onLeaveChanged" />
  </section>
</template>

<script setup lang="ts">
import { toLocalISO, getTZISODate } from '~/utils/localDate'
import { canManageTeam } from '~/utils/roles'
import { leaveBadge, leaveDay, leaveState, leaveToShow, type LeaveDates } from '~/utils/leaveDisplay'
import { SEPARATION_REASONS, MAX_SEPARATION_NOTES, separationReasonLabel, type SeparationReason } from '~/utils/separations'

/** GET /api/employees/:id/usage (server/utils/deleteImpact.ts). */
interface ImpactLine { count: number; label: string }
interface Usage {
  name: string
  erases: ImpactLine[]
  changes: ImpactLine[]
  blockers: ImpactLine[]
  deactivate: { notes: ImpactLine[]; blockers: ImpactLine[] }
}
interface EmployeeFields {
  first_name: string
  last_name: string
  upi: string
  is_active: boolean
  /** YYYY-MM-DD, or '' when not entered (migration 036). */
  start_date: string
  is_contractor: boolean
}

const {
  employees,
  error: employeesError,
  fetchEmployees,
  getAllEmployeeTraining,
  createEmployee,
  updateEmployee,
  deleteEmployee: deleteEmployeeApi,
} = useEmployees()
const { error: jobsError, fetchJobFunctions, getGroupedJobFunctions } = useJobFunctions()
const { shifts, error: shiftsError, fetchShifts } = useSchedule()
const toast = useToast()
const uid = useId()
const { user } = useAuth()
// Supervisors and up set leaves (server/api/leaves/* refuses anyone else).
const canSetLeave = computed(() => canManageTeam(user.value))
const today = computed(() => getTZISODate(user.value?.team_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone))

const fullName = (e: { first_name: string; last_name: string }) => `${e.last_name}, ${e.first_name}`
const nameOf = (id: string) => {
  const e = employees.value.find((x) => x.id === id)
  return e ? fullName(e) : 'an employee'
}
/** A $fetch error's reason, for loads (the savers word their own failures). */
const reasonOf = (e: any): string => {
  const status = Number(e?.statusCode ?? e?.status ?? 0)
  return e?.data?.message || e?.statusMessage || (status ? `error ${status}` : "couldn't reach the server")
}
const line = (l: ImpactLine) => `${l.count.toLocaleString()} ${l.label}`
const fetchUsage = (id: string) =>
  $fetch<Usage>(`/api/employees/${id}/usage`, { params: { from: toLocalISO(new Date()) } })

// ── Savers ────────────────────────────────────────────────────────────────────

const trainingSaves = useTrainingSaves({ nameOf })

const shiftBoxes = useBoxSave<string>({
  namespace: 'employee-shift',
  label: (id) => `the shift for ${nameOf(id)}`,
  save: async (id, value) => {
    // $fetch itself, not updateEmployee: its error keeps the status, so Retry is
    // offered only where sending again could help (not for a shift deleted meanwhile).
    const saved = await $fetch<any>(`/api/employees/${id}`, { method: 'PUT', body: { shift_id: value || null } })
    // Patch just this row from the reply. A whole-list refetch per pick would land
    // on top of other rows' picks still in flight.
    employees.value = employees.value.map((e) => (e.id === id ? { ...e, ...saved } : e))
  },
})

// Every load or refetch feeds the boxes; init() leaves a box alone mid-edit or mid-save.
watch(employees, (list) => {
  for (const e of list) shiftBoxes.init(e.id, e.shift_id ?? '')
}, { immediate: true })

/**
 * Why this person can't be deleted or deactivated right now, or ''. A save still
 * out would fail under a delete; a failed one would lose its Retry / Undo with the
 * row. Inactive people have no boxes, so a failed save of theirs (deactivated from
 * another screen meanwhile) has no Retry / Undo to lose and doesn't block.
 */
const busyReason = (id: string): string => {
  const active = employees.value.find((e) => e.id === id)?.is_active !== false
  if (trainingSaves.pending(id)) {
    if (trainingSaves.stateOf(id) !== 'error') return 'Saving the training…'
    if (active) return "Their training didn't save. Open them to try again or undo."
  }
  const shift = shiftBoxes.stateOf(id)
  if (shift === 'saving') return 'Saving the shift…'
  if (shift === 'error' && active) return "Their shift didn't save. Open them to try again or undo."
  return ''
}

/** Drop what's left of a failed save for someone deleted (else the leave guard keeps warning). */
const dropSaves = (id: string) => {
  trainingSaves.forget(id)
  shiftBoxes.undo(id)
}

// ── Loading ───────────────────────────────────────────────────────────────────

const listLoading = ref(true)
const listError = ref('')
const shiftsLoadError = ref('')
const retryingShifts = ref(false)
/** This visit's training load succeeded. Until then every box stays off. */
const trainingReady = ref(false)
const trainingError = ref('')
const retryingTraining = ref(false)

/** Job functions (the columns) and everyone's training; null (and trainingError set) if either failed. */
const fetchTraining = async (): Promise<Record<string, string[]> | null> => {
  try {
    const [, map] = await Promise.all([fetchJobFunctions(), getAllEmployeeTraining({ strict: true })])
    if (jobsError.value) throw { data: { message: jobsError.value } }
    return map
  } catch (e) {
    trainingError.value = reasonOf(e)
    return null
  }
}

const takeTraining = (map: Record<string, string[]> | null) => {
  if (!map) return
  // Everyone, inactive too: someone reactivated comes back with their boxes ready.
  trainingSaves.load(map, employees.value.map((e) => e.id))
  trainingError.value = ''
  trainingReady.value = true
}

const load = async () => {
  listLoading.value = true
  const training = fetchTraining()
  await Promise.all([fetchEmployees(false), fetchShifts({ includeInactive: true }), loadLeaves()])
  // These two don't throw; each composable keeps its failure in `error`.
  listError.value = employeesError.value ?? ''
  shiftsLoadError.value = shiftsError.value ?? ''
  const map = await training
  if (!listError.value) takeTraining(map)
  listLoading.value = false
}
onMounted(load)

let catchingUp = false
watch(employees, async (list) => {
  if (!trainingReady.value || catchingUp) return
  const missing = list.filter((e) => !trainingSaves.loaded(e.id)).map((e) => e.id)
  if (!missing.length) return
  catchingUp = true
  try {
    trainingSaves.load(await getAllEmployeeTraining({ strict: true }), missing)
  } catch (e) {
    toast.error(`Couldn't load training for ${missing.length === 1 ? nameOf(missing[0]!) : `${missing.length} people`}: ${reasonOf(e)}`)
  } finally {
    catchingUp = false
  }
})

const retryTraining = async () => {
  retryingTraining.value = true
  takeTraining(await fetchTraining())
  retryingTraining.value = false
}

const retryShifts = async () => {
  retryingShifts.value = true
  await fetchShifts()
  shiftsLoadError.value = shiftsError.value ?? ''
  retryingShifts.value = false
}

// ── Shift dropdown ────────────────────────────────────────────────────────────

const activeShifts = computed(() => shifts.value.filter((s) => s.is_active))

/**
 * Per employee: a saved shift that isn't one of the choices (it was deactivated),
 * listed as a disabled option so the dropdown shows what is really saved. Without
 * it the select showed a blank, as if the person had no shift.
 */
const offListShifts = computed(() => {
  const out: Record<string, { id: string; name: string }> = {}
  if (shiftsLoadError.value) return out // nothing to name them by; the dropdowns are off
  const byId = new Map(shifts.value.map((s) => [s.id, s]))
  for (const e of employees.value) {
    const id = shiftBoxes.savedOf(e.id)
    if (!id) continue
    const s = byId.get(id)
    if (s?.is_active) continue
    out[e.id] = { id, name: s ? `${s.name} (inactive)` : 'Unknown shift' }
  }
  return out
})

/** The shift a closed line shows: what's picked, even while it's saving. */
const shiftName = (id: string) => {
  const picked = shiftBoxes.draftOf(id)
  if (!picked) return 'No shift'
  return shifts.value.find((s) => s.id === picked && s.is_active)?.name ?? offListShifts.value[id]?.name ?? '…'
}

const onShiftChange = (id: string, e: Event) => {
  shiftBoxes.setDraft(id, (e.target as HTMLSelectElement).value)
  shiftBoxes.commit(id)
}

// ── Training boxes ────────────────────────────────────────────────────────────

const gridJobs = computed(() => getGroupedJobFunctions())

/**
 * The job ids one box stands for. The Meter box is the "Meter" parent itself when
 * there is one (a single training record); otherwise it's a stand-in group for
 * every "Meter N", ticked when any of them is.
 */
const idsFor = (jf: any): string[] => (jf._isGroup ? jf._meters.map((m: any) => m.id) : [jf.id])

const isTrained = (employeeId: string, jf: any) => {
  const want = trainingSaves.want(employeeId)
  return idsFor(jf).some((id) => want.includes(id))
}

const trainingOpen = (employeeId: string) => trainingReady.value && trainingSaves.loaded(employeeId)

const onTrainingChange = (employeeId: string, jf: any, on: boolean) => trainingSaves.toggle(employeeId, idsFor(jf), on)
const trainedCount = (employeeId: string) => gridJobs.value.filter((jf: any) => isTrained(employeeId, jf)).length

// ── Search and the two lists ──────────────────────────────────────────────────

const searchQuery = ref('')
const query = computed(() => searchQuery.value.trim().toLowerCase())

/** Name either way round ("mark smith", "smith, m") or UPI ("1555", "#1555"). */
const matches = (e: any) => {
  const q = query.value
  if (!q) return true
  const upi = q.replace(/^#/, '')
  return `${e.first_name} ${e.last_name}`.toLowerCase().includes(q)
    || fullName(e).toLowerCase().includes(q)
    || (!!upi && String(e.upi ?? '').includes(upi))
}

const WORKER_FILTERS = [
  { key: '', label: 'Everyone' },
  { key: 'employee', label: 'Employees' },
  { key: 'contractor', label: 'Contractors' },
]
const workerFilter = ref('')
const hasContractors = computed(() => !!workerFilter.value || employees.value.some((e) => e.is_contractor))

// Who can do one job: with the ticks behind Change, they can't be read down the page.
const jobFilter = ref('')
const jobMatches = (e: any) => {
  const jf = jobFilter.value && gridJobs.value.find((j: any) => j.id === jobFilter.value)
  return !jf || isTrained(e.id, jf)
}
const workerMatches = (e: any) => !workerFilter.value || (workerFilter.value === 'contractor') === !!e.is_contractor

// Someone with a save out or failed stays on screen whatever the search, so the
// status and its Retry / Undo can't be filtered out of sight.
const activeShown = computed(() =>
  employees.value.filter((e) => e.is_active && ((matches(e) && workerMatches(e) && jobMatches(e)) || !!busyReason(e.id) || keptOpen(e.id)))
)
const inactiveShown = computed(() => employees.value.filter((e) => !e.is_active && matches(e) && workerMatches(e) && jobMatches(e)))
const filtering = computed(() => !!query.value || !!workerFilter.value || !!jobFilter.value)
const activeCount = computed(() => employees.value.filter((e) => e.is_active).length)

// ── Open lines ────────────────────────────────────────────────────────────────

const opened = reactive(new Set<string>())
const toggleOpen = (id: string) => { if (!opened.delete(id)) opened.add(id) }
const allOpen = computed(() => activeShown.value.every((e) => opened.has(e.id)))
const toggleAll = () => {
  const close = allOpen.value
  for (const e of activeShown.value) close ? opened.delete(e.id) : opened.add(e.id)
}
/** Unticking the very job the list is filtered by must not pull the line from under the finger. */
const keptOpen = (id: string) => !!jobFilter.value && opened.has(id) && matches(employees.value.find((e) => e.id === id) ?? {})

const inactiveOpen = ref(false)
// A search that finds inactive people opens their section — a match hidden in a
// collapsed list would read as "not found".
watch(query, (q) => { if (q && inactiveShown.value.length) inactiveOpen.value = true })

// Deactivated people move to that section at the bottom, folded shut. Below a long
// list it read as "they're gone and I can't get them back" — the header button and
// the save message both point at it now.
const inactiveCount = computed(() => employees.value.filter((e) => !e.is_active).length)
const inactiveCard = ref<HTMLElement | null>(null)
const showInactive = async () => {
  searchQuery.value = jobFilter.value = workerFilter.value = ''
  inactiveOpen.value = true
  await nextTick()
  inactiveCard.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
const deactivatedMessage = (e: { first_name: string; last_name: string }) => {
  inactiveOpen.value = true
  return `Deactivated ${fullName(e)}. They're under Inactive at the bottom of this page, where you can reactivate them.`
}

// ── Leave of absence ──────────────────────────────────────────────────────────

/** Every leave running or still to come (GET /api/leaves), for the badges. */
const leaves = ref<(LeaveDates & { id: string; employee_id: string })[]>([])
const leavesError = ref('')
const loadLeaves = async () => {
  try {
    leaves.value = await $fetch('/api/leaves')
    leavesError.value = ''
  } catch (e) {
    leavesError.value = reasonOf(e)
  }
}
/** Per person: the leave running now, else the next one. */
const leaveByEmployee = computed(() => {
  const byPerson = new Map<string, typeof leaves.value>()
  for (const l of leaves.value) byPerson.set(l.employee_id, [...(byPerson.get(l.employee_id) ?? []), l])
  const out = new Map<string, LeaveDates>()
  for (const [id, list] of byPerson) {
    const shown = leaveToShow(list, today.value)
    if (shown) out.set(id, shown)
  }
  return out
})

const leaveFor = ref<any | null>(null)
const leaveStartForm = ref(false)
const openLeave = (employee: any, startWithForm = false) => {
  leaveStartForm.value = startWithForm
  leaveFor.value = employee
}
const onLeaveChanged = async (message: string) => {
  toast.success(message)
  await loadLeaves()
}
/** From the Edit window's deactivate warning: they're going on leave, not leaving. */
const leaveInstead = () => {
  const employee = editing.value
  closeForm()
  if (employee) openLeave(employee, true)
}

// ── Reactivate ────────────────────────────────────────────────────────────────

const reactivating = reactive(new Set<string>())

const reactivate = async (employee: any) => {
  if (reactivating.has(employee.id)) return
  reactivating.add(employee.id)
  const saved = await updateEmployee(employee.id, { is_active: true }, { refetch: false })
  reactivating.delete(employee.id)
  // Someone who left and came back keeps that history (server/utils/separations.ts).
  if (saved) toast.success(`Reactivated ${fullName(saved)}${employee.left_on ? '. If they were hired again, set their new first day in Edit details.' : ''}`)
  else toast.error(`Couldn't reactivate ${fullName(employee)}: ${employeesError.value || 'unknown error'}`)
}

// ── Add / Edit window ─────────────────────────────────────────────────────────

const NAME_MAX = 100
const blankFields = (): EmployeeFields => ({
  first_name: '', last_name: '', upi: '', is_active: true, start_date: '', is_contractor: false,
})

const formOpen = ref(false)
const editing = ref<any | null>(null)
const form = reactive<EmployeeFields>(blankFields())
/** The fields as the window opened with them: an edit sends only what differs. */
const before = ref<EmployeeFields>(blankFields())
const formSaving = ref(false)
const formError = ref('')
const formUsage = reactive({ loading: false, notes: [] as string[], blockers: [] as string[], error: '' })
let formUsageSeq = 0
/** Unticking Active: their last day and why (sent as `separation`). */
const leaving = reactive({ last_day: '', reason: '' as SeparationReason | '', notes: '' })
/** Unticking Contractor on a contractor: the day they became an employee. */
const convertedOn = ref('')

const openForm = (employee: any | null) => {
  const fields: EmployeeFields = employee
    ? {
        first_name: employee.first_name,
        last_name: employee.last_name,
        upi: employee.upi ?? '',
        is_active: employee.is_active,
        start_date: employee.start_date ?? '',
        is_contractor: !!employee.is_contractor,
      }
    : blankFields()
  editing.value = employee
  Object.assign(form, fields)
  before.value = { ...fields }
  formError.value = ''
  formUsageSeq++
  Object.assign(formUsage, { loading: false, notes: [], blockers: [], error: '' })
  Object.assign(leaving, { last_day: today.value, reason: '', notes: '' })
  convertedOn.value = today.value
  formOpen.value = true
}

const closeForm = () => {
  if (formSaving.value) return
  formOpen.value = false
  formUsageSeq++ // a usage reply still out has nowhere to go
}

/** Editing someone active, with the Active box now unticked. */
const deactivating = computed(() => !!editing.value && before.value.is_active && !form.is_active)
/** Editing a contractor, with the Contractor box now unticked. */
const converting = computed(() => !!editing.value && before.value.is_contractor && !form.is_contractor)

// Unticking Active shows what deactivating leaves behind before Save, not after.
watch(deactivating, async (now) => {
  const mine = ++formUsageSeq
  Object.assign(formUsage, { loading: now, notes: [], blockers: [], error: '' })
  if (!now) return
  try {
    const usage = await fetchUsage(editing.value.id)
    if (mine !== formUsageSeq) return
    formUsage.notes = usage.deactivate.notes.map(line)
    formUsage.blockers = usage.deactivate.blockers.map(line)
  } catch (e) {
    if (mine === formUsageSeq) formUsage.error = reasonOf(e)
  } finally {
    if (mine === formUsageSeq) formUsage.loading = false
  }
})

const canSubmit = computed(() => {
  if (formSaving.value) return false
  if (!deactivating.value) return true
  return !formUsage.loading && !formUsage.blockers.length && !busyReason(editing.value.id) && !!leaving.reason && !!leaving.last_day
})

const validationError = (first: string, last: string, upi: string): string => {
  if (!first || !last) return 'First and last name are both required.'
  if (first.length > NAME_MAX || last.length > NAME_MAX) return `Names can be at most ${NAME_MAX} characters.`
  if (upi && !/^\d{1,20}$/.test(upi)) return 'UPI must be numbers only (up to 20 digits), or left blank.'
  return ''
}

const submitForm = async () => {
  if (!canSubmit.value) return // Enter in a field submits even when the button is off
  const first = form.first_name.trim()
  const last = form.last_name.trim()
  const upi = form.upi.trim()
  formError.value = validationError(first, last, upi)
  if (formError.value) return

  const target = editing.value
  let body: Record<string, unknown> = {
    first_name: first, last_name: last, upi, is_active: form.is_active,
    start_date: form.start_date || null, is_contractor: form.is_contractor,
  }
  if (target) {
    // Only what changed in this window: an untouched Active box (or name) must not
    // overwrite a change someone else saved after it opened.
    const was = before.value
    body = {}
    if (form.first_name !== was.first_name) body.first_name = first
    if (form.last_name !== was.last_name) body.last_name = last
    if (form.upi !== was.upi) body.upi = upi
    if (form.start_date !== was.start_date) body.start_date = form.start_date || null
    if (form.is_contractor !== was.is_contractor) {
      body.is_contractor = form.is_contractor
      if (converting.value) body.became_employee_on = convertedOn.value || null
    }
    if (form.is_active !== was.is_active) body.is_active = form.is_active
    if (deactivating.value) body.separation = { ...leaving }
    if (!Object.keys(body).length) {
      closeForm()
      return
    }
  }

  formSaving.value = true
  // Both refetch the list themselves (in name order, inactive included).
  const saved: any = target ? await updateEmployee(target.id, body) : await createEmployee(body)
  formSaving.value = false
  if (!saved) {
    // The server's reason (a UPI already used by "Hang, Allen (inactive)", say) stays
    // in the window with what was typed.
    formError.value = employeesError.value || "Couldn't save the employee"
    return
  }
  // Someone new has no training: a known-empty baseline makes their boxes usable now.
  if (!target) trainingSaves.load({ [saved.id]: [] }, [saved.id])
  closeForm()
  toast.success(body.is_active === false && target ? deactivatedMessage(saved) : `${target ? 'Saved' : 'Added'} ${fullName(saved)}`)
}

// ── Delete / deactivate ───────────────────────────────────────────────────────

const del = reactive({
  employee: null as any,
  usage: null as Usage | null,
  loading: false,
  loadError: '',
  busy: '' as '' | 'delete' | 'deactivate',
  error: '',
})
let delSeq = 0

const openDelete = async (employee: any) => {
  const mine = ++delSeq
  Object.assign(del, { employee, usage: null, loading: true, loadError: '', busy: '', error: '' })
  try {
    const usage = await fetchUsage(employee.id)
    if (mine === delSeq) del.usage = usage
  } catch (e) {
    if (mine === delSeq) del.loadError = reasonOf(e)
  } finally {
    if (mine === delSeq) del.loading = false
  }
}

const closeDelete = () => {
  if (del.busy) return
  delSeq++
  del.employee = null
}

/** Why "Deactivate instead" is off, or ''. */
const deactivateRefusal = computed(() => {
  if (!del.employee) return ''
  const blockers = del.usage?.deactivate.blockers ?? []
  return busyReason(del.employee.id) || (blockers.length ? `Can't deactivate: ${blockers.map(line).join('; ')}` : '')
})

const confirmDelete = async () => {
  const employee = del.employee
  if (!employee || del.busy || !del.usage || del.usage.blockers.length || busyReason(employee.id)) return
  del.busy = 'delete'
  del.error = ''
  const ok = await deleteEmployeeApi(employee.id)
  del.busy = ''
  if (!ok) {
    del.error = employeesError.value || "Couldn't delete the employee"
    return
  }
  dropSaves(employee.id)
  del.employee = null
  toast.success(`Deleted ${fullName(employee)}`)
}

/** Deactivating asks for their last day and why, so it goes through the Edit window. */
const deactivateInstead = () => {
  const employee = del.employee
  if (!employee || del.busy || deactivateRefusal.value) return
  closeDelete()
  openForm(employee)
  form.is_active = false
}
</script>
