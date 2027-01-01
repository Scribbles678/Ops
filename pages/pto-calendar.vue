<!--
  PTO Calendar: who is off, by week or month, and the requests to approve. Team Leads and up.
  ?view=month and ?date= keep what's on screen in the address.
-->
<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <UiPageHeader title="PTO Calendar" :back="homeLink(user)" :actions="actions" class="!mb-3" />

      <div class="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <UiDateNav :text="dateRangeLabel" :date="toLocalISO(referenceDate)" :unit="viewMode" :is-now="todayShown" @move="navigate" @today="goToToday" @go="(d) => (referenceDate = new Date(`${d}T12:00:00`))" />
        <UiSegments v-model="viewMode" label="View" :options="[{ key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }]" />
      </div>

      <!-- Waiting for an answer: first, when there are any. -->
      <section v-if="isAdmin && pendingRequests.length" class="mb-4" aria-labelledby="pending-title">
        <h2 id="pending-title" class="mb-2 text-base font-semibold text-gray-900">Waiting for an answer ({{ pendingRequests.length }})</h2>
        <ul class="panel divide-y divide-gray-200">
          <li v-for="req in pendingRequests" :key="req.id" class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div class="min-w-0 text-sm">
              <p class="text-[15px] font-semibold text-gray-900">{{ req.employee_name }}</p>
              <p class="text-gray-900">{{ formatRequestType(req.request_type) }}<template v-if="requestTimeLabel(req)">, {{ requestTimeLabel(req) }}</template> · {{ formatDate(req.request_date) }}</p>
              <p class="text-[13px] text-gray-600">Asked {{ formatSubmitted(req.created_at) }}<template v-if="req.notes">: {{ req.notes }}</template></p>
            </div>
            <div class="flex gap-2">
              <button type="button" class="btn-line" @click="handleOverride(req.id, 'rejected')">Reject</button>
              <button type="button" class="btn-line" @click="handleOverride(req.id, 'approved')">Approve</button>
            </div>
          </li>
        </ul>
      </section>

      <UiLoadState v-if="calendarError || !calendarReady" :state="calendarError ? 'error' : 'loading'" :message="calendarError" @retry="loadCalendar" />

      <!-- A week: seven columns, or on a phone and a small tablet one day under the other. -->
      <div v-else-if="viewMode === 'week'" class="panel grid divide-y divide-gray-200 lg:grid-cols-7 lg:divide-x lg:divide-y-0">
        <section
          v-for="day in weekDays"
          :key="day.date"
          class="flex min-w-0 gap-3 p-3 lg:min-h-[320px] lg:flex-col lg:gap-2 lg:p-2"
          :class="getBlockForDate(day.date) ? 'bg-red-50' : holidayOn(day.date) ? 'bg-gray-100' : day.isToday ? 'bg-blue-50' : ''"
          :aria-label="formatDate(day.date)"
        >
          <p class="w-12 shrink-0 text-sm lg:w-auto lg:text-center" :class="day.isToday ? 'text-blue-800' : 'text-gray-900'">
            <span class="block text-[13px]" :class="day.isToday ? 'font-semibold' : 'text-gray-600'">{{ day.isToday ? 'Today' : day.dayName }}</span><b class="text-base">{{ day.dayNum }}</b>
          </p>
          <div class="min-w-0 flex-1 space-y-1">
            <UiHolidayBadge v-if="holidayOn(day.date)" :name="holidayOn(day.date)" />
            <p v-if="getBlockForDate(day.date)" class="rounded border border-red-200 bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-red-900">Blocked<template v-if="getBlockForDate(day.date)?.reason">: {{ getBlockForDate(day.date)?.reason }}</template></p>
            <!-- Two lines: on one the time, the part that matters for a partial absence, was cut off. -->
            <div v-for="entry in getEntriesForDate(day.date)" :key="entry.id" class="rounded border px-1.5 py-1 text-xs leading-tight" :class="LOOK[entry.status]">
              <p class="break-words font-semibold">{{ entry.employee_name }}</p>
              <p class="break-words">{{ entryDetail(entry) }}</p>
            </div>
            <p v-if="!getEntriesForDate(day.date).length && !holidayOn(day.date) && !getBlockForDate(day.date)" class="text-[13px] text-gray-600 lg:sr-only">Nobody off</p>
          </div>

          <!-- Hours off for the day, itemised by where they came from.
               These numbers are computed server-side by the SAME accounting the
               approval rule measures against the daily cap (getUsedHoursBreakdown-
               ByDate). The component must never total hours itself — the strip and
               the rule drifting apart is exactly how this area broke twice. -->
          <dl v-if="hoursFor(day.date).total > 0" class="w-24 shrink-0 text-xs leading-snug text-gray-700 lg:w-auto lg:border-t lg:border-gray-200 lg:pt-1.5">
            <template v-for="[key, label] in HOURS" :key="key">
              <div v-if="hoursFor(day.date)[key] > 0" class="flex justify-between gap-2"><dt>{{ label }}</dt><dd class="tabular-nums">{{ fmtHours(hoursFor(day.date)[key]) }}</dd></div>
            </template>
            <div class="flex justify-between gap-2 font-semibold text-gray-900"><dt>Total</dt><dd class="tabular-nums">{{ fmtHours(hoursFor(day.date).total) }}</dd></div>
          </dl>
        </section>
      </div>

      <!-- A month. On a phone a day says how many are off, and opens its week. -->
      <div v-else class="panel overflow-hidden">
        <div class="grid grid-cols-7 border-b border-gray-200 bg-gray-50 text-center text-[13px] text-gray-600">
          <span v-for="d in WEEKDAY_NAMES" :key="d" class="py-2">{{ d }}</span>
        </div>
        <div class="grid grid-cols-7 gap-px bg-gray-200">
          <div
            v-for="day in monthDays"
            :key="day.date"
            class="relative min-h-[64px] min-w-0 p-1 md:min-h-[92px]"
            :class="getBlockForDate(day.date) ? 'bg-red-50' : holidayOn(day.date) ? 'bg-gray-100' : day.isToday ? 'bg-blue-50' : day.isCurrentMonth ? 'bg-white' : 'bg-gray-50'"
          >
            <div class="flex items-center justify-between gap-1 text-xs">
              <span :class="day.isToday ? 'font-bold text-blue-800' : day.isCurrentMonth ? 'text-gray-900' : 'text-gray-600'">{{ day.dayNum }}</span>
              <span v-if="getBlockForDate(day.date)" class="font-semibold text-red-800 max-md:hidden">Blocked</span>
            </div>
            <button type="button" class="absolute inset-0 flex items-end justify-center pb-1.5 text-xs font-semibold text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 md:hidden" :aria-label="`${formatDate(day.date)}: ${getEntriesForDate(day.date).length} off${getBlockForDate(day.date) ? ', blocked' : ''}${holidayOn(day.date) ? `, ${holidayOn(day.date)}` : ''}. Open the week`" @click="openWeek(day.date)">
              <span v-if="getEntriesForDate(day.date).length">{{ getEntriesForDate(day.date).length }} off</span>
              <span v-else-if="getBlockForDate(day.date)" class="text-red-800">No</span>
            </button>
            <div class="space-y-0.5 max-md:hidden">
              <UiHolidayBadge v-if="holidayOn(day.date)" :name="holidayOn(day.date)" />
              <div v-for="entry in monthEntriesFor(day.date)" :key="entry.id" class="rounded border px-1 py-0.5 text-xs leading-tight" :class="LOOK[entry.status]">
                <p class="truncate font-semibold">{{ entry.employee_name }}</p>
                <p class="truncate">{{ entryDetailShort(entry) }}</p>
              </div>
              <button v-if="getEntriesForDate(day.date).length > MONTH_ENTRY_LIMIT" type="button" class="link px-1 text-xs" :aria-expanded="expandedDays.has(day.date)" @click="toggleDayExpanded(day.date)">
                {{ expandedDays.has(day.date) ? 'Show less' : `${getEntriesForDate(day.date).length - MONTH_ENTRY_LIMIT} more` }}
              </button>
            </div>
          </div>
        </div>
      </div>
      <p v-if="!calendarError && calendarReady" class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-gray-700">
        <span v-for="[key, label] in legend" :key="key" class="inline-flex items-center gap-1.5"><span class="h-3 w-3 rounded border" :class="LOOK[key]" aria-hidden="true"></span>{{ label }}</span>
      </p>

      <!-- Every request in the calendar's period, or — while a name is typed — every
           request for matching people, all dates. -->
      <section class="mt-6" aria-labelledby="requests-title">
        <div class="mb-2 flex flex-wrap items-end justify-between gap-3">
          <h2 id="requests-title" class="text-base font-semibold text-gray-900">
            Requests
            <span class="block text-[13px] font-normal text-gray-600">{{ requestSearch.trim() ? `Everyone matching “${requestSearch.trim()}”, all dates${requestsLoading ? ': looking…' : ''}` : dateRangeLabel }}</span>
          </h2>
          <div class="w-full sm:w-60">
            <label for="find-request" class="sr-only">Find a person's requests</label>
            <input id="find-request" v-model="requestSearch" type="search" placeholder="Find a person" autocomplete="off" class="field" />
          </div>
        </div>
        <p v-if="!allRequests.length" class="panel px-4 py-6 text-center text-sm text-gray-600">{{ requestSearch.trim() ? 'No requests from anyone called that.' : 'No requests in this period.' }}</p>
        <div v-else class="panel overflow-hidden">
          <table class="table-std">
            <thead>
              <tr><th class="w-[20%]">Person</th><th class="w-[21%]">What</th><th class="w-[13%]">For</th><th class="w-[14%]">Asked</th><th class="w-[16%]">Status</th><th v-if="isAdmin" class="w-[16%]"><span class="sr-only">Change it</span></th></tr>
            </thead>
            <tbody>
              <tr v-for="req in requestPage" :key="req.id">
                <th scope="row" class="fold-main">{{ req.employee_name }}</th>
                <td>{{ formatRequestType(req.request_type) }}<span v-if="requestTimeLabel(req)" class="sub">{{ requestTimeLabel(req) }}</span></td>
                <td>{{ formatDate(req.request_date) }}</td>
                <td data-label="Asked">{{ formatSubmitted(req.created_at) }}</td>
                <td>
                  <UiBadge :tone="req.status === 'approved' ? 'good' : req.status === 'pending' ? 'act' : 'bad'">{{ STATUS[req.status] ?? req.status }}</UiBadge>
                  <span v-if="req.rejection_reason || req.notes" class="sub">{{ req.rejection_reason || req.notes }}</span>
                </td>
                <td v-if="isAdmin" class="fold-main">
                  <span class="flex flex-wrap gap-x-4">
                    <button v-if="req.status !== 'approved'" type="button" class="link" :aria-label="`Approve ${req.employee_name}'s request`" @click="handleOverride(req.id, 'approved')">Approve</button>
                    <button v-if="req.status !== 'rejected'" type="button" class="link" :aria-label="`Reject ${req.employee_name}'s request`" @click="handleOverride(req.id, 'rejected')">Reject</button>
                    <button type="button" class="link" :aria-label="`Delete ${req.employee_name}'s request`" @click="deleting = req">Delete</button>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="requestPageCount > 1" class="mt-3 flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <button type="button" class="btn-line" :disabled="requestPageIndex === 0" @click="requestPageIndex--">← Newer</button>
          <button type="button" class="btn-line" :disabled="requestPageIndex >= requestPageCount - 1" @click="requestPageIndex++">Older →</button>
          <span class="tabular-nums">{{ requestRange.from }}–{{ requestRange.to }} of {{ allRequests.length }}</span>
        </div>
      </section>
    </div>

    <UiConfirmDialog
      v-if="deleting"
      :title="`Delete ${deleting.employee_name}'s request?`"
      :message="`${formatRequestType(deleting.request_type)}, ${formatDate(deleting.request_date)}. Any time off or shift swap it made goes too.`"
      confirm-label="Delete"
      busy-label="Deleting…"
      danger
      :busy="deleteBusy"
      :error="deleteError"
      @confirm="handleCancel"
      @cancel="deleting = null; deleteError = ''"
    />

    <AuditChangeLogModal
      v-if="showChangeLog"
      title="Request change log"
      subtitle="Every request approved, rejected or deleted by hand, and who did it."
      :entity="['request']"
      @close="showChangeLog = false"
    />

    <PrintPtoCalendar
      v-if="printing"
      :title="dateRangeLabel"
      :team="teamName"
      :days="(viewMode === 'week' ? weekDays : monthDays).map((d) => d.date)"
      :month="viewMode === 'week' ? null : printMonth"
      :entries="printedEntries"
      :holidays="calendarData.closed_days ?? []"
      :open-weekend="printing.openWeekend"
      @done="printing = null"
    />

    <ScheduleRequestsRequestFormModal
      v-if="showRequestModal"
      @close="showRequestModal = false"
      @submitted="onRequestSubmitted"
    />
  </div>
</template>

<script setup lang="ts">
import { ptoTimeLabel, ptoTypeLabel } from '~/utils/ptoDisplay'
import { printedRequest, printedTimeOff, requestTimeLabel, requestTypeLabel as formatRequestType } from '~/utils/requestDisplay'
import { openWeekendDays, type WeekendKey } from '~/utils/requestRuleSettings'
import { isCalendarDate, toLocalISO } from '~/utils/localDate'
import type { PrintedTimeOff } from '~/components/print/PtoCalendar.vue'
import { canLead, canManageTeam, homeLink } from '~/utils/roles'
import type { PageAction } from '~/components/ui/PageHeader.vue'

useHead({ title: 'PTO Calendar' })

const { user } = useAuth()
const { fetchRequests, requests, overrideRequest, cancelRequest } = useScheduleRequests()
const { blockedDates, fetchBlockedDates } = useTeamBlockedDates()

const route = useRoute()
const router = useRouter()
const viewMode = ref<'week' | 'month'>(route.query.view === 'month' ? 'month' : 'week')
const referenceDate = ref(isCalendarDate(route.query.date) ? new Date(`${route.query.date}T12:00:00`) : new Date())
// Only what differs from how the page opens, so the plain address stays "this week".
watch([viewMode, referenceDate], () => {
  const date = toLocalISO(referenceDate.value)
  router.replace({ query: { ...route.query, view: viewMode.value === 'month' ? 'month' : undefined, date: date === todayStr.value ? undefined : date } })
})
const openWeek = (date: string) => {
  referenceDate.value = new Date(`${date}T12:00:00`)
  viewMode.value = 'week'
}
const showRequestModal = ref(false)
const showChangeLog = ref(false)

const actions = computed<PageAction[]>(() => [
  { label: 'Print', run: () => { if (calendarReady.value && !calendarError.value) print() } },
  // Who approved, rejected or deleted what. Supervisors and above.
  ...(canManageTeam(user.value) ? [{ label: 'Change log', run: () => { showChangeLog.value = true } }] : []),
  { label: 'New request', main: true, run: () => { showRequestModal.value = true } },
])

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const STATUS: Record<string, string> = { approved: 'Approved', pending: 'Waiting', rejected: 'Not approved' }
/** An entry's colors, and the same three in the legend. */
const LOOK: Record<string, string> = {
  approved: 'border-green-200 bg-green-100 text-green-900',
  pending: 'border-yellow-300 bg-yellow-100 text-yellow-900',
  leave: 'border-violet-200 bg-violet-100 text-violet-900',
  blocked: 'border-red-200 bg-red-100',
}
// Requests are answered as they're made, so "Waiting" is only in the key when there is one.
const legend = computed<[string, string][]>(() => [
  ['approved', 'Approved'], ...(pendingRequests.value.length ? [['pending', 'Waiting'] as [string, string]] : []), ['leave', 'Leave of absence'], ['blocked', 'Blocked: no requests'],
])
const HOURS = [['approved', 'Approved'], ['callIn', 'Call-ins'], ['manual', 'Added'], ['leave', 'Leave']] as const

const onRequestSubmitted = () => {
  loadCalendar()
}

// Team Lead and above may approve, reject and delete (utils/roles.ts).
const isAdmin = computed(() => canLead(user.value))

// Calendar data from the PTO calendar API
const calendarData = ref<{ pto_days: any[]; leave_days?: any[]; shift_swaps?: any[]; requests: any[]; hours_by_date?: Record<string, DayHours>; closed_days?: { day: string; name: string }[] }>({ pto_days: [], requests: [] })

const todayStr = computed(() => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
})

// Week helpers
const getMonday = (d: Date): Date => {
  const date = new Date(d)
  const day = date.getDay()
  const diff = day === 0 ? -6 : 1 - day
  date.setDate(date.getDate() + diff)
  return date
}

const weekDays = computed(() => {
  const monday = getMonday(referenceDate.value)
  const days = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    days.push({
      date: dateStr,
      dayName: WEEKDAY_NAMES[i],
      dayNum: d.getDate(),
      isToday: dateStr === todayStr.value,
    })
  }
  return days
})

// Month helpers
const monthDays = computed(() => {
  const year = referenceDate.value.getFullYear()
  const month = referenceDate.value.getMonth()
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)

  // Start from Monday of the week containing the 1st
  const startDate = getMonday(firstDay)
  const days = []

  const current = new Date(startDate)
  // Fill 6 weeks (42 days) to always have a complete grid
  for (let i = 0; i < 42; i++) {
    const dateStr = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(current.getDate()).padStart(2, '0')}`
    days.push({
      date: dateStr,
      dayNum: current.getDate(),
      isCurrentMonth: current.getMonth() === month,
      isToday: dateStr === todayStr.value,
    })
    current.setDate(current.getDate() + 1)
  }
  return days
})

/** "Dec 28 to Jan 3, 2027" or "January 2027": on screen and on paper. */
const dateRangeLabel = computed(() => {
  if (viewMode.value === 'month') return referenceDate.value.toLocaleString('en-US', { month: 'long', year: 'numeric' })
  const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${day(weekDays.value[0]!.date)} to ${day(weekDays.value[6]!.date)}, ${weekDays.value[6]!.date.slice(0, 4)}`
})
const todayShown = computed(() => (viewMode.value === 'week' ? weekDays.value : monthDays.value.filter((d) => d.isCurrentMonth)).some((d) => d.isToday))

const dateFrom = computed(() => {
  if (viewMode.value === 'week') return weekDays.value[0]!.date
  return monthDays.value[0]!.date
})

const dateTo = computed(() => {
  if (viewMode.value === 'week') return weekDays.value[6]!.date
  return monthDays.value[monthDays.value.length - 1]!.date
})

// Combined entries for calendar display
interface CalendarEntry {
  id: string
  employee_name: string
  /** 'leave': a day of a leave of absence (Team Setup), not a request. */
  status: 'approved' | 'pending' | 'leave'
  typeLabel: string
  time: string
  notes: string | null
  date: string
}

const entriesByDate = computed(() => {
  const map: Record<string, CalendarEntry[]> = {}

  // From PTO days (all approved)
  for (const pto of calendarData.value.pto_days) {
    const date = pto.pto_date?.split('T')[0] || pto.pto_date
    if (!map[date]) map[date] = []
    map[date].push({
      id: `pto-${pto.id}`,
      employee_name: pto.employee_name || 'Unknown',
      status: 'approved',
      typeLabel: ptoTypeLabel(pto.pto_type),
      time: ptoTimeLabel(pto),
      notes: pto.notes,
      date,
    })
  }

  // Days of a leave of absence. No note: the calendar never says why.
  for (const day of calendarData.value.leave_days ?? []) {
    ;(map[day.pto_date] ??= []).push({
      id: day.id,
      employee_name: day.employee_name || 'Unknown',
      status: 'leave',
      typeLabel: 'Leave of absence',
      time: '',
      notes: null,
      date: day.pto_date,
    })
  }

  // From schedule requests (approved/pending that don't already have a PTO entry)
  const ptoPtoIds = new Set(calendarData.value.pto_days.map((p: any) => p.id))
  for (const req of calendarData.value.requests) {
    // Skip if this request's created_pto_id is already shown as a PTO day
    if (req.created_pto_id && ptoPtoIds.has(req.created_pto_id)) continue
    const date = req.request_date?.split('T')[0] || req.request_date
    if (!map[date]) map[date] = []
    map[date].push({
      id: `req-${req.id}`,
      employee_name: req.employee_name || 'Unknown',
      status: req.status,
      typeLabel: formatRequestType(req.request_type) + (req.request_type === 'shift_swap' && req.requested_shift_name ? ` to ${req.requested_shift_name}` : ''),
      time: requestTimeLabel(req),
      notes: req.notes,
      date,
    })
  }

  // Swaps made with the SS button on the schedule page.
  for (const swap of calendarData.value.shift_swaps ?? []) {
    ;(map[swap.swap_date] ??= []).push({
      id: `swap-${swap.id}`,
      employee_name: swap.employee_name,
      status: 'approved',
      typeLabel: `${formatRequestType('shift_swap')} to ${swap.shift_name}`,
      time: '',
      notes: null,
      date: swap.swap_date,
    })
  }

  return map
})

// ---- Printing the week or month on screen (components/print/PtoCalendar.vue) -----------------
const { fetchSettings } = useTeamSettings()
const { myTeams } = useAuth()
const teamName = computed(() => myTeams.value.find((t) => t.id === user.value?.team_id)?.name ?? '')
const printing = ref<{ openWeekend: WeekendKey[] } | null>(null)
const print = async () => {
  const settings = await fetchSettings()
  printing.value = { openWeekend: openWeekendDays(settings.open_weekend_days) }
}
const printMonth = computed(() => toLocalISO(referenceDate.value).slice(0, 7))
const printedEntries = computed<PrintedTimeOff[]>(() => {
  const day = (d: any) => String(d ?? '').slice(0, 10)
  const { pto_days, leave_days = [], shift_swaps = [], requests: asked } = calendarData.value
  const rows = [...pto_days, ...leave_days].map((p: any) => {
    const what = printedTimeOff(p)
    return { id: `off-${p.id}`, date: day(p.pto_date), employeeId: p.employee_id, name: p.employee_name || 'Unknown', what, allDay: what === 'Off' }
  })
  const booked = new Set(pto_days.map((p: any) => p.id))
  return [
    ...rows,
    ...shift_swaps.map((s: any) => ({ id: `swap-${s.id}`, date: s.swap_date, employeeId: s.employee_id, name: s.employee_name, what: printedRequest({ request_type: 'shift_swap', requested_shift_name: s.shift_name }), allDay: false })),
    ...asked.filter((r: any) => r.status === 'approved' && !booked.has(r.created_pto_id))
      .map((r: any) => ({ id: `req-${r.id}`, date: day(r.request_date), employeeId: r.employee_id, name: r.employee_name || 'Unknown', what: printedRequest(r), allDay: r.request_type === 'pto_full_day' })),
  ]
})

const getEntriesForDate = (date: string): CalendarEntry[] => {
  return entriesByDate.value[date] || []
}

/** The holiday's name when the site is closed that day (server/utils/closedDays.ts). */
const holidayOn = (date: string): string => calendarData.value.closed_days?.find((d) => d.day === date)?.name ?? ''

interface DayHours { approved: number; callIn: number; manual: number; leave: number; total: number }
const NO_HOURS: DayHours = { approved: 0, callIn: 0, manual: 0, leave: 0, total: 0 }

/**
 * Hours off for a date, itemised. Supplied by the API — never derived here, so it
 * cannot disagree with what the approval rule charges against the daily cap.
 */
const hoursFor = (date: string): DayHours => calendarData.value.hours_by_date?.[date] ?? NO_HOURS

/** "8h" / "6.5h" - trailing .0 is noise on a calendar. */
const fmtHours = (h: number): string => `${Number.isInteger(h) ? h : h.toFixed(2).replace(/0$/, '')}h`

/** Week cell second line: what it is, plus when. */
const entryDetail = (e: CalendarEntry): string => (e.time ? `${e.typeLabel} · ${e.time}` : e.typeLabel)

/**
 * Month cell second line. Where there is a time it carries more information than
 * the type does — "leaves 2:00 PM" already implies Leave Early, and a month cell
 * has no room for both.
 */
const entryDetailShort = (e: CalendarEntry): string => e.time || e.typeLabel

/** Entries a month cell shows before "+N more" is expanded. */
const MONTH_ENTRY_LIMIT = 3
const expandedDays = ref<Set<string>>(new Set())

const toggleDayExpanded = (date: string) => {
  // Replace the Set rather than mutating it — Vue does not track Set mutation.
  const next = new Set(expandedDays.value)
  if (next.has(date)) next.delete(date)
  else next.add(date)
  expandedDays.value = next
}

const monthEntriesFor = (date: string): CalendarEntry[] => {
  const all = getEntriesForDate(date)
  return expandedDays.value.has(date) ? all : all.slice(0, MONTH_ENTRY_LIMIT)
}

const blockedByDate = computed(() => {
  const map: Record<string, { reason: string | null }> = {}
  for (const b of blockedDates.value) {
    const d = typeof b.blocked_date === 'string' ? b.blocked_date.split('T')[0] : b.blocked_date
    if (d) map[d] = { reason: b.reason }
  }
  return map
})

const getBlockForDate = (date: string): { reason: string | null } | null => {
  return blockedByDate.value[date] || null
}

// Requests lists
const allRequests = computed(() => requests.value)
const pendingRequests = computed(() => requests.value.filter(r => r.status === 'pending'))

// Search by name. While a term is present the table switches from "this
// period" to "every request for matching people, all dates" — looking someone
// up is only useful if it isn't limited to the week on screen. The calendar
// grid above is unaffected. Debounced so a keystroke doesn't fire a request.
const requestSearch = ref('')
const requestsLoading = ref(false)
let searchTimer: ReturnType<typeof setTimeout> | null = null
watch(requestSearch, () => {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(loadRequests, 250)
})
onBeforeUnmount(() => { if (searchTimer) clearTimeout(searchTimer) })

// Paged, REQUESTS_PAGE_SIZE rows at a time. Purely a display concern; the API
// already returns newest first.
const REQUESTS_PAGE_SIZE = 15
const requestPageIndex = ref(0)
const requestPageCount = computed(() => Math.max(1, Math.ceil(allRequests.value.length / REQUESTS_PAGE_SIZE)))
const requestPage = computed(() => {
  const start = requestPageIndex.value * REQUESTS_PAGE_SIZE
  return allRequests.value.slice(start, start + REQUESTS_PAGE_SIZE)
})
const requestRange = computed(() => {
  const total = allRequests.value.length
  const from = total ? requestPageIndex.value * REQUESTS_PAGE_SIZE + 1 : 0
  return { from, to: Math.min(from + REQUESTS_PAGE_SIZE - 1, total) }
})
// A fresh list (new period, new search, an approve/delete) starts on page one.
watch(requests, () => { requestPageIndex.value = 0 })

const formatDate = (dateStr: string | null | undefined) => {
  if (!dateStr) return ''
  const datePart = dateStr.split('T')[0]!
  const [y, m, d] = datePart.split('-').map(Number)
  if (!y || !m || !d) return dateStr
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// When the request was submitted. schedule_requests.created_at has always recorded
// this; it just wasn't surfaced anywhere. Rendered in the viewer's local timezone —
// the column is stored as timestamptz, so the conversion is correct.
const formatSubmitted = (ts: string | null | undefined) => {
  if (!ts) return '—'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-US', {
    month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit',
  })
}

// pto_days time detail now comes from the shared helper (utils/ptoDisplay), so
// the calendar and the display board can't drift on how they read a record.

// Request type / time labels come from utils/requestDisplay so the tables here
// and the request modal cannot drift on how they read a request row.

const navigate = (direction: number) => {
  const d = new Date(referenceDate.value)
  if (viewMode.value === 'week') {
    d.setDate(d.getDate() + direction * 7)
  } else {
    // The 1st: a month after January 31 would be in March.
    d.setDate(1)
    d.setMonth(d.getMonth() + direction)
  }
  referenceDate.value = d
}

const goToToday = () => {
  referenceDate.value = new Date()
}

/** The Requests table: this period, or every request for a searched name. */
const loadRequests = async () => {
  const q = requestSearch.value.trim()
  requestsLoading.value = true
  try {
    await (q ? fetchRequests({ q }) : fetchRequests({ date_from: dateFrom.value, date_to: dateTo.value }))
  } finally {
    requestsLoading.value = false
  }
}

const calendarError = ref('')
/** The dates the calendar holds. Others on screen are still loading, never "nobody off". */
const loadedDates = ref('')
const wantedDates = computed(() => `${dateFrom.value} ${dateTo.value}`)
const calendarReady = computed(() => loadedDates.value === wantedDates.value)
const loadCalendar = async () => {
  calendarError.value = ''
  const wanted = wantedDates.value
  try {
    const [calData] = await Promise.all([
      $fetch<{ pto_days: any[]; leave_days: any[]; requests: any[] }>('/api/pto-calendar', {
        params: { date_from: dateFrom.value, date_to: dateTo.value },
      }),
      loadRequests(),
      fetchBlockedDates(),
    ])
    if (wanted !== wantedDates.value) return // gone on to other dates while this loaded
    calendarData.value = calData
    loadedDates.value = wanted
  } catch (e: any) {
    // Uncaught, this left a blank week that read as "nobody is off". A 401 is
    // handled by the sign-in prompt (plugins/session.client.ts); say anything else.
    if (e?.statusCode !== 401 && e?.status !== 401) {
      calendarError.value = `Couldn't load the calendar: ${e?.data?.message || e?.message || 'unknown error'}`
    }
  }
}

// Admin actions. A failure used to do nothing visible: the comment said "error shown
// by composable", but this page never showed that error (Sep 2026 audit).
const toast = useToast()
const failed = (what: string, e: any) => {
  if (e?.statusCode === 401 || e?.status === 401) return // the sign-in prompt handles it
  toast.error(`Couldn't ${what}: ${e?.data?.message || e?.message || 'unknown error'}`)
}

const handleOverride = async (id: string, status: string) => {
  try {
    await overrideRequest(id, { status })
    await loadCalendar()
  } catch (e: any) {
    failed(status === 'approved' ? 'approve the request' : 'reject the request', e)
  }
}

/** The request whose Delete was pressed, until it's confirmed. */
const deleting = ref<any | null>(null)
const deleteBusy = ref(false)
const deleteError = ref('')
const handleCancel = async () => {
  deleteBusy.value = true
  deleteError.value = ''
  try {
    await cancelRequest(deleting.value.id)
    deleting.value = null
    await loadCalendar()
  } catch (e: any) {
    deleteError.value = e?.data?.message || e?.message || "It wasn't deleted."
  } finally {
    deleteBusy.value = false
  }
}

// Reload when view or date changes
watch([dateFrom, dateTo], () => {
  loadCalendar()
})

onMounted(() => {
  loadCalendar()
})
</script>
