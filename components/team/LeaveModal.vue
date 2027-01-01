<!--
  Leave of absence for one person — opened from Team Setup → Employees (the Leave
  button, or "Set a leave instead" in the Edit window).

  Lists their leaves (running / upcoming first, past ones folded away) and sets or
  changes one: first day, last day or "return date not known yet", an optional note.
  Under the dates it shows, before Save, what saving will do (POST /api/leaves/preview):
  the time off it cancels and the days they're already on the schedule.

  Supervisors and up change leaves (the server refuses anyone else). A Team Lead sees
  the same window read-only.
-->

<template>
  <UiModal :title="`Leave of absence: ${name}`" size="lg" :busy="busy" @close="emit('close')">
    <p v-if="!canEdit" class="mb-3 text-sm text-gray-700">View only. A supervisor sets leaves.</p>

    <UiLoadState v-if="loading || loadError" :state="loading ? 'loading' : 'error'" :message="`Couldn't load ${first}'s leaves: ${loadError}`" @retry="load" />

    <!-- The list -->
    <div v-else-if="!form" class="space-y-3 text-sm text-gray-900">
      <p class="text-gray-700">{{ first }} is off on every day of a leave: not scheduled, and no requests. It ends by itself.</p>
      <p v-if="!live.length" class="text-gray-600">No leave now or coming up.</p>
      <ul v-else class="divide-y divide-gray-200 border-y border-gray-200">
        <li v-for="l in live" :key="l.id" class="py-2" :data-leave-id="l.id">
          <div class="flex flex-wrap items-center justify-between gap-x-4">
            <p><UiBadge :tone="leaveState(l, today) === 'current' ? 'info' : 'none'">{{ leaveState(l, today) === 'current' ? 'On leave now' : 'Coming up' }}</UiBadge> <span class="font-medium">{{ longSpan(l) }}</span></p>
            <p v-if="canEdit && removing !== l.id" class="flex gap-4">
              <button type="button" class="link" @click="openForm(l)">Change</button>
              <button type="button" class="link" @click="removing = l.id; removeError = ''">Remove</button>
            </p>
          </div>
          <p v-if="l.notes" class="whitespace-pre-line text-[13px] text-gray-600">{{ l.notes }}</p>
          <!-- Remove asks right here: a second window over this one would be one too many. -->
          <div v-if="removing === l.id" class="mt-2 rounded-md bg-gray-50 px-3 py-2">
            <p>Remove this leave? Only for one entered by mistake. To end a real one early, press Change and set its last day. Time off it cancelled doesn't come back.</p>
            <p v-if="removeError" role="alert" class="form-error mt-2">{{ removeError }}</p>
            <div class="mt-2 flex gap-2">
              <button type="button" :disabled="busy" class="btn-line" @click="removing = null">Keep it</button>
              <button type="button" :disabled="busy" class="btn-danger" @click="remove(l)">{{ busy ? 'Removing…' : 'Remove leave' }}</button>
            </div>
          </div>
        </li>
      </ul>

      <div v-if="past.length">
        <button type="button" class="link" :aria-expanded="showPast" @click="showPast = !showPast">{{ showPast ? 'Hide past leaves' : `Show ${past.length} past` }}</button>
        <ul v-if="showPast" class="mt-2 divide-y divide-gray-200 border-y border-gray-200">
          <li v-for="l in past" :key="l.id" class="py-2">
            <div class="flex flex-wrap items-center justify-between gap-x-4">
              <span>{{ longSpan(l) }}</span>
              <button v-if="canEdit" type="button" class="link" @click="openForm(l)">Change</button>
            </div>
            <p v-if="l.notes" class="whitespace-pre-line text-[13px] text-gray-600">{{ l.notes }}</p>
          </li>
        </ul>
      </div>
    </div>

    <!-- Set or change one -->
    <form v-else :id="`${uid}-form`" class="space-y-3 text-sm" novalidate @submit.prevent="save">
      <div class="grid gap-3 sm:grid-cols-2">
        <div>
          <label :for="`${uid}-start`" class="field-label">First day off</label>
          <input :id="`${uid}-start`" v-model="form.start_date" type="date" data-autofocus class="field" />
        </div>
        <div>
          <label :for="`${uid}-end`" class="field-label">Last day off</label>
          <input :id="`${uid}-end`" v-model="form.end_date" type="date" :min="form.start_date || undefined" :disabled="form.openEnded" class="field" />
        </div>
      </div>
      <UiCheck v-model="form.openEnded" label="They don't know yet when they're back" :hint="form.openEnded ? 'The leave runs until someone sets its last day here.' : ''" />
      <div>
        <label :for="`${uid}-notes`" class="field-label">Note, if you like</label>
        <textarea :id="`${uid}-notes`" v-model="form.notes" rows="2" :maxlength="MAX_NOTES" :aria-describedby="`${uid}-notes-help`" class="field"></textarea>
        <p :id="`${uid}-notes-help`" class="mt-1 text-[13px] text-gray-600">Only Team Leads and Supervisors see it.</p>
      </div>

      <!-- What saving will do -->
      <div v-if="datesReady" class="rounded-md px-3 py-2 text-gray-900" :class="check.problem ? 'form-error' : check.cancels.length || check.scheduled.length ? 'border border-orange-200 bg-orange-50' : 'bg-gray-50'">
        <p v-if="check.loading" class="text-gray-600">Checking what this affects…</p>
        <p v-else-if="check.error">Couldn't check what this affects ({{ check.error }}). You can still save; it's checked again.</p>
        <p v-else-if="check.problem">{{ check.problem }}</p>
        <template v-else>
          <template v-if="check.cancels.length">
            <p class="font-medium">Saving cancels this time off:</p>
            <ul class="mt-1 list-disc space-y-0.5 pl-5"><li v-for="c in check.cancels" :key="c">{{ c }}</li></ul>
          </template>
          <p v-if="check.scheduled.length" :class="check.cancels.length ? 'mt-2' : ''">
            {{ first }} is already scheduled on {{ check.scheduled.length }} of these day{{ check.scheduled.length === 1 ? '' : 's' }} ({{ dayList(check.scheduled) }}). Clear or rebuild {{ check.scheduled.length === 1 ? 'it' : 'them' }} to give that work to someone else.
          </p>
          <p v-if="!check.cancels.length && !check.scheduled.length">Nothing else is booked on these days.</p>
        </template>
      </div>

      <p v-if="formError" role="alert" class="form-error">{{ formError }}</p>
    </form>

    <template #footer>
      <template v-if="!form">
        <button type="button" :disabled="busy" class="btn-line" @click="emit('close')">Close</button>
        <button v-if="canEdit && !loading && !loadError" type="button" :disabled="busy" class="btn-main" @click="openForm(null)">Set a leave</button>
      </template>
      <template v-else>
        <span v-if="!datesReady" class="mr-auto self-center text-[13px] text-gray-600">Pick the days first</span>
        <button type="button" :disabled="busy" class="btn-line" @click="form = null">Back</button>
        <button type="submit" :form="`${uid}-form`" :disabled="!canSave" class="btn-main">{{ busy ? 'Saving…' : saveLabel }}</button>
      </template>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import { getTZISODate } from '~/utils/localDate'
import { canManageTeam } from '~/utils/roles'
import { leaveDay, leaveState, type LeaveDates } from '~/utils/leaveDisplay'

interface Leave extends LeaveDates {
  id: string
  employee_id: string
  notes: string | null
}

const props = defineProps<{
  employee: { id: string; first_name: string; last_name: string }
  /** Open straight on "Set a leave" (from the Edit window's "Set a leave instead"). */
  startWithForm?: boolean
}>()
const emit = defineEmits<{
  close: []
  /** A leave was saved, changed or removed: the list's badges are out of date. */
  changed: [message: string]
}>()

const MAX_NOTES = 500
const uid = useId()
const { user } = useAuth()
const canEdit = computed(() => canManageTeam(user.value))
const today = computed(() => getTZISODate(user.value?.team_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone))
const first = computed(() => props.employee.first_name)
const name = computed(() => `${props.employee.last_name}, ${props.employee.first_name}`)
const reasonOf = (e: any): string => e?.data?.message || e?.statusMessage || e?.message || 'unknown error'

/** "Mon, Nov 2, 2026 – Tue, Dec 15, 2026" — the window has room for the weekday and year. */
const longDay = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y!, m! - 1, d!).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
}
const longSpan = (l: LeaveDates) =>
  l.end_date
    ? l.end_date === l.start_date ? longDay(l.start_date) : `${longDay(l.start_date)} – ${longDay(l.end_date)}`
    : `From ${longDay(l.start_date)} · return date not set`
/** "Mon Nov 2 · Tue Nov 3 and 4 more". */
const dayList = (dates: string[]) => {
  const shown = dates.slice(0, 3).map((d) => longDay(d).replace(/, \d{4}$/, '').replace(',', '')).join(' · ')
  return dates.length > 3 ? `${shown} and ${dates.length - 3} more` : shown
}

// ── The list ──────────────────────────────────────────────────────────────────
const leaves = ref<Leave[]>([])
const loading = ref(true)
const loadError = ref('')
const live = computed(() =>
  leaves.value.filter((l) => leaveState(l, today.value) !== 'past').sort((a, b) => a.start_date.localeCompare(b.start_date))
)
const past = computed(() => leaves.value.filter((l) => leaveState(l, today.value) === 'past'))
const showPast = ref(false)

const load = async () => {
  loading.value = true
  loadError.value = ''
  try {
    leaves.value = await $fetch<Leave[]>('/api/leaves', { params: { employee_id: props.employee.id } })
  } catch (e) {
    loadError.value = reasonOf(e)
  } finally {
    loading.value = false
  }
}

// ── The form ──────────────────────────────────────────────────────────────────
interface Form { id: string | null; start_date: string; end_date: string; openEnded: boolean; notes: string }
const form = ref<Form | null>(null)
const formError = ref('')
const busy = ref(false)

const openForm = (l: Leave | null) => {
  form.value = l
    ? { id: l.id, start_date: l.start_date, end_date: l.end_date ?? '', openEnded: l.end_date === null, notes: l.notes ?? '' }
    : { id: null, start_date: today.value, end_date: '', openEnded: false, notes: '' }
  formError.value = ''
  removing.value = null
}

const endDate = computed(() => (form.value?.openEnded ? null : form.value?.end_date || null))
/** Enough to ask the server what saving would do. */
const datesReady = computed(() => !!form.value?.start_date && (form.value.openEnded || !!form.value.end_date))

const check = reactive({ loading: false, error: '', problem: null as string | null, cancels: [] as string[], scheduled: [] as string[] })
let checkSeq = 0
let checkTimer: ReturnType<typeof setTimeout> | undefined
const runCheck = async () => {
  const mine = ++checkSeq
  const f = form.value
  if (!f || !datesReady.value) return
  if (endDate.value && endDate.value < f.start_date) {
    Object.assign(check, { loading: false, error: '', problem: 'The last day is before the first day.', cancels: [], scheduled: [] })
    return
  }
  Object.assign(check, { loading: true, error: '', problem: null, cancels: [], scheduled: [] })
  try {
    const r = await $fetch<{ problem: string | null; cancels: string[]; scheduled: string[] }>('/api/leaves/preview', {
      method: 'POST',
      body: { employee_id: props.employee.id, leave_id: f.id, start_date: f.start_date, end_date: endDate.value },
    })
    if (mine !== checkSeq) return
    Object.assign(check, { loading: false, ...r })
  } catch (e: any) {
    if (mine !== checkSeq) return
    // A 400 is about the dates themselves: say it as the problem, not as a failed check.
    if (Number(e?.statusCode ?? e?.status) === 400) Object.assign(check, { loading: false, problem: reasonOf(e) })
    else Object.assign(check, { loading: false, error: reasonOf(e) })
  }
}
watch(() => [form.value?.start_date, endDate.value, form.value?.id], () => {
  clearTimeout(checkTimer)
  checkSeq++
  if (!datesReady.value) return
  check.loading = true
  checkTimer = setTimeout(runCheck, 250)
})
onBeforeUnmount(() => clearTimeout(checkTimer))

const canSave = computed(() => canEdit.value && !busy.value && datesReady.value && !check.loading && !check.problem)
const saveLabel = computed(() =>
  check.cancels.length ? 'Save and cancel the time off' : 'Save'
)

const save = async () => {
  const f = form.value
  if (!f || !canSave.value) return
  busy.value = true
  formError.value = ''
  try {
    const body = { start_date: f.start_date, end_date: endDate.value, notes: f.notes.trim() || null }
    const r = await $fetch<{ leave: Leave; cancelled: string[] }>(f.id ? `/api/leaves/${f.id}` : '/api/leaves', {
      method: f.id ? 'PUT' : 'POST',
      body: f.id ? body : { ...body, employee_id: props.employee.id },
    })
    const what = `${f.id ? 'Changed' : 'Saved'} ${first.value}'s leave: ${longSpan(r.leave)}.`
    const cancelled = r.cancelled.length ? ` Their time off inside it was cancelled (${r.cancelled.length}).` : ''
    emit('changed', what + cancelled)
    form.value = null
    await load()
  } catch (e) {
    formError.value = reasonOf(e)
  } finally {
    busy.value = false
  }
}

// ── Remove ────────────────────────────────────────────────────────────────────
const removing = ref<string | null>(null)
const removeError = ref('')
const remove = async (l: Leave) => {
  busy.value = true
  removeError.value = ''
  try {
    await $fetch(`/api/leaves/${l.id}`, { method: 'DELETE' })
    removing.value = null
    emit('changed', `Removed ${first.value}'s leave (${leaveDay(l.start_date)}${l.end_date ? ` – ${leaveDay(l.end_date)}` : ', no return date'}).`)
    await load()
  } catch (e) {
    removeError.value = reasonOf(e)
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  await load()
  if (props.startWithForm && canEdit.value && !loadError.value) openForm(null)
})
</script>
