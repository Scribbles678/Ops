<!-- Attendance: every start of shift, what went wrong with its points on one list, time off and requests. -->
<template>
  <div class="space-y-4">
    <div class="grid items-start gap-4" :class="data.standUps ? 'lg:grid-cols-2' : ''">
      <EmployeeAttendanceCalendar v-if="data.standUps" :key="data.employee.id" :stand-ups="data.standUps" />

      <section class="panel p-4 text-sm text-gray-900">
        <div class="mb-1 flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 class="text-base font-semibold">{{ data.standUps ? 'Late, missed and points' : 'Call-ins and points' }}</h3>
          <button type="button" class="link" @click="emit('point', {})">Point for another day</button>
        </div>
        <p v-if="!rows.length" class="text-gray-600">Nothing in this period.</p>
        <ul v-else class="divide-y divide-gray-200">
          <li v-for="r in shown" :key="r.key">
            <div class="flex items-center justify-between gap-3">
              <button type="button" class="min-h-[44px] min-w-0 flex-1 py-2 text-left hover:text-blue-700 sm:min-h-[40px]" :aria-expanded="opened === r.key" @click="opened = opened === r.key ? '' : r.key">
                <b>{{ dayName(r.date) }}</b> {{ r.text }}<span v-if="r.note" class="break-words text-gray-600"> · {{ r.note }}</span>
              </button>
              <span class="flex flex-none items-center gap-1.5">
                <UiBadge v-for="p in r.points" :key="p.id" tone="act">{{ pointsText(p.points) }}</UiBadge>
                <UiBadge v-if="r.sick" tone="info">Protected sick</UiBadge>
                <button v-if="r.next === 'call_in'" type="button" class="link" :aria-label="`Record a call-in for ${dayName(r.date)}`" @click="emit('callIn', r.date)">Record a call-in</button>
                <button v-else-if="r.next === 'point'" type="button" class="link" :aria-label="`Give a point for ${dayName(r.date)}`" @click="emit('point', r.mark ? pointForStandUp(r.mark) : { date: r.date, about: r.text, points: 1 })">Give a point</button>
                <span v-else-if="!r.points.length && !r.sick" class="text-[13px] text-gray-600">{{ LATE_GRACE_MINUTES }} min or less</span>
              </span>
            </div>
            <div v-if="opened === r.key" class="space-y-1 pb-3 text-[13px] text-gray-600">
              <p v-if="r.mark" class="flex flex-wrap items-center justify-between gap-x-3">
                <span class="min-w-0">{{ r.mark.shift }} shift. Not here at {{ siteTime(r.mark.notHereAt!, data.timeZone) }}<template v-if="r.mark.hereAt">, here at {{ siteTime(r.mark.hereAt, data.timeZone) }}</template>{{ r.mark.by ? `, marked by ${r.mark.by}` : '' }}.</span>
                <button type="button" class="link" @click="emit('remove', removeMark(r))">Remove the mark</button>
              </p>
              <p v-for="p in r.points" :key="p.id" class="flex flex-wrap items-center justify-between gap-x-3">
                <span class="min-w-0 break-words">{{ pointsText(p.points) }}{{ p.logged_by ? `, given by ${p.logged_by}` : '' }}{{ p.notes ? `: ${p.notes}` : '' }}</span>
                <button type="button" class="link" @click="emit('remove', removePoint(p))">Remove the point</button>
              </p>
              <p v-if="!r.mark && !r.points.length">Recorded as a call-in. Change it on the Schedule page for that day.</p>
            </div>
          </li>
        </ul>
        <button v-if="rows.length > FIRST_ROWS" type="button" class="link" @click="all = !all">{{ all ? 'Show fewer' : `Show all ${rows.length}` }}</button>
        <p v-if="rows.length" class="mt-2 text-[13px] text-gray-600">Press a day to see who recorded it, or to remove a mistake. <b v-if="pattern" class="text-gray-900">{{ pattern }}</b></p>
      </section>
    </div>

    <EmployeeTimeOffTaken :data="data" :listed="requests" @list="requests = !requests" />
    <EmployeeRequestList v-if="requests" :rows="data.activity" />
  </div>
</template>

<script setup lang="ts">
import { LATE_GRACE_MINUTES } from '~/utils/attendance'
import { attendanceRows, dayName, standUpText, mostlyOneDay, pointForStandUp, pointsText, siteTime, type AttendancePoint, type AttendanceRow, type OverviewData, type PointFor, type Removal } from '~/utils/employeeOverview'

const props = defineProps<{ data: OverviewData }>()
/** The list of every request is open. */
const requests = defineModel<boolean>('requests', { default: false })
const emit = defineEmits<{ point: [about: PointFor]; callIn: [date: string]; remove: [what: Removal] }>()

const FIRST_ROWS = 12
const all = ref(false)
const opened = ref('')
const callIns = computed(() => props.data.activity.filter((a) => a.kind === 'call_in'))
const rows = computed(() => attendanceRows(props.data.standUps?.entries ?? [], callIns.value, props.data.attendancePoints.entries))
const shown = computed(() => (all.value ? rows.value : rows.value.slice(0, FIRST_ROWS)))
const pattern = computed(() => mostlyOneDay(props.data.activity.filter((a) => a.unplanned && a.date <= props.data.today).map((a) => a.date), 'unplanned absences'))
watch(() => props.data.employee.id, () => { all.value = false; opened.value = '' })

const removeMark = (r: AttendanceRow): Removal => ({
  title: 'Remove this mark?', message: 'For a mark made by mistake. It is written in the change log.',
  detail: `${dayName(r.date)}: ${standUpText(r.mark!.meaning)}`, url: `/api/attendance/marks/${r.mark!.id}`,
})
const removePoint = (p: AttendancePoint): Removal => ({
  title: 'Remove this point?', message: 'It comes off the total. This cannot be undone.',
  detail: `${pointsText(p.points)}, ${dayName(p.point_date)}`, sub: p.notes || (p.logged_by ? `Given by ${p.logged_by}` : undefined), url: `/api/attendance-points/${p.id}`,
})
</script>
