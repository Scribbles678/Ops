<!-- Team Setup › Request rules: the limits requests are answered by, and the blocked dates. Team Leads see them; Supervisors and up change them. -->
<template>
  <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
    <!-- ===== Request rules ===== -->
    <section class="panel p-4 sm:p-5" aria-labelledby="rules-title">
      <h2 id="rules-title" class="flex flex-wrap items-center gap-1 text-base font-semibold text-gray-900">
        Request rules <UiHelpButton title="Request rules" :how="RULES_HELP" /><UiBadge v-if="readOnly">View only</UiBadge>
      </h2>
      <p class="mb-4 text-[13px] text-gray-600">{{ readOnly ? 'A supervisor changes these.' : 'Every request is approved or refused by these, as soon as it is made.' }}</p>

      <UiLoadState v-if="state !== 'ready'" :state="state" :message="`Couldn't load this team's rules: ${loadError}. Nothing can be saved until they load.`" @retry="load" />

      <form v-else novalidate class="space-y-5" @submit.prevent="save">
        <p v-if="neverSaved" class="rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900">
          Nobody has saved these for this team yet. Until then the whole team shares <strong>{{ DEFAULT_DAY_HOURS }} hours of time off a day</strong>, so a second full day off is refused.
          {{ readOnly ? 'Ask your supervisor to check and save them.' : 'Check them, then Save.' }}
        </p>

        <!-- Hours per weekday -->
        <fieldset>
          <legend class="flex items-center gap-1 text-sm font-semibold text-gray-900">Time off a day, whole team, in hours <UiHelpButton title="Time off a day" :how="HOURS_HELP" /></legend>
          <div class="mt-2 grid grid-cols-3 gap-2 min-[360px]:grid-cols-4 sm:grid-cols-7">
            <div v-for="d in WEEKDAYS" :key="d.key">
              <label :for="`hours-${d.key}`" class="field-label">{{ d.label }}</label>
              <p v-if="isWeekend(d.key) && !openWeekend.includes(d.key)" class="flex min-h-[44px] items-center justify-center rounded-lg border border-dashed border-gray-400 text-[13px] text-gray-600 sm:min-h-[36px]">Closed</p>
              <input
                v-else
                :id="`hours-${d.key}`"
                v-model="hours[d.key]"
                type="number"
                inputmode="decimal"
                min="0"
                step="0.25"
                :disabled="readOnly"
                :aria-invalid="!readOnly && !!hourProblems[d.key]"
                class="field !px-2"
                :class="!readOnly && hourProblems[d.key] ? BAD : ''"
              />
              <UiCheck v-if="isWeekend(d.key)" :model-value="openWeekend.includes(d.key)" label="Open" :aria-label="`The site works ${d.name}s`" :disabled="readOnly" @update:model-value="toggleWeekend(d.key as WeekendKey)" />
            </div>
          </div>
          <ul v-if="!readOnly && hourProblemList.length" class="mt-2 space-y-0.5 text-[13px] text-red-800">
            <li v-for="p in hourProblemList" :key="p">{{ p }}</li>
          </ul>
          <!-- count_leave_in_pto_limit: off unless a supervisor turns it on. -->
          <UiCheck v-model="countLeave" label="People on leave of absence use these hours too" :disabled="readOnly" />
        </fieldset>

        <!-- Protected sick time (pst_skips_*, migration 037): off unless a supervisor turns them on. -->
        <fieldset>
          <legend class="flex items-center gap-1 text-sm font-semibold text-gray-900">Protected sick time <UiHelpButton title="Protected sick time" :how="PST_HELP" /></legend>
          <UiCheck v-model="pstDailyLimit" label="Approve it when the day's hours are used up" :disabled="readOnly" />
          <UiCheck v-model="pstNotice" label="Approve it without notice" :disabled="readOnly" />
        </fieldset>

        <!-- The scalar limits, in three groups -->
        <fieldset v-for="group in GROUPS" :key="group.key">
          <legend class="text-sm font-semibold text-gray-900">{{ group.title }}</legend>
          <div class="mt-2 grid gap-3 sm:grid-cols-2">
            <div v-for="f in fieldsIn(group.key)" :key="f.key">
              <label :for="`rule-${f.key}`" class="field-label">{{ f.label }}</label>
              <input
                :id="`rule-${f.key}`"
                v-model="values[f.key]"
                type="number"
                inputmode="numeric"
                min="0"
                step="1"
                :placeholder="f.optional ? 'No limit' : undefined"
                :disabled="readOnly"
                :aria-invalid="!readOnly && !!problems[f.key]"
                :aria-describedby="`rule-${f.key}-hint`"
                class="field"
                :class="!readOnly && problems[f.key] ? BAD : ''"
              />
              <p v-if="(!readOnly && problems[f.key]) || f.hint" :id="`rule-${f.key}-hint`" class="mt-1 text-[13px]" :class="!readOnly && problems[f.key] ? 'text-red-800' : 'text-gray-600'">
                {{ (!readOnly && problems[f.key]) || f.hint }}
              </p>
            </div>
          </div>
        </fieldset>

        <p v-if="saveError" role="alert" class="form-error">Not saved: {{ saveError }}</p>

        <div v-if="!readOnly" class="flex flex-wrap items-center justify-end gap-2 border-t border-gray-200 pt-4">
          <span class="mr-auto text-[13px]" :class="dirty ? 'text-orange-800' : 'text-gray-600'">{{ hasProblems ? 'Fix the boxes in red first' : dirty ? 'Not saved yet' : 'All saved' }}</span>
          <button v-if="dirty" type="button" :disabled="saving" class="btn-line" @click="undo">Undo</button>
          <button type="submit" :disabled="saving || !dirty || hasProblems" class="btn-main">{{ saving ? 'Saving…' : 'Save' }}</button>
        </div>
      </form>
    </section>

    <!-- ===== Blocked dates ===== -->
    <section class="panel p-4 sm:p-5" aria-labelledby="blocked-title">
      <h2 id="blocked-title" class="text-base font-semibold text-gray-900">Blocked dates</h2>
      <p class="mb-3 text-[13px] text-gray-600">Requests for time off on these are refused. Shift changes aren't.</p>

      <div v-if="!readOnly" class="mb-4 flex flex-wrap gap-2">
        <button type="button" class="btn-line" @click="openSingle">Add a date</button>
        <button type="button" class="btn-line" @click="openPeriod('quarter')">Quarter ends</button>
        <button type="button" class="btn-line" @click="openPeriod('month')">Month ends</button>
      </div>

      <UiLoadState v-if="blockedLoadError" state="error" :message="`Couldn't load the blocked dates: ${blockedLoadError}`" @retry="loadBlocked" />
      <template v-else>
        <h3 class="mb-1 text-[13px] font-semibold text-gray-600">Coming up ({{ upcoming.length }})</h3>
        <p v-if="!upcoming.length" class="text-sm text-gray-600">None.</p>
        <ul v-for="list in [upcoming, showPast ? past : []].filter((l) => l.length)" :key="list === upcoming ? 'next' : 'past'" class="divide-y divide-gray-200 border-y border-gray-200" :class="list === upcoming ? '' : 'mt-3'">
          <li v-for="bd in list" :key="bd.id" class="flex items-center gap-3 py-1.5 text-sm">
            <span class="min-w-0 flex-1 text-gray-900">{{ longDate(dayOf(bd)) }}<span v-if="bd.reason" class="block break-words text-[13px] text-gray-600">{{ bd.reason }}</span></span>
            <button v-if="!readOnly" type="button" class="link" :aria-label="`Remove ${longDate(dayOf(bd))}`" @click="removing = bd">Remove</button>
          </li>
        </ul>
        <button v-if="past.length" type="button" class="link mt-2 text-sm" :aria-expanded="showPast" @click="showPast = !showPast">{{ showPast ? 'Hide the past ones' : `Show ${past.length} past` }}</button>
      </template>
    </section>

    <!-- Add one date -->
    <UiModal v-if="showSingle" title="Block a date" size="sm" :busy="adding" @close="showSingle = false">
      <form id="single-date-form" class="space-y-3" @submit.prevent="addSingle">
        <div>
          <label for="single-date" class="field-label">Date</label>
          <input id="single-date" v-model="single.date" type="date" class="field" />
          <p v-if="single.date && blockedDays.has(single.date)" class="mt-1 text-[13px] text-orange-800">Already blocked{{ blockedDays.get(single.date) ? `: ${blockedDays.get(single.date)}` : '' }}</p>
        </div>
        <div>
          <label for="single-reason" class="field-label">Reason, if you like</label>
          <input id="single-reason" v-model="single.reason" type="text" autocomplete="off" class="field" />
        </div>
        <p v-if="addError" role="alert" class="form-error">{{ addError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="adding" class="btn-line" @click="showSingle = false">Cancel</button>
        <button type="submit" form="single-date-form" :disabled="adding || !single.date || blockedDays.has(single.date)" class="btn-main">{{ adding ? 'Blocking…' : 'Block it' }}</button>
      </template>
    </UiModal>

    <!-- Quarter ends / month ends -->
    <UiModal v-if="periodMode" :title="periodMode === 'quarter' ? 'Block quarter ends' : 'Block month ends'" :busy="adding" @close="periodMode = null">
      <form id="period-form" class="space-y-3" @submit.prevent="addPeriod">
        <p class="text-sm text-gray-700">The last Mondays to Fridays of each {{ periodMode }} you tick. Holidays count as days.</p>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="period-year" class="field-label">Year</label>
            <input id="period-year" v-model.number="period.year" type="number" min="2000" max="2100" class="field" />
          </div>
          <div>
            <label for="period-days" class="field-label">Days at each end</label>
            <input id="period-days" v-model.number="period.days" type="number" min="1" max="20" class="field" />
          </div>
        </div>
        <fieldset>
          <legend class="field-label !mb-0">{{ periodMode === 'quarter' ? 'Quarters' : 'Months' }}</legend>
          <div v-if="periodMode === 'quarter'" class="flex flex-wrap gap-x-5">
            <UiCheck v-for="q in 4" :key="q" :model-value="period.quarters.includes(q)" :label="`Q${q}`" @update:model-value="period.quarters = tick(period.quarters, q)" />
          </div>
          <template v-else>
            <div class="grid grid-cols-3 sm:grid-cols-4">
              <UiCheck v-for="m in 12" :key="m" :model-value="period.months.includes(m)" :label="MONTHS[m - 1]" @update:model-value="period.months = tick(period.months, m)" />
            </div>
            <button type="button" class="link text-sm" @click="period.months = period.months.length === 12 ? [] : MONTHS.map((_, i) => i + 1)">{{ period.months.length === 12 ? 'Tick none' : 'Tick all' }}</button>
          </template>
        </fieldset>
        <div>
          <label for="period-reason" class="field-label">Reason, if you like</label>
          <input id="period-reason" v-model="period.reason" type="text" autocomplete="off" class="field" />
        </div>
        <div v-if="periodDates.length" class="rounded-md bg-gray-50 px-3 py-2">
          <p class="text-[13px] font-semibold text-gray-700">
            {{ newPeriodDates.length }} new<template v-if="periodDates.length > newPeriodDates.length">, {{ periodDates.length - newPeriodDates.length }} blocked already</template>
          </p>
          <ul class="mt-1 max-h-44 space-y-0.5 overflow-y-auto text-[13px] text-gray-900" tabindex="0" aria-label="The dates">
            <li v-for="d in periodDates" :key="d" :class="blockedDays.has(d) ? 'text-gray-600' : ''">{{ longDate(d) }}<template v-if="blockedDays.has(d)">: blocked already</template></li>
          </ul>
        </div>
        <p v-if="addError" role="alert" class="form-error">{{ addError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="adding" class="btn-line" @click="periodMode = null">Cancel</button>
        <button type="submit" form="period-form" :disabled="adding || !newPeriodDates.length" class="btn-main">{{ adding ? 'Blocking…' : newPeriodDates.length ? `Block ${newPeriodDates.length} date${newPeriodDates.length === 1 ? '' : 's'}` : 'Nothing new to block' }}</button>
      </template>
    </UiModal>

    <!-- Remove one -->
    <UiConfirmDialog
      v-if="removing"
      title="Remove this blocked date?"
      :message="`${longDate(dayOf(removing))}${removing.reason ? ` (${removing.reason})` : ''} will take requests again.`"
      confirm-label="Remove"
      busy-label="Removing…"
      :busy="removeBusy"
      :error="removeError"
      @confirm="confirmRemove"
      @cancel="removing = null; removeError = ''"
    />
  </div>
</template>

<script setup lang="ts">
import {
  WEEKDAYS,
  DEFAULT_DAY_HOURS,
  RULE_DEFAULTS,
  ruleProblem,
  weekdayHoursProblem,
  openWeekendDays,
  countsLeaveInLimit,
  ruleIsOn,
  PST_RULE_KEYS,
  WEEKEND_KEYS,
  type RuleKey,
  type WeekdayKey,
  type WeekendKey,
} from '~/utils/requestRuleSettings'
import { getTZISODate } from '~/utils/localDate'
import { canManageTeam } from '~/utils/roles'

/** Behind each ⓘ. */
const RULES_HELP = [
  'A request made on the kiosk or the PTO Calendar is approved or refused at once, by these rules.',
  'A Supervisor can still approve one the rules refuse.',
]
const HOURS_HELP = [
  'Counted: approved requests, time off added on the Schedule page, and call-ins. Each at the paid hours it takes.',
  '0 means no time off that day.',
  'Saturday and Sunday count only when Open is ticked. A closed day is skipped in a longer request, and refused on its own.',
  'With leave of absence ticked, each day somebody is on leave takes their shift hours, like a full day off. Leaves are set under Employees.',
]
const PST_HELP = [
  'Without these ticks it follows the same rules as other time off.',
  "Its hours still count in the day's total, so everyone sees what is really booked.",
  'Blocked dates, closed weekends and one absence at a time always apply.',
]

const { user } = useAuth()
// Supervisors and up change the rules; a Team Lead sees them locked (POST
// /api/team-settings and the blocked-date routes are requireSupervisor).
const readOnly = computed(() => !canManageTeam(user.value))
const toast = useToast()
const registry = useSaveRegistry()
const { fetchSettings, saveRules, settings, saving, error: settingsError } = useTeamSettings()

// ---- The form --------------------------------------------------------------------
type ScalarKey = Exclude<RuleKey, 'max_pto_hours_by_dow' | 'open_weekend_days' | 'count_leave_in_pto_limit' | (typeof PST_RULE_KEYS)[number]>
const GROUPS = [
  { key: 'day', title: 'Whole team, per day' },
  { key: 'week', title: 'Each person, per week (Monday to Sunday)' },
  { key: 'notice', title: 'Notice' },
] as const
const FIELDS: { key: ScalarKey; group: (typeof GROUPS)[number]['key']; label: string; hint: string; optional?: boolean }[] = [
  { key: 'max_shift_swaps_per_day', group: 'day', label: 'Shift changes', hint: '' },
  { key: 'max_leave_on_time_per_day', group: 'day', label: 'Leave on time', hint: 'Empty means no limit', optional: true },
  { key: 'max_shift_change_per_employee_per_week', group: 'week', label: 'Shift changes', hint: '' },
  { key: 'max_leave_early_per_employee_per_week', group: 'week', label: 'Leave early', hint: 'Empty means no limit', optional: true },
  { key: 'max_leave_on_time_per_employee_per_week', group: 'week', label: 'Leave on time', hint: 'Saying no to overtime' },
  { key: 'min_business_days_notice', group: 'notice', label: 'Full working days before the day off', hint: 'With 1, asking on Friday for Monday is refused' },
]
const fieldsIn = (group: string) => FIELDS.filter((f) => f.group === group)

const state = ref<'loading' | 'ready' | 'error'>('loading')
const loadError = ref('')
const neverSaved = ref(false)
// A type="number" box hands back a number (or '' when empty), so values are compared as text.
type Box = string | number
const hours = ref<Record<WeekdayKey, Box>>(Object.fromEntries(WEEKDAYS.map((d) => [d.key, ''])) as Record<WeekdayKey, Box>)
const values = ref<Record<ScalarKey, Box>>(Object.fromEntries(FIELDS.map((f) => [f.key, ''])) as Record<ScalarKey, Box>)
// Weekend days the site works (open_weekend_days): none until a supervisor opens one.
const openWeekend = ref<WeekendKey[]>([])
const isWeekend = (day: WeekdayKey): day is WeekendKey => day === 'sat' || day === 'sun'
const toggleWeekend = (day: WeekendKey) => {
  openWeekend.value = openWeekend.value.includes(day)
    ? openWeekend.value.filter((d) => d !== day)
    : WEEKEND_KEYS.filter((d) => d === day || openWeekend.value.includes(d))
}
// Leave of absence days use up the daily limits (count_leave_in_pto_limit); off by default.
const countLeave = ref(false)
// Protected sick time skips the daily limit / the notice (pst_skips_*); off by default.
const pstDailyLimit = ref(false)
const pstNotice = ref(false)
const savedSnapshot = ref('')
const asText = (o: Record<string, Box>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v ?? '').trim()]))
const snapshot = () =>
  JSON.stringify({
    hours: asText(hours.value), values: asText(values.value), weekend: openWeekend.value, countLeave: countLeave.value,
    pstDailyLimit: pstDailyLimit.value, pstNotice: pstNotice.value,
  })

/**
 * The form from the stored settings, showing exactly what the rule engine applies:
 * a rule never saved shows its default, and a blank weekday shows the fallback the
 * cap reader uses (ptoCapForDate). A value stored before Oct 2026 that's no longer
 * allowed (a "-1") is shown as it is, marked red, so it can be fixed.
 */
const fillForm = (stored: Record<string, string>) => {
  const legacy = parseInt(stored.max_pto_hours_per_day ?? '', 10)
  const fallback = String(Number.isNaN(legacy) ? DEFAULT_DAY_HOURS : legacy)
  let byDay: Record<string, unknown> = {}
  try { byDay = stored.max_pto_hours_by_dow ? JSON.parse(stored.max_pto_hours_by_dow) : {} } catch { byDay = {} }
  hours.value = Object.fromEntries(
    WEEKDAYS.map((d) => {
      const v = byDay[d.key]
      return [d.key, v == null || String(v).trim() === '' ? fallback : String(v)]
    })
  ) as Record<WeekdayKey, Box>
  values.value = Object.fromEntries(
    FIELDS.map((f) => {
      const v = stored[f.key]
      if (v != null) return [f.key, String(v)]
      return [f.key, f.optional ? '' : String(RULE_DEFAULTS[f.key as keyof typeof RULE_DEFAULTS])]
    })
  ) as Record<ScalarKey, Box>
  openWeekend.value = openWeekendDays(stored.open_weekend_days)
  countLeave.value = countsLeaveInLimit(stored.count_leave_in_pto_limit)
  pstDailyLimit.value = ruleIsOn(stored.pst_skips_daily_limit)
  pstNotice.value = ruleIsOn(stored.pst_skips_notice)
  savedSnapshot.value = snapshot()
}

const load = async () => {
  state.value = 'loading'
  await fetchSettings()
  if (settingsError.value) {
    loadError.value = settingsError.value
    state.value = 'error'
    return
  }
  neverSaved.value = !settings.value.max_pto_hours_by_dow && !settings.value.max_pto_hours_per_day
  fillForm(settings.value)
  state.value = 'ready'
}

const hourProblems = computed(() =>
  // A closed weekend day has no limit to fill in.
  Object.fromEntries(
    WEEKDAYS.map((d) => [d.key, isWeekend(d.key) && !openWeekend.value.includes(d.key) ? null : weekdayHoursProblem(d.key, hours.value[d.key])])
  ) as Record<WeekdayKey, string | null>
)
const hourProblemList = computed(() => Object.values(hourProblems.value).filter((p): p is string => !!p))
const problems = computed(() =>
  Object.fromEntries(FIELDS.map((f) => [f.key, ruleProblem(f.key, values.value[f.key])])) as Record<ScalarKey, string | null>
)
const hasProblems = computed(() => hourProblemList.value.length > 0 || Object.values(problems.value).some(Boolean))
const dirty = computed(() => state.value === 'ready' && snapshot() !== savedSnapshot.value)

/** A box whose number can't be used. */
const BAD = '!border-red-700 !bg-red-50'

const saveError = ref('')
const save = async () => {
  if (!dirty.value || hasProblems.value) return
  saveError.value = ''
  registry.mark(LEAVE_KEY, 'busy')
  try {
    // One request, all or nothing. The server re-checks every value.
    const stored = await saveRules({
      max_pto_hours_by_dow: hours.value,
      ...values.value,
      open_weekend_days: openWeekend.value.join(','),
      count_leave_in_pto_limit: countLeave.value ? 'true' : 'false',
      pst_skips_daily_limit: pstDailyLimit.value ? 'true' : 'false',
      pst_skips_notice: pstNotice.value ? 'true' : 'false',
    })
    neverSaved.value = false
    fillForm(stored)
    toast.success('Request rules saved.')
  } catch (err: any) {
    saveError.value = err.data?.message || err.message || 'unknown error'
  } finally {
    registry.mark(LEAVE_KEY, dirty.value ? 'failed' : null)
  }
}
const undo = () => {
  const s = JSON.parse(savedSnapshot.value)
  hours.value = s.hours
  values.value = s.values
  openWeekend.value = s.weekend
  countLeave.value = s.countLeave
  pstDailyLimit.value = s.pstDailyLimit
  pstNotice.value = s.pstNotice
  saveError.value = ''
}

// Unsaved edits count as unsaved work for the page's leave guard (pages/details.vue).
const LEAVE_KEY = 'form:request-rules'
watch(dirty, (d) => { if (!saving.value) registry.mark(LEAVE_KEY, d ? 'failed' : null) })
onBeforeUnmount(() => registry.mark(LEAVE_KEY, null))

// ---- Blocked dates ----------------------------------------------------------------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const {
  blockedDates,
  error: blockedError,
  fetchBlockedDates,
  addBlockedDates,
  removeBlockedDate,
  buildQuarterEndDates,
  buildMonthEndDates,
} = useTeamBlockedDates()
const blockedLoadError = ref('')
const loadBlocked = async () => {
  await fetchBlockedDates()
  blockedLoadError.value = blockedError.value ?? ''
}

const dayOf = (bd: { blocked_date: string }) => String(bd.blocked_date).slice(0, 10)
/** "Wed, May 27, 2026" from a YYYY-MM-DD. */
const longDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number)
  if (!y || !m || !d) return ymd
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
}
// "Today" at the site, as the display board decides it.
const today = computed(() => getTZISODate(user.value?.team_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone))
const upcoming = computed(() => blockedDates.value.filter((b) => dayOf(b) >= today.value).sort((a, b) => dayOf(a).localeCompare(dayOf(b))))
const past = computed(() => blockedDates.value.filter((b) => dayOf(b) < today.value).sort((a, b) => dayOf(b).localeCompare(dayOf(a))))
const showPast = ref(false)
const blockedDays = computed(() => new Map(blockedDates.value.map((b) => [dayOf(b), b.reason])))

const adding = ref(false)
const addError = ref('')
const runAdd = async (dates: string[], reason: string) => {
  adding.value = true
  addError.value = ''
  try {
    const res = await addBlockedDates(dates, reason.trim() || null)
    const kept = res.skipped?.length ?? 0
    toast.success(
      `Blocked ${res.count} date${res.count === 1 ? '' : 's'}.` +
        (kept ? ` ${kept} ${kept === 1 ? 'was' : 'were'} already blocked and kept ${kept === 1 ? 'its' : 'their'} reason.` : '')
    )
    return true
  } catch (err: any) {
    addError.value = err.data?.message || err.message || 'The dates were not added.'
    return false
  } finally {
    adding.value = false
  }
}

const showSingle = ref(false)
const single = ref({ date: '', reason: '' })
const openSingle = () => {
  single.value = { date: '', reason: '' }
  addError.value = ''
  showSingle.value = true
}
const addSingle = async () => {
  if (!single.value.date || blockedDays.value.has(single.value.date)) return
  if (await runAdd([single.value.date], single.value.reason)) showSingle.value = false
}

const periodMode = ref<'quarter' | 'month' | null>(null)
const period = ref({ year: 0, days: 5, quarters: [] as number[], months: [] as number[], reason: '' })
const openPeriod = (mode: 'quarter' | 'month') => {
  const year = Number(today.value.slice(0, 4))
  period.value = mode === 'quarter'
    ? { year, days: 5, quarters: [1, 2, 3, 4], months: [], reason: 'Quarter-end close' }
    : { year, days: 3, quarters: [], months: [], reason: 'Month-end close' }
  addError.value = ''
  periodMode.value = mode
}
const periodDates = computed<string[]>(() => {
  const p = period.value
  if (!p.year || !p.days) return []
  if (periodMode.value === 'quarter') return p.quarters.length ? buildQuarterEndDates(p.year, p.quarters, p.days) : []
  if (periodMode.value === 'month') return p.months.length ? buildMonthEndDates(p.year, p.months, p.days) : []
  return []
})
const tick = (list: number[], n: number) => (list.includes(n) ? list.filter((x) => x !== n) : [...list, n].sort((a, b) => a - b))
const newPeriodDates = computed(() => periodDates.value.filter((d) => !blockedDays.value.has(d)))
const addPeriod = async () => {
  if (!newPeriodDates.value.length) return
  if (await runAdd(newPeriodDates.value, period.value.reason)) periodMode.value = null
}

const removing = ref<any>(null)
const removeBusy = ref(false)
const removeError = ref('')
const confirmRemove = async () => {
  if (!removing.value) return
  removeBusy.value = true
  removeError.value = ''
  const day = longDate(dayOf(removing.value))
  if (await removeBlockedDate(removing.value.id)) {
    toast.success(`${day} takes requests again.`)
    removing.value = null
  } else {
    removeError.value = blockedError.value || 'The date was not removed.'
  }
  removeBusy.value = false
}

onMounted(() => {
  load()
  loadBlocked()
})
</script>
