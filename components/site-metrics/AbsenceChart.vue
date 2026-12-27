<!--
  Site Metrics: the absence rate by week, or by month for a long period — planned (blue)
  under unplanned (orange), one stacked bar each. Pointing at, tapping or tabbing to a bar
  says its two numbers under the chart, so they can be read on a phone too.
-->
<template>
  <div>
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h2 class="flex items-center gap-1 text-base font-semibold text-gray-900">{{ title }}<slot name="help" /></h2>
      <div class="flex gap-4 text-sm text-gray-700">
        <span class="flex items-center gap-1.5"><span class="h-3 w-3 rounded-sm bg-[#2a78d6]" aria-hidden="true"></span>Planned</span>
        <span class="flex items-center gap-1.5"><span class="h-3 w-3 rounded-sm bg-[#eb6834]" aria-hidden="true"></span>Unplanned</span>
      </div>
    </div>
    <p v-if="!tallest" class="mt-3 text-sm text-gray-600">{{ trend.points.some((p) => p.plannedPct !== null) ? 'No time off recorded in this period.' : 'No scheduled hours in this period.' }}</p>
    <template v-else>
      <div class="mt-4 flex gap-2">
        <div class="-mt-2 flex w-8 shrink-0 flex-col justify-between text-right text-xs text-gray-600" :style="{ height: `${HEIGHT + 16}px` }" aria-hidden="true">
          <span v-for="t in ticks" :key="t">{{ t }}%</span>
        </div>
        <div class="relative min-w-0 flex-1">
          <div
            v-for="(t, i) in ticks"
            :key="t"
            class="absolute inset-x-0 border-t"
            :class="i === ticks.length - 1 ? 'border-gray-400' : 'border-dashed border-gray-200'"
            :style="{ top: `${(i / (ticks.length - 1)) * HEIGHT}px` }"
          ></div>
          <ul class="relative flex" :aria-label="title">
            <li v-for="(b, i) in bars" :key="b.start" class="flex min-w-0 flex-1 flex-col items-center">
              <button
                type="button"
                :aria-label="b.says"
                class="flex w-full flex-col items-center justify-end gap-[2px] rounded-t px-[15%] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                :class="read === i ? 'bg-gray-100' : ''"
                :style="{ height: `${HEIGHT}px` }"
                @mouseenter="read = i"
                @focus="read = i"
                @click="read = i"
              >
                <span class="block w-full max-w-[28px] rounded-t bg-[#eb6834]" :style="{ height: `${b.unplannedPx}px` }"></span>
                <span class="block w-full max-w-[28px] bg-[#2a78d6]" :style="{ height: `${b.plannedPx}px` }"></span>
              </button>
              <!-- As many labels as a phone has room for; all of them from 640 px. -->
              <span class="mt-1 whitespace-nowrap text-xs text-gray-600" :class="i % phoneEvery ? 'max-sm:invisible' : ''" aria-hidden="true">{{ b.label }}</span>
            </li>
          </ul>
        </div>
      </div>
      <p class="mt-2 min-h-[20px] text-sm" :class="read === null ? 'text-gray-600' : 'font-medium text-gray-900'">{{ read === null ? 'Pick a bar to see its numbers.' : bars[read]?.says }}</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { SiteMetrics } from '~/utils/siteMetricsTypes'
import { fmtPct, monthName, shortDay } from '~/utils/siteMetricsDisplay'

const props = defineProps<{ trend: SiteMetrics['trend'] }>()
const byMonth = computed(() => props.trend.by === 'month')
const title = computed(() => `Absence rate by ${props.trend.by}`)

const HEIGHT = 200
/** The axis goes up in steps of 4 points, to the tallest bar (at least 8%). */
const TICK_STEP = 4
const MIN_TOP = 8
const tallest = computed(() => Math.max(0, ...props.trend.points.map((p) => (p.plannedPct ?? 0) + (p.unplannedPct ?? 0))))
const top = computed(() => Math.max(MIN_TOP, Math.ceil(tallest.value / TICK_STEP) * TICK_STEP))
const ticks = computed(() => Array.from({ length: top.value / TICK_STEP + 1 }, (_, i) => top.value - i * TICK_STEP))

/** Labels a 320 px phone has room for: "Jan" is narrower than "Nov 30". */
const PHONE_LABELS = { month: 8, week: 5 }
const phoneEvery = computed(() => Math.max(1, Math.ceil(props.trend.points.length / PHONE_LABELS[props.trend.by])))

const bars = computed(() =>
  props.trend.points.map((p) => ({
    start: p.start,
    label: byMonth.value ? monthName(p.start, 'short') : shortDay(p.start),
    plannedPx: ((p.plannedPct ?? 0) / top.value) * HEIGHT,
    unplannedPx: ((p.unplannedPct ?? 0) / top.value) * HEIGHT,
    says: `${byMonth.value ? `${monthName(p.start)} ${p.start.slice(0, 4)}` : `Week from ${shortDay(p.start)}`}: planned ${fmtPct(p.plannedPct)}, unplanned ${fmtPct(p.unplannedPct)}`,
  }))
)
/** The bar whose numbers are under the chart. */
const read = ref<number | null>(null)
watch(() => props.trend, () => { read.value = null })
</script>
