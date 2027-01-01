<!--
  One person's errors per 100 scheduled hours, by job, beside their team's. Worked out by the
  server (personErrorRate in server/utils/errorLog.ts); this only shows it. docs/ERROR-LOG.md
-->
<template>
  <div class="space-y-3 text-sm text-gray-900">
    <p v-if="!rate" class="text-gray-600">The error rate shows here once a Supervisor uploads the error log.</p>
    <template v-else>
      <div v-if="rate.rate !== null" class="flex flex-wrap items-end gap-x-8 gap-y-2">
        <p><b class="block text-4xl leading-none tabular-nums">{{ rate.rate.toFixed(1) }}</b><span class="mt-1 block text-[13px]">errors per 100 hours</span></p>
        <p class="text-gray-600"><b class="block text-2xl leading-none tabular-nums">{{ rate.teamRate!.toFixed(1) }}</b><span class="mt-1 block text-[13px]">team, doing the same jobs</span></p>
        <p class="text-gray-600">{{ countOf(rate.errors, 'error') }} in {{ countOf(rate.hours, 'hour') }}</p>
      </div>
      <p v-else class="text-gray-600">No rate for this period: {{ countOf(rate.hours, 'scheduled hour') }} on jobs in the error log, and it takes {{ MIN_HOURS }} to be fair.</p>

      <ul v-if="rate.jobs.length" class="divide-y divide-gray-200 border-y border-gray-200">
        <li v-for="j in rate.jobs" :key="j.jobId" class="grid grid-cols-1 items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[9.5rem_minmax(0,1fr)_7.5rem]">
          <p class="min-w-0 break-words"><b class="text-[15px]">{{ j.job }}</b><span class="block text-[13px] text-gray-600">{{ countOf(j.errors, 'error') }}, {{ countOf(j.hours, 'hour') }}</span></p>
          <div v-if="j.rate !== null" class="space-y-1">
            <p v-for="b in [{ rate: j.rate, mine: true }, { rate: j.teamRate!, mine: false }]" :key="String(b.mine)" class="flex items-center gap-2">
              <span class="h-3 flex-none rounded-r" :class="b.mine ? 'bg-blue-600' : 'bg-gray-400'" :style="{ width: barWidth(b.rate) }" aria-hidden="true"></span>
              <b v-if="b.mine" class="tabular-nums">{{ b.rate.toFixed(1) }}</b>
              <span v-else class="whitespace-nowrap tabular-nums text-gray-600">{{ b.rate.toFixed(1) }} team</span>
            </p>
          </div>
          <p v-else class="text-[13px] text-gray-600">Too few hours to compare fairly</p>
          <p class="sm:text-right"><UiBadge :tone="VERDICT[j.verdict ?? 'none'].tone">{{ VERDICT[j.verdict ?? 'none'].word }}</UiBadge></p>
        </li>
      </ul>

      <p v-if="rate.months.length > 1"><b>By month:</b> {{ rate.months.slice(-12).map((m) => `${monthName(m.month)} ${m.rate.toFixed(1)}`).join(', ') }}</p>
      <p class="text-[13px] text-gray-600">
        Counted through {{ dayLabel(rate.through) }}, the last day in the uploaded log.
        <template v-if="rate.notCounted">{{ countOf(rate.notCounted, 'error') }} in the list below {{ rate.notCounted === 1 ? "isn't" : "aren't" }} in the rate: no job, no scheduled hours on it, or a day the log doesn't cover.</template>
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { MIN_HOURS, type ErrorRate } from '~/utils/errorRate'
import { dayLabel } from '~/utils/supplyMath'
import { countOf } from '~/utils/siteMetricsDisplay'

const props = defineProps<{ rate: (ErrorRate & { through: string; notCounted: number }) | null }>()

const VERDICT = {
  more: { tone: 'act', word: 'More errors' },
  fewer: { tone: 'good', word: 'Fewer errors' },
  same: { tone: 'none', word: 'About the same' },
  none: { tone: 'none', word: 'Not rated' },
} as const
/** The longest bar leaves room for its number. */
const LONGEST_BAR = 70
const most = computed(() => Math.max(...(props.rate?.jobs ?? []).flatMap((j) => [j.rate ?? 0, j.teamRate ?? 0]), 0.1))
const barWidth = (r: number) => `${(r / most.value) * LONGEST_BAR}%`
const monthName = (ym: string) => {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const years = new Set(props.rate!.months.slice(-12).map((x) => x.month.slice(0, 4)))
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', years.size > 1 ? { month: 'short', year: '2-digit' } : { month: 'short' })
}
</script>
