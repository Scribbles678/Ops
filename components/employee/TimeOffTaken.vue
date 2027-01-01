<!-- Time off taken in the period, planned and unplanned by Site Metrics' rule, and their requests in one line. -->
<template>
  <section class="panel p-4 text-sm text-gray-900">
    <div class="mb-2 flex items-baseline justify-between gap-3">
      <h3 class="text-base font-semibold">Time off taken</h3>
      <span v-if="data.summary.bookedCount" class="text-right text-[13px] text-gray-600">{{ hoursText(data.summary.bookedHours) }} booked ahead</span>
    </div>
    <ul class="divide-y divide-gray-200">
      <li v-for="g in groups" :key="g.name" class="flex items-start justify-between gap-3 py-2.5">
        <div class="min-w-0">
          <span class="flex items-center gap-1"><b>{{ g.name }}</b><UiHelpButton v-if="g.help" v-bind="g.help" /></span>
          <span class="block text-gray-600">{{ g.kinds.length ? g.kinds.map((k) => `${ptoTypeLabel(k.kind)}${k.count > 1 ? ` ×${k.count}` : ''}`).join(', ') : 'None' }}</span>
          <span v-if="g.sickHours" class="block text-gray-600">{{ hoursText(g.sickHours) }} of it protected sick time</span>
        </div>
        <span class="flex-none text-right font-semibold tabular-nums">{{ hoursText(g.hours) }}<template v-if="g.pct !== null"> · {{ fmtPct(g.pct) }}</template></span>
      </li>
      <li class="flex flex-wrap items-center justify-between gap-x-3 py-2.5">
        <span class="min-w-0"><b>Requests</b> <span class="text-gray-600">{{ requests }}</span></span>
        <button v-if="data.activity.length" type="button" class="link" :aria-expanded="listed" @click="emit('list')">{{ listed ? 'Hide the list' : data.attendance.requestsSubmitted ? 'Show every request' : 'Show every day off' }}</button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { absenceHelp, hoursText, type OverviewData } from '~/utils/employeeOverview'
import { ptoTypeLabel } from '~/utils/ptoDisplay'
import { countOf, fmtPct } from '~/utils/siteMetricsDisplay'

const props = defineProps<{ data: OverviewData; /** The list of requests is open below. */ listed?: boolean }>()
const emit = defineEmits<{ list: [] }>()

const groups = computed(() => [
  { name: 'Planned', ...props.data.attendance.planned, pct: props.data.rates?.person.plannedPct ?? null, help: absenceHelp('planned', props.data) },
  { name: 'Unplanned', ...props.data.attendance.unplanned, pct: props.data.rates?.person.unplannedPct ?? null, help: absenceHelp('unplanned', props.data) },
])
const requests = computed(() => {
  const a = props.data.attendance
  if (!a.requestsSubmitted) return 'none'
  const waiting = a.requestsSubmitted - a.requestsApproved - a.requestsRejected
  return [
    `${a.requestsApproved} approved`, a.requestsRejected ? `${a.requestsRejected} rejected` : '', waiting ? `${waiting} waiting` : '',
    a.avgNoticeBusinessDays !== null ? `asked ${countOf(a.avgNoticeBusinessDays, 'working day')} ahead on average` : '',
  ].filter(Boolean).join(', ')
})
</script>
