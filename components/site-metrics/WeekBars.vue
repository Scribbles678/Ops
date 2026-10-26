<!--
  Absence rate by week: planned (blue) under unplanned (orange), one stacked bar per
  week. The whole site on the page, one team in the team detail panel.
-->
<template>
  <div>
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h3 class="flex items-center gap-1 text-base font-bold text-gray-900">{{ title }}<slot name="help" /></h3>
      <div class="flex gap-4 text-sm text-gray-700">
        <span class="flex items-center gap-1.5"><span class="h-3 w-3 rounded-sm bg-[#2a78d6]" aria-hidden="true"></span>Planned</span>
        <span class="flex items-center gap-1.5"><span class="h-3 w-3 rounded-sm bg-[#eb6834]" aria-hidden="true"></span>Unplanned</span>
      </div>
    </div>
    <p v-if="!hasData" class="mt-3 text-sm text-gray-500">No scheduled hours in this period.</p>
    <div v-else class="mt-3 flex gap-2">
      <div
        class="flex w-9 flex-col justify-between text-right text-[11px] text-gray-500"
        :style="{ height: `${height}px`, marginTop: '-6px' }"
        aria-hidden="true"
      >
        <span v-for="t in ticks" :key="t">{{ t }}%</span>
      </div>
      <div class="relative min-w-0 flex-1">
        <div
          v-for="(t, i) in ticks"
          :key="t"
          class="absolute inset-x-0 border-t"
          :class="i === ticks.length - 1 ? 'border-gray-400' : 'border-dashed border-gray-200'"
          :style="{ top: `${(i / (ticks.length - 1)) * height}px` }"
        ></div>
        <ul class="relative flex justify-around gap-1" :aria-label="title">
          <li
            v-for="w in bars"
            :key="w.start"
            :title="w.tip"
            class="flex min-w-0 flex-1 flex-col items-center gap-1.5"
          >
            <span class="sr-only">{{ w.tip }}</span>
            <div class="flex w-full max-w-[26px] flex-col justify-end gap-[2px]" :style="{ height: `${height}px` }" aria-hidden="true">
              <div class="rounded-t bg-[#eb6834]" :style="{ height: `${w.unplannedPx}px` }"></div>
              <div class="bg-[#2a78d6]" :style="{ height: `${w.plannedPx}px` }"></div>
            </div>
            <span class="whitespace-nowrap text-[11px] text-gray-600" aria-hidden="true">{{ w.label }}</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { WeekPoint } from '~/utils/siteMetricsTypes'
import { fmtPct, shortDay } from '~/utils/siteMetricsDisplay'

const props = withDefaults(defineProps<{ weeks: WeekPoint[]; title: string; height?: number }>(), { height: 200 })

/** The axis steps in 4-point increments, up to the tallest week (at least 8%). */
const TICK_STEP = 4
const MIN_TOP = 8
const top = computed(() => {
  const tallest = Math.max(0, ...props.weeks.map((w) => (w.plannedPct ?? 0) + (w.unplannedPct ?? 0)))
  return Math.max(MIN_TOP, Math.ceil(tallest / TICK_STEP) * TICK_STEP)
})
const ticks = computed(() => {
  const out: number[] = []
  for (let t = top.value; t >= 0; t -= TICK_STEP) out.push(t)
  return out
})
const hasData = computed(() => props.weeks.some((w) => w.plannedPct !== null))
// Many weeks (a year to date): label every few so the dates don't run together.
const labelEvery = computed(() => Math.max(1, Math.ceil(props.weeks.length / 13)))
const bars = computed(() =>
  props.weeks.map((w, i) => ({
    start: w.start,
    label: i % labelEvery.value === 0 ? shortDay(w.start) : '',
    plannedPx: ((w.plannedPct ?? 0) / top.value) * props.height,
    unplannedPx: ((w.unplannedPct ?? 0) / top.value) * props.height,
    tip: `Week of ${shortDay(w.start)}: planned ${fmtPct(w.plannedPct)}, unplanned ${fmtPct(w.unplannedPct)}`,
  }))
)
</script>
