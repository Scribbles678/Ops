<!--
  Under a supply's min and max where they're typed: what the app suggests, worked out again as
  the usage or the vendor's wait changes, and the tick to keep our own instead. The arithmetic
  is suggestedMinMax in utils/supplyMath.ts.
-->
<template>
  <div>
    <p v-if="!own && suggested" class="flex flex-wrap items-center gap-x-1.5 text-sm text-gray-900">
      <span>Suggested: <span class="font-semibold">{{ qtyText(suggested.min) }}</span> and <span class="font-semibold">{{ qtyText(suggested.max) }}</span></span>
      <UiHelpButton title="How the suggestion is worked out" :how="HELP" :numbers="sums" numbers-title="This supply" />
      <button v-if="suggested.min !== min || suggested.max !== max" type="button" class="link" @click="emit('use', { min_qty: suggested.min, max_qty: suggested.max })">Use these</button>
    </p>
    <UiCheck v-if="suggested" :model-value="own" label="Keep our own min and max" :hint="own ? 'None are suggested for this supply.' : ''" @update:model-value="emit('update:own', $event)" />
  </div>
</template>

<script setup lang="ts">
import { suggestedMinMax } from '~/utils/supplyMath'
import { countText } from '~/utils/supplyFormat'
import { qtyText } from '~/utils/supplyStatus'

const props = defineProps<{
  /** The site keeps its own for this supply. */
  own: boolean
  /** What is typed now. */
  min: number | null
  max: number | null
  dailyUsage: number | null
  leadDays: number
  /** The least the vendor sells, in what it's counted in. */
  minimumOrder: number
  daysPerWeek: number
}>()
const emit = defineEmits<{ 'update:own': [own: boolean]; use: [values: { min_qty: number; max_qty: number }] }>()

const suggested = computed(() => suggestedMinMax(props))
const HELP = [
  'The min lasts until the next count, then until an order placed that day is delivered, with a week to spare.',
  "The max adds two weeks of use, or the vendor's minimum order when that's bigger. It counts what's on order, so there is less than that on the shelf.",
]
const sums = computed(() => {
  const s = suggested.value
  if (!s) return []
  const { days } = s
  return [
    `Until the next count: ${countText(days.count, 'working day')}`,
    `To place the order: ${days.place}`,
    `From ordering to delivery: ${days.delivery}`,
    `To spare: ${days.cushion}`,
    `Min: ${days.total} days × ${qtyText(props.dailyUsage!)} a day${s.spares ? `, and ${s.spares} more because it's used less than once a day` : ''} = ${qtyText(s.min)}`,
    `Max: ${qtyText(s.min)} + ${qtyText(s.refill)} (${s.byMinimumOrder ? 'the minimum order' : 'two weeks of use'}) = ${qtyText(s.max)}`,
  ]
})
</script>
