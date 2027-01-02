<!--
  Ask for time off or a schedule change, or look up what happened to a request. Opened from
  the PTO calendar and from the wall board, where staff fill it in themselves with a finger: so it
  never talks about "them". What's missing is said in words on Send (novalidate), and a clock offers
  quarter hours though any time can be typed.
-->
<template>
  <UiModal title="Time off or schedule change" size="wide" :busy="submitting || loggingIn" @close="emit('close')">
    <!-- Two jobs: submit a request, or check what happened to one. -->
    <UiSegments class="mb-4" label="What to do" :options="MODES" :model-value="mode" @update:model-value="setMode" />

    <!-- Inline sign-in (when not signed in) -->
    <form v-if="needsLogin" id="request-sign-in" class="space-y-3" @submit.prevent="handleLogin">
      <p class="text-sm text-gray-700">Sign in to send a request.</p>
      <div>
        <label for="request-email" class="field-label">Email</label>
        <input id="request-email" v-model="loginEmail" type="email" required autocomplete="username" class="field" />
      </div>
      <div>
        <label for="request-password" class="field-label">Password</label>
        <input id="request-password" v-model="loginPassword" type="password" required autocomplete="current-password" class="field" />
      </div>
      <p v-if="loginError" role="alert" class="form-error">{{ loginError }}</p>
    </form>

    <!-- Check my requests. The UPI is a soft gate, enforced by the lookup
         endpoint (team-scoped, rate-limited), not by anything in here. -->
    <div v-else-if="mode === 'lookup'" class="space-y-4">
      <form @submit.prevent="doLookup">
        <label for="request-upi" class="field-label">Your UPI</label>
        <div class="flex gap-2">
          <input id="request-upi" v-model="lookupUpi" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" class="field flex-1" />
          <button type="submit" :disabled="lookupLoading || !lookupUpi.trim()" class="btn-main">{{ lookupLoading ? 'Looking…' : 'Find' }}</button>
        </div>
      </form>
      <p v-if="lookupError" role="alert" class="form-error">{{ lookupError }}</p>

      <div v-if="lookupResult">
        <div class="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
          <p class="text-sm text-gray-900">
            <b>{{ lookupResult.employee.name }}</b>
            <span class="text-gray-600">: upcoming, and the last {{ lookupResult.lookbackDays }} days</span>
          </p>
          <button type="button" class="link text-sm" @click="clearLookup">Not you?</button>
        </div>
        <p v-if="!lookupResult.requests.length" class="panel py-6 text-center text-sm text-gray-600">
          No requests in the last {{ lookupResult.lookbackDays }} days.
        </p>
        <ul v-else class="panel divide-y divide-gray-200">
          <li v-for="r in lookupResult.requests" :key="r.id" class="flex items-start justify-between gap-3 px-3 py-2.5">
            <div class="min-w-0 text-sm">
              <div class="font-medium text-gray-900">{{ formatLongDate(r.request_date) }}</div>
              <div class="text-gray-700">
                {{ requestTypeLabel(r.request_type) }}<span v-if="requestTimeLabel(r)" class="text-gray-600"> · {{ requestTimeLabel(r) }}</span>
              </div>
              <div v-if="r.is_protected_sick" class="text-[13px] text-blue-800">Protected sick time</div>
              <div v-if="r.status === 'rejected' && r.rejection_reason" class="text-[13px] text-red-800">{{ r.rejection_reason }}</div>
            </div>
            <UiBadge :tone="r.status === 'approved' ? 'good' : r.status === 'rejected' ? 'bad' : 'act'">{{ r.status === 'approved' ? 'Approved' : r.status === 'rejected' ? 'Not approved' : r.status }}</UiBadge>
          </li>
        </ul>
      </div>
    </div>

    <!-- After a date range was sent: what happened to each day -->
    <div v-else-if="submitResultsMulti.length" role="status">
      <p class="mb-3 text-sm text-gray-900"><b>{{ multiApprovedCount }} approved</b>, {{ submitResultsMulti.length - multiApprovedCount }} not approved.</p>
      <ul class="panel divide-y divide-gray-200">
        <li v-for="(r, i) in submitResultsMulti" :key="i" class="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
          <span class="min-w-0">
            <span class="block font-medium text-gray-900">{{ formatLongDate(r.date) }}</span>
            <span v-if="r.reason" class="block text-[13px] text-gray-600">{{ r.reason }}</span>
          </span>
          <UiBadge :tone="r.status === 'approved' ? 'good' : 'bad'">{{ r.status === 'approved' ? 'Approved' : r.status === 'error' ? 'Not sent' : 'Not approved' }}</UiBadge>
        </li>
      </ul>
    </div>

    <!-- After one day was sent -->
    <div v-else-if="submitResult" role="status">
      <ScheduleRequestsRequestResultBanner
        :status="submitResult.status"
        :rule-results="submitResult.ruleResults"
        :rejection-reason="submitResult.request.rejection_reason"
      />
      <p v-if="submitError" role="alert" class="form-error mt-3">{{ submitError }}</p>
    </div>

    <form v-else id="request-form" novalidate class="space-y-4" @submit.prevent="handleSubmit">
      <!-- The week's days, and the hours left on each -->
      <div v-if="weekAvailability.length > 0" class="rounded-lg border border-gray-200 bg-gray-50 p-3">
        <div class="mb-2 flex items-center justify-between gap-2">
          <h3 class="text-sm font-semibold text-gray-900">Hours left</h3>
          <!-- Pressed on the wall iPad: both arrows are finger-sized (the .btn classes). -->
          <div class="flex items-center gap-2">
            <button type="button" class="btn-line !px-3" aria-label="Previous week" @click="weekOffset--">←</button>
            <span class="text-center text-[13px] font-medium text-gray-700 tabular-nums">{{ weekLabel }}</span>
            <button type="button" class="btn-line !px-3" aria-label="Next week" @click="weekOffset++">→</button>
          </div>
        </div>
        <div class="grid gap-1.5" :style="{ gridTemplateColumns: `repeat(${weekAvailability.length || 5}, minmax(0, 1fr))` }">
          <button
            v-for="day in weekAvailability"
            :key="day.date"
            type="button"
            :disabled="!mayPick(day)"
            :aria-pressed="form.request_date === day.date"
            :aria-label="`${formatLongDate(day.date)}: ${dayNote(day)}`"
            class="min-w-0 rounded-md border px-0.5 py-2 text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-not-allowed"
            :class="form.request_date === day.date ? 'border-blue-600 bg-blue-50' : mayPick(day) ? 'border-gray-300 bg-white hover:bg-gray-100' : 'border-gray-200 bg-gray-100'"
            @click="form.request_date = day.date"
          >
            <span class="block text-xs" :class="day.isToday ? 'font-semibold text-blue-700' : 'text-gray-600'">{{ day.isToday ? 'Today' : day.dayName }}</span>
            <span class="block text-base font-semibold leading-tight" :class="day.eligible ? 'text-gray-900' : 'text-gray-600'">{{ day.dayNum }}</span>
            <span class="mt-1 block text-xs font-medium" :class="day.isBlocked ? 'text-red-800' : !day.eligible ? 'text-gray-600' : day.remaining >= day.cap ? 'text-green-800' : day.remaining > 0 ? 'text-orange-900' : 'text-red-800'">{{ dayNote(day) }}</span>
          </button>
        </div>
      </div>
      <p v-if="availabilityError" role="status" class="text-[13px] text-gray-600">{{ availabilityError }}</p>

      <div class="grid gap-4 sm:grid-cols-2">
        <div>
          <label for="request-person" class="field-label">Staff member</label>
          <select id="request-person" v-model="form.employee_id" required class="field">
            <option value="">{{ onBoard ? 'Select your name' : 'Select a name' }}</option>
            <option v-for="emp in employees" :key="emp.id" :value="emp.id">{{ emp.last_name }}, {{ emp.first_name }}</option>
          </select>
        </div>
        <div>
          <label for="request-type" class="field-label">Request type</label>
          <select id="request-type" v-model="form.request_type" required class="field">
            <option value="">Select one</option>
            <option value="leave_early">Leave early</option>
            <option value="leave_on_time">Leave on time</option>
            <option value="arrive_late">Arrive late</option>
            <option value="pto_full_day">Full day off</option>
            <option value="pto_partial">Part of a day off</option>
            <option value="shift_swap">Shift change</option>
          </select>
        </div>
        <div>
          <label for="request-date" class="field-label">{{ form.request_type === 'pto_full_day' ? 'First day' : 'Date' }}</label>
          <input id="request-date" v-model="form.request_date" type="date" required class="field" />
        </div>
        <!-- Full day off: an end date makes it a range -->
        <div v-if="form.request_type === 'pto_full_day'">
          <label for="request-end" class="field-label">Last day (if more than one)</label>
          <input id="request-end" v-model="form.end_date" type="date" :min="form.request_date" class="field" />
        </div>
        <div v-if="form.request_type === 'leave_early' || form.request_type === 'arrive_late'">
          <label for="request-time" class="field-label">{{ form.request_type === 'leave_early' ? 'Leave at' : 'Arrive at' }}</label>
          <input id="request-time" v-model="form.start_time" type="time" step="900" required class="field" />
        </div>
        <template v-if="form.request_type === 'pto_partial'">
          <div>
            <label for="request-from" class="field-label">Off from</label>
            <input id="request-from" v-model="form.start_time" type="time" step="900" required class="field" />
          </div>
          <div>
            <label for="request-to" class="field-label">Until</label>
            <input id="request-to" v-model="form.end_time" type="time" step="900" required class="field" />
          </div>
        </template>
        <template v-if="form.request_type === 'shift_swap'">
          <div>
            <label for="request-shift-now" class="field-label">Current shift</label>
            <select id="request-shift-now" v-model="form.original_shift_id" required class="field">
              <option value="">Select a shift</option>
              <option v-for="s in shifts" :key="s.id" :value="s.id">{{ s.name }} ({{ clock(s.start_time) }} to {{ clock(s.end_time) }})</option>
            </select>
          </div>
          <div>
            <label for="request-shift-new" class="field-label">New shift</label>
            <select id="request-shift-new" v-model="form.requested_shift_id" required class="field">
              <option value="">Select a shift</option>
              <option v-for="s in shifts" :key="s.id" :value="s.id" :disabled="s.id === form.original_shift_id">{{ s.name }} ({{ clock(s.start_time) }} to {{ clock(s.end_time) }})</option>
            </select>
          </div>
        </template>
      </div>

      <p v-if="closedDateMessage" role="status" class="rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900">{{ closedDateMessage }}</p>
      <p v-if="selectedDateBlock" role="status" class="form-error">
        <strong>That date is blocked.</strong> {{ mayOverride ? 'You can approve it anyway after you send it.' : 'A request for it will be refused.' }}
        <span v-if="selectedDateBlock.reason">Reason: {{ selectedDateBlock.reason }}</span>
      </p>
      <p v-if="form.request_type === 'pto_full_day' && form.end_date > form.request_date" class="text-[13px] text-gray-600">
        Each day is approved or refused on its own. {{ skippedDaysNote }}
      </p>
      <p v-if="form.request_type === 'leave_on_time'" class="text-[13px] text-gray-600">Going home when the shift ends, with no overtime. The hours stay the same.</p>

      <!-- Protected sick time (migration 037): time off, and only once the name picked is
           an employee's: a contractor isn't offered it. Planned when asked for before the day; the wall board
           shows it as plain time off. -->
      <UiCheck
        v-if="offerSickTime"
        v-model="form.is_protected_sick"
        label="Use protected sick time"
        hint="Asked for before the day, it counts as planned. Your supervisor sees it; the wall board just shows you as off."
      />

      <div>
        <label for="request-notes" class="field-label">Note (optional)</label>
        <textarea id="request-notes" v-model="form.notes" rows="2" class="field"></textarea>
      </div>

      <p v-if="submitError" role="alert" class="form-error">{{ submitError }}</p>
    </form>

    <template #footer>
      <template v-if="needsLogin">
        <button type="button" class="btn-line" :disabled="loggingIn" @click="emit('close')">Cancel</button>
        <button type="submit" form="request-sign-in" class="btn-main" :disabled="loggingIn">{{ loggingIn ? 'Signing in…' : 'Sign in' }}</button>
      </template>
      <button v-else-if="mode === 'lookup'" type="button" class="btn-line" @click="emit('close')">Close</button>
      <template v-else-if="submitResult || submitResultsMulti.length">
        <button type="button" class="btn-line" :disabled="submitting" @click="resetForm">Another request</button>
        <button v-if="submitResult?.status === 'rejected' && mayOverride" type="button" class="btn-line" :disabled="submitting" @click="approveAnyway">{{ submitting ? 'Approving…' : 'Approve anyway' }}</button>
        <button type="button" class="btn-main" :disabled="submitting" @click="emit('close')">Done</button>
      </template>
      <template v-else>
        <button type="button" class="btn-line" :disabled="submitting" @click="emit('close')">Cancel</button>
        <button type="submit" form="request-form" class="btn-main" :disabled="submitting || checkingRange || !!closedDateMessage">{{ checkingRange ? 'Checking…' : submitting ? 'Sending…' : 'Send request' }}</button>
      </template>
    </template>
  </UiModal>

  <!-- Some days in the range can't be approved. Nothing has been sent: the person chooses. -->
  <UiModal v-if="rangePreview" title="Some days aren't available" size="lg" layer="top" @close="cancelRange">
    <p class="mb-4 text-sm text-gray-700">
      {{ availableDates.length ? `${availableDates.length} of ${rangePreview.results.length} days can be approved.` : `None of the ${rangePreview.results.length} days can be approved.` }}
      Nothing has been sent yet.
    </p>
    <h4 class="mb-1.5 text-sm font-semibold text-gray-900">Not available ({{ unavailableRows.length }})</h4>
    <ul class="panel mb-4 divide-y divide-gray-200">
      <li v-for="row in unavailableRows" :key="row.date" class="px-3 py-2 text-sm">
        <span class="font-medium text-gray-900">{{ formatLongDate(row.date) }}</span>
        <span class="block text-[13px] text-red-800">{{ row.rejectionReason || 'Not available' }}</span>
      </li>
    </ul>
    <template v-if="availableDates.length">
      <h4 class="mb-1.5 text-sm font-semibold text-gray-900">Will be requested ({{ availableDates.length }})</h4>
      <p class="text-sm text-gray-900">{{ availableDates.map(formatLongDate).join('; ') }}</p>
    </template>
    <template #footer>
      <button type="button" class="btn-line" @click="cancelRange">Back</button>
      <!-- Supervisors and above: the days only the limits refuse, too. -->
      <button v-if="mayOverride && overridableDates.length" type="button" class="btn-line" :disabled="submitting" @click="approveRangeAnyway">
        Approve {{ availableDates.length + overridableDates.length === 1 ? 'that day' : `${availableDates.length + overridableDates.length === rangePreview.results.length ? 'all ' : ''}${availableDates.length + overridableDates.length} days` }} anyway
      </button>
      <button v-if="availableDates.length" type="button" class="btn-main" :disabled="submitting" @click="confirmAvailableOnly">
        Send {{ availableDates.length }} day{{ availableDates.length === 1 ? '' : 's' }}
      </button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import { addDays, toLocalISO } from '~/utils/localDate'
import { formatTimeOfDay, ptoTimeToMinutes } from '~/utils/ptoDisplay'
import { isWorkingDay, closedDayMessage, type WeekendKey } from '~/utils/requestRuleSettings'
import type { SubmitResult } from '~/composables/useScheduleRequests'
import { canManageTeam } from '~/utils/roles'
import { requestTypeLabel, requestTimeLabel, TIME_OFF_REQUEST_TYPES } from '~/utils/requestDisplay'

// --- New request / Check my requests -----------------------------------------
const MODES = [
  { key: 'new', label: 'New request' },
  { key: 'lookup', label: 'Check my requests' },
]
type Mode = 'new' | 'lookup'
const mode = ref<Mode>('new')

const lookupUpi = ref('')
const lookupLoading = ref(false)
const lookupError = ref('')
const lookupResult = ref<{ employee: { name: string }; lookbackDays: number; requests: any[] } | null>(null)

// The kiosk is a shared screen: leaving the tab forgets whose requests were up.
const clearLookup = () => { lookupResult.value = null; lookupError.value = ''; lookupUpi.value = '' }
const setMode = (m: string) => { if (m !== mode.value) clearLookup(); mode.value = m as Mode }

const doLookup = async () => {
  const upi = lookupUpi.value.trim()
  if (!upi) return
  lookupLoading.value = true
  lookupError.value = ''
  lookupResult.value = null
  try {
    lookupResult.value = await $fetch<any>('/api/schedule-requests/lookup', { method: 'POST', body: { upi } })
  } catch (e: any) {
    lookupError.value = e.data?.message || e.message || 'Could not look that up'
  } finally {
    lookupLoading.value = false
  }
}

const props = defineProps<{
  preselectedEmployeeId?: string | null
}>()

const emit = defineEmits<{
  close: []
  submitted: [result: SubmitResult]
}>()

const { submitRequest, overrideRequest } = useScheduleRequests()

const { user, login: authLogin, fetchCurrentUser } = useAuth()
const route = useRoute()

/** The wall board, where the person asking is the one pressing. */
const onBoard = computed(() => route.path === '/display')
/** Supervisors and above may go over the limits; never on the wall board, whoever is signed in there. */
const mayOverride = computed(() => canManageTeam(user.value) && !onBoard.value)
/** A day in the week strip that can be clicked: open for requests, or refused only by a limit this person may go over. */
const mayPick = (day: any) => day.eligible || (mayOverride.value && day.open !== false && !day.isPast)

const employees = ref<any[]>([])
const shifts = ref<any[]>([])
const submitting = ref(false)
const submitError = ref<string | null>(null)
const submitResult = ref<SubmitResult | null>(null)
const needsLogin = ref(false)
const loginEmail = ref('')
const loginPassword = ref('')
const loginError = ref('')
const loggingIn = ref(false)

// Weekly availability. The per-day numbers come straight from /api/pto/availability,
// which shares its cap lookup and hours math with the auto-approval rule — do NOT
// recompute them here, that divergence is exactly what used to make this strip lie.
const availabilityDays = ref<any[]>([])
const availabilityError = ref('')
const weekBlockedDates = ref<any[]>([])
const weekOffset = ref(0)

// Weekend days this site works, from the availability answer (none until it loads,
// which is the default: sites are Mon–Fri).
const openWeekend = ref<WeekendKey[]>([])
/** The next day the site works after today. Used to be simply tomorrow: on a Friday, a closed Saturday. */
const nextWorkingDay = (open: readonly WeekendKey[]): string => {
  let d = addDays(new Date(), 1)
  while (!isWorkingDay(toLocalISO(d), open)) d = addDays(d, 1)
  return toLocalISO(d)
}

const form = ref({
  employee_id: props.preselectedEmployeeId || '',
  request_type: '',
  request_date: nextWorkingDay(openWeekend.value),
  end_date: '', // optional: full-day multi-day range end (inclusive)
  start_time: '',
  end_time: '',
  original_shift_id: '',
  requested_shift_id: '',
  notes: '',
  is_protected_sick: false,
})
/** Time off (not a shift change or leave on time): the type that can be protected sick time. */
const isTimeOff = computed(() => TIME_OFF_REQUEST_TYPES.includes(form.value.request_type))
/** Protected sick time is for employees: nobody picked yet, or a contractor, and it isn't offered (the server refuses it too). */
const person = computed(() => employees.value.find((e) => e.id === form.value.employee_id))
const offerSickTime = computed(() => isTimeOff.value && !!person.value && !person.value.is_contractor)

// Multi-day (date-range) submit results, one entry per day.
const submitResultsMulti = ref<{ date: string; status: string; reason: string | null }[]>([])
const multiApprovedCount = computed(() => submitResultsMulti.value.filter((r) => r.status === 'approved').length)

// Dry-run of a date range, held while the user decides what to do about the days
// that would be refused. Nothing has been submitted while this is set.
interface RangePreviewRow {
  date: string
  status: string
  rejectionReason: string | null
  requestedHours: number
  cap: number
  usedHours: number
  /** Refused only by the limits: a Supervisor or above may approve it anyway. */
  overridable: boolean
}
interface RangePreview {
  results: RangePreviewRow[]
  approvedCount: number
  rejectedCount: number
}
const rangePreview = ref<RangePreview | null>(null)
const checkingRange = ref(false)

const availableDates = computed(() =>
  (rangePreview.value?.results ?? []).filter((r) => r.status === 'approved').map((r) => r.date)
)
const unavailableRows = computed(() =>
  (rangePreview.value?.results ?? []).filter((r) => r.status !== 'approved')
)

// Week helpers
const getMonday = (d: Date): Date => {
  const date = new Date(d)
  const day = date.getDay()
  const diff = day === 0 ? -6 : 1 - day
  date.setDate(date.getDate() + diff)
  return date
}

const selectedWeekMonday = computed(() => {
  const d = form.value.request_date ? new Date(form.value.request_date + 'T00:00:00') : new Date()
  const mon = getMonday(d)
  mon.setDate(mon.getDate() + weekOffset.value * 7)
  return mon
})

const weekLabel = computed(() => {
  const mon = selectedWeekMonday.value
  const sun = new Date(mon)
  sun.setDate(mon.getDate() + 6)
  const short = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${short(mon)} to ${short(sun)}`
})

// "2026-08-03" -> "Mon, Aug 3" for the range confirmation dialog.
const formatLongDate = (dateStr: string): string => {
  const [y, m, d] = dateStr.split('-').map(Number)
  if (!y || !m || !d) return dateStr
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
  })
}

const clock = (t: string) => formatTimeOfDay(ptoTimeToMinutes(t) ?? 0)

/** One or two words under a day in the week strip. */
const dayNote = (day: any): string =>
  day.isBlocked ? 'Blocked' : !day.eligible ? (day.isPast ? 'Past' : 'Too soon') : `${day.remaining}h left`

// Banner shown when selected date is in the blocked list (drives auto-rejection)
const selectedDateBlock = computed(() => {
  if (!form.value.request_date) return null
  return weekBlockedDates.value.find((b) => {
    const bd = b.blocked_date?.split('T')[0] ?? b.blocked_date
    return bd === form.value.request_date
  }) || null
})

// Presentation only — every number here is computed server-side by the same code
// that runs the approval rule. This just adds the day labels.
//
// Only the site's working days: Mon–Fri, plus a weekend day only if the team's
// Request rules open it (open_weekend_days). A day the site doesn't work has no
// limit to show — a request for it alone is refused, and a range skips it.
const weekAvailability = computed(() => {
  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  return availabilityDays.value
    .map((day, i) => ({
      ...day,
      dayName: dayNames[i] ?? '',
      dayNum: Number(day.date.split('-')[2]),
      weekdayIndex: i,
    }))
    .filter((day) => day.open !== false)
})

/** Set when the date picked, on its own, is a day the site doesn't work. */
const closedDateMessage = computed(() => {
  const d = form.value.request_date
  if (!d || (form.value.request_type === 'pto_full_day' && form.value.end_date > d)) return null
  return isWorkingDay(d, openWeekend.value) ? null : closedDayMessage(d)
})
/** "Saturdays and Sundays are skipped …" when a range covers a day the site doesn't work. */
const skippedDaysNote = computed(() => {
  if (form.value.request_type !== 'pto_full_day' || !form.value.end_date || form.value.end_date <= form.value.request_date) return ''
  const closed = (['sat', 'sun'] as const).filter((k) => !openWeekend.value.includes(k)).map((k) => (k === 'sat' ? 'Saturdays' : 'Sundays'))
  return closed.length ? `${closed.join(' and ')} are skipped: this site doesn't work them.` : ''
})

// Clear type-specific fields when type changes
watch(() => form.value.request_type, () => {
  form.value.start_time = ''
  form.value.end_time = ''
  form.value.original_shift_id = ''
  form.value.requested_shift_id = ''
  form.value.end_date = ''
})

// Reload availability when the selected week changes. Compared as text: every new Date
// object counts as a change, even for the same week.
watch(() => toLocalISO(selectedWeekMonday.value), () => {
  loadWeekAvailability()
})

// The cap is team-wide, so switching employee can switch which team's budget applies.
watch(() => form.value.employee_id, () => {
  // Ticked for one person, it must not go along to the next.
  form.value.is_protected_sick = false
  loadWeekAvailability()
})

// The week shown follows the date. At once (sync), before the watcher above looks: in between,
// the new date plus the old offset is a week nobody asked for.
watch(() => form.value.request_date, () => {
  weekOffset.value = 0
}, { flush: 'sync' })

// Build the inclusive list of dates to submit. Only full-day requests support a
// multi-day range; every other type is a single day.
const datesToSubmit = (): string[] => {
  const start = form.value.request_date
  const end = form.value.end_date
  if (form.value.request_type !== 'pto_full_day' || !end || end <= start) return [start]
  const out: string[] = []
  const [sy, sm, sd] = start.split('-').map(Number)
  const [ey, em, ed] = end.split('-').map(Number)
  const cur = new Date(sy, sm - 1, sd)
  const last = new Date(ey, em - 1, ed)
  while (cur <= last) {
    const ymd = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`
    // A day the site doesn't work isn't asked for (it used to be charged a full shift).
    if (isWorkingDay(ymd, openWeekend.value)) out.push(ymd)
    cur.setDate(cur.getDate() + 1)
  }
  return out
}

const buildBody = (date: string, override = false) => ({
  override: override || undefined,
  employee_id: form.value.employee_id,
  request_type: form.value.request_type,
  request_date: date,
  start_time: form.value.start_time || null,
  end_time: form.value.end_time || null,
  original_shift_id: form.value.original_shift_id || null,
  requested_shift_id: form.value.requested_shift_id || null,
  notes: form.value.notes || null,
  is_protected_sick: offerSickTime.value && form.value.is_protected_sick,
})

// Actually submit a list of dates, one request per day.
const runSubmit = async (dates: string[], override = false) => {
  submitting.value = true
  try {
    if (dates.length === 1) {
      const result = await submitRequest(buildBody(dates[0], override))
      submitResult.value = result
      emit('submitted', result)
      return
    }

    const results: { date: string; status: string; reason: string | null }[] = []
    let last = null
    for (const d of dates) {
      try {
        const r = await submitRequest(buildBody(d, override))
        results.push({ date: d, status: r.status, reason: r.request.rejection_reason })
        last = r
      } catch (e: any) {
        results.push({ date: d, status: 'error', reason: e.data?.message || e.message || 'Failed' })
      }
    }
    submitResultsMulti.value = results
    if (last) emit('submitted', last)
  } catch (e: any) {
    submitError.value = e.data?.message || e.message || 'Failed to submit request'
  } finally {
    submitting.value = false
  }
}

/** What's still empty: [the box, what to say]. */
const missing = computed((): [string, string] | null => {
  const f = form.value
  if (!f.employee_id) return ['request-person', onBoard.value ? 'Select your name.' : 'Select a name.']
  if (!f.request_type) return ['request-type', 'Select a request type.']
  if (!f.request_date) return ['request-date', 'Pick a date.']
  if (f.request_type === 'leave_early' && !f.start_time) return ['request-time', 'Enter the time to leave.']
  if (f.request_type === 'arrive_late' && !f.start_time) return ['request-time', 'Enter the time to arrive.']
  if (f.request_type === 'pto_partial' && !f.start_time) return ['request-from', 'Enter both times.']
  if (f.request_type === 'pto_partial' && !f.end_time) return ['request-to', 'Enter both times.']
  if (f.request_type === 'shift_swap' && !f.original_shift_id) return ['request-shift-now', 'Select the current shift.']
  if (f.request_type === 'shift_swap' && !f.requested_shift_id) return ['request-shift-new', 'Select the new shift.']
  return null
})

const handleSubmit = async () => {
  submitError.value = null
  if (missing.value) {
    submitError.value = missing.value[1]
    document.getElementById(missing.value[0])?.focus()
    return
  }

  if (form.value.request_type === 'pto_full_day' && form.value.end_date && form.value.end_date < form.value.request_date) {
    submitError.value = 'End date must be on or after the start date'
    return
  }

  const dates = datesToSubmit()
  if (!dates.length) {
    submitError.value = "That range has no working days at this site, so there's nothing to ask for."
    return
  }

  // Single day: submit straight away — the result banner already explains a rejection.
  if (dates.length === 1) {
    await runSubmit(dates)
    return
  }

  // Multi-day range: dry-run every day FIRST so the user can decide what to do about
  // the unavailable ones, rather than finding out after the good days are committed.
  checkingRange.value = true
  try {
    const preview = await $fetch<RangePreview>('/api/schedule-requests/preview', {
      method: 'POST',
      body: {
        employee_id: form.value.employee_id,
        request_type: form.value.request_type,
        dates,
        start_time: form.value.start_time || null,
        end_time: form.value.end_time || null,
        is_protected_sick: offerSickTime.value && form.value.is_protected_sick,
      },
    })

    if (preview.rejectedCount > 0) {
      rangePreview.value = preview
      return // wait for the user's choice in the confirmation dialog
    }
    await runSubmit(dates)
  } catch (e: any) {
    // Preview failed (offline, server error) — don't silently commit a partial range.
    submitError.value = e.data?.message || e.message || 'Could not check availability for this range'
  } finally {
    checkingRange.value = false
  }
}

// --- Range confirmation dialog -------------------------------------------------
const confirmAvailableOnly = async () => {
  const dates = availableDates.value
  rangePreview.value = null
  if (dates.length) await runSubmit(dates)
}

/** The days the limits refuse and nothing else: not a day already off, a leave, or one the site doesn't work. */
const overridableDates = computed(() => (rangePreview.value?.results ?? []).filter((r) => r.overridable).map((r) => r.date))
const approveRangeAnyway = async () => {
  const dates = [...availableDates.value, ...overridableDates.value].sort()
  rangePreview.value = null
  await runSubmit(dates, true)
}

/** One day that was just refused: approve that same request. */
const approveAnyway = async () => {
  const refused = submitResult.value
  if (!refused) return
  submitting.value = true
  submitError.value = null
  try {
    const request = await overrideRequest(refused.request.id, { status: 'approved' })
    submitResult.value = { ...refused, request, status: 'approved' }
    emit('submitted', submitResult.value)
  } catch (e: any) {
    submitError.value = e.data?.message || e.message || 'Not approved'
  } finally {
    submitting.value = false
  }
}

const cancelRange = () => {
  rangePreview.value = null
}

const resetForm = () => {
  submitResult.value = null
  submitResultsMulti.value = []
  submitError.value = null
  rangePreview.value = null
  dateSeen = false
  form.value = {
    employee_id: props.preselectedEmployeeId || '',
    request_type: '',
    request_date: nextWorkingDay(openWeekend.value),
    end_date: '',
    start_time: '',
    end_time: '',
    original_shift_id: '',
    requested_shift_id: '',
    notes: '',
    is_protected_sick: false,
  }
  // Pull fresh numbers — the request just submitted has changed the day's budget.
  loadWeekAvailability()
}

/** The form's first date is only a suggestion until the week has loaded once. */
let dateSeen = false
/** Counts the loads: only the newest one's answer is shown, whichever comes back last. */
let newestLoad = 0
const loadWeekAvailability = async () => {
  const load = ++newestLoad
  try {
    availabilityError.value = ''
    const mon = selectedWeekMonday.value
    const sun = new Date(mon)
    sun.setDate(mon.getDate() + 6)

    const params: Record<string, string> = {
      date_from: toLocalISO(mon),
      date_to: toLocalISO(sun),
    }
    // Scope to the selected employee's team — that's the budget the rule measures
    // against. Without it a super admin would see a cross-team total.
    if (form.value.employee_id) params.employee_id = form.value.employee_id

    const [availability, blocked] = await Promise.all([
      $fetch<{ days: any[]; openWeekendDays?: WeekendKey[] }>('/api/pto/availability', { params }),
      $fetch<any[]>('/api/team-blocked-dates'),
    ])
    if (load !== newestLoad) return

    availabilityDays.value = availability?.days || []
    // Start on the first day that can be asked for, unless a date was picked.
    const assumed = nextWorkingDay(openWeekend.value)
    openWeekend.value = availability?.openWeekendDays ?? []
    if (form.value.request_date === assumed && !dateSeen) {
      form.value.request_date = availabilityDays.value.find((d) => d.eligible)?.date ?? nextWorkingDay(openWeekend.value)
    }
    dateSeen = true
    weekBlockedDates.value = blocked || []
  } catch (e: any) {
    if (load !== newestLoad) return
    availabilityDays.value = []
    availabilityError.value = "The hours left didn't load. The limits still apply."
  }
}

const loadFormData = async () => {
  try {
    const [empData, shiftData] = await Promise.all([
      $fetch<any[]>('/api/employees', { params: { active: 'true' } }),
      $fetch<any[]>('/api/shifts'),
    ])
    employees.value = empData
    shifts.value = shiftData
    needsLogin.value = false
    await loadWeekAvailability()
  } catch (e: any) {
    if (e.statusCode === 401 || e.status === 401) {
      needsLogin.value = true
    }
  }
}

const handleLogin = async () => {
  loggingIn.value = true
  loginError.value = ''
  try {
    // On the wall display, only the kiosk account: a supervisor signing in here used
    // to leave the board running as them indefinitely.
    await authLogin(loginEmail.value, loginPassword.value, { kioskOnly: route.path === '/display' })
    await loadFormData()
  } catch (e: any) {
    loginError.value = e.data?.message || e.message || 'Login failed'
  } finally {
    loggingIn.value = false
  }
}

onMounted(async () => {
  if (!user.value) {
    await fetchCurrentUser()
  }
  await loadFormData()
})
</script>
