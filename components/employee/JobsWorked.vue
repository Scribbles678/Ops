<!-- The jobs they were on the schedule for, most hours first. -->
<template>
  <section class="panel p-4">
    <div class="mb-2 flex items-baseline justify-between gap-3">
      <h3 class="text-base font-semibold text-gray-900">Jobs on the schedule</h3>
      <span class="text-right text-[13px] text-gray-600">{{ data.summary.functionsWorked }} of {{ data.summary.functionsTrained }} trained</span>
    </div>
    <p v-if="!jobs.length" class="text-sm text-gray-600">Not on a schedule in this period.</p>
    <template v-else>
      <ul class="divide-y divide-gray-200">
        <li v-for="j in first ? jobs.slice(0, first) : jobs" :key="j.id" class="grid grid-cols-[6.5rem_minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-sm">
          <b class="min-w-0 break-words text-gray-900">{{ j.name }}</b>
          <span class="h-3 rounded-r bg-blue-600" :style="{ width: `${(j.hours / jobs[0]!.hours) * 100}%` }" aria-hidden="true"></span>
          <span class="w-24 text-right tabular-nums text-gray-900">{{ hoursText(j.hours) }} <span class="text-gray-600">{{ Math.round(j.share) }}%</span></span>
        </li>
      </ul>
      <button v-if="first && jobs.length > first" type="button" class="link text-sm" @click="emit('all')">All {{ jobs.length }} jobs</button>
      <p v-else class="mt-1 text-[13px] text-gray-600">{{ countOf(data.summary.daysScheduled, 'day') }}, {{ hoursText(data.summary.hoursScheduled) }}, {{ leaveDay(data.summary.firstDate!, true) }}<template v-if="data.summary.lastDate !== data.summary.firstDate"> to {{ leaveDay(data.summary.lastDate!, true) }}</template></p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { hoursText, type OverviewData } from '~/utils/employeeOverview'
import { leaveDay } from '~/utils/leaveDisplay'
import { countOf } from '~/utils/siteMetricsDisplay'

const props = defineProps<{ data: OverviewData; /** Only this many, with a link to the rest. */ first?: number }>()
const emit = defineEmits<{ all: [] }>()
const jobs = computed(() => props.data.workMix)
</script>
