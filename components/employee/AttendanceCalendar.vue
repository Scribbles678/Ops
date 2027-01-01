<!-- Every start of shift, a week to a row, newest first. Supervisors and up. docs/PTO-AND-REQUESTS.md -->
<template>
  <section class="panel p-3 sm:p-4">
    <div class="mb-2 flex flex-wrap items-center justify-between gap-x-3">
      <h3 class="flex items-center gap-1 text-base font-semibold text-gray-900">Start of shift, day by day <UiHelpButton title="Start of shift" :how="ON_TIME_HELP" /></h3>
      <span class="text-[13px] text-gray-600">{{ standUps.onTime }} on time · {{ standUps.late }} late · {{ standUps.notHere }} not here</span>
    </div>
    <p v-if="!calendar.weeks.length" class="text-sm text-gray-600">No attendance in this period yet. It fills in from Take attendance on the Schedule page.</p>
    <template v-else>
      <table class="w-full table-fixed border-separate border-spacing-[3px] text-center text-xs">
        <thead>
          <tr class="text-gray-900"><th class="w-11 sm:w-14"><span class="sr-only">Week of</span></th><th v-for="c in calendar.columns" :key="c" scope="col" class="font-semibold">{{ WEEKDAY_NAMES[c]!.slice(0, 3) }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="(w, i) in calendar.weeks" v-show="all || i < FIRST_WEEKS.wide" :key="w.start" :class="!all && i >= FIRST_WEEKS.phone ? 'max-sm:hidden' : ''">
            <th scope="row" class="whitespace-nowrap text-left font-normal text-gray-600">{{ leaveDay(w.start) }}</th>
            <td v-for="(d, k) in w.days" :key="k" class="h-7 rounded px-0 leading-tight" :class="d ? LOOKS[lookOf(d)].box : ''">
              <template v-if="d"><span aria-hidden="true">{{ d.state === 'late' ? `${d.minutes} min` : LOOKS[d.state].text }}</span><span class="sr-only">{{ d.state === 'late' ? `${d.minutes} min late` : LOOKS[d.state].says }}</span></template>
            </td>
          </tr>
        </tbody>
      </table>
      <p class="mt-2 text-[13px] text-gray-600">✓ on time, – no attendance taken. Darker orange is over {{ LATE_GRACE_MINUTES }} minutes. <b v-if="pattern" class="text-gray-900">{{ pattern }}</b></p>
      <button v-if="calendar.weeks.length > FIRST_WEEKS.phone" type="button" class="link text-sm" :class="calendar.weeks.length > FIRST_WEEKS.wide ? '' : 'sm:hidden'" @click="all = !all">{{ all ? 'Show fewer weeks' : `Show all ${calendar.weeks.length} weeks` }}</button>
    </template>
  </section>
</template>

<script setup lang="ts">
import { LATE_GRACE_MINUTES } from '~/utils/attendance'
import { calendarWeeks, mostlyOneDay, ON_TIME_HELP, type AttendanceDay, type OverviewData } from '~/utils/employeeOverview'
import { leaveDay } from '~/utils/leaveDisplay'
import { WEEKDAY_NAMES } from '~/utils/supplyMath'

const props = defineProps<{ standUps: NonNullable<OverviewData['standUps']> }>()

/** Weeks shown before "Show all": a quarter on a desk, what fits a screen on a phone. */
const FIRST_WEEKS = { phone: 6, wide: 13 }
const all = ref(false)
const calendar = computed(() => calendarWeeks(props.standUps.days))
const pattern = computed(() => mostlyOneDay(props.standUps.entries.filter((s) => s.meaning.kind === 'late').map((s) => s.date), 'late days'))

/** The \u00ad lets a word break in two where a phone's box is narrower than it. */
const LOOKS = {
  on_time: { box: 'bg-green-50 text-green-800', text: '✓', says: 'On time' },
  late: { box: 'bg-orange-100 text-orange-900', text: '', says: '' },
  very_late: { box: 'bg-orange-300 font-bold text-orange-950', text: '', says: '' },
  not_here: { box: 'bg-red-700 font-bold text-white', text: 'Not here', says: 'Not here' },
  call_in: { box: 'bg-red-100 text-red-900', text: 'Call-in', says: 'Call-in' },
  off: { box: 'bg-blue-100 text-blue-900', text: 'Day off', says: 'Day off' },
  leave: { box: 'bg-violet-100 text-violet-900', text: 'Leave', says: 'On leave' },
  closed: { box: 'bg-gray-700 text-white', text: 'Holi\u00adday', says: 'Holiday' },
  not_taken: { box: 'bg-gray-100 text-gray-600', text: '–', says: 'No attendance taken' },
} as const
const lookOf = (d: AttendanceDay): keyof typeof LOOKS => (d.state === 'late' && (d.minutes ?? 0) > LATE_GRACE_MINUTES ? 'very_late' : d.state)
</script>
