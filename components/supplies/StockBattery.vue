<!--
  How long what's on hand lasts, as a battery of four bars. One bar is as many weeks as the
  site chose in Supplies → Settings. The color is the level too: orders on the way don't count
  (utils/supplyStatus.ts batteryOf). Hover for the days it lasts and what's on order.
-->
<template>
  <span class="inline-flex items-center align-middle" role="img" :aria-label="label" :title="label">
    <span class="inline-flex gap-0.5 rounded border-[1.5px] p-0.5" :class="COLORS[tone].line">
      <span v-for="i in BATTERY_BARS" :key="i" class="h-[13px] w-2 rounded-[1.5px]" :class="i <= bars ? COLORS[tone].bar : 'bg-gray-200'"></span>
    </span>
    <span class="h-[7px] w-[3px] rounded-r-sm" :class="COLORS[tone].bar"></span>
  </span>
</template>

<script setup lang="ts">
import { BATTERY_BARS } from '~/utils/supplyMath'

defineProps<{ bars: number; tone: 'good' | 'act' | 'bad'; label: string }>()
const COLORS = {
  good: { line: 'border-green-800', bar: 'bg-green-800' },
  act: { line: 'border-orange-700', bar: 'bg-orange-700' },
  bad: { line: 'border-red-800', bar: 'bg-red-800' },
}
</script>
