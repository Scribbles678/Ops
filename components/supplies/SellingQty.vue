<!--
  A quantity in what the vendor sells it by ("13 cases"), with what that is in the unit
  it's counted in under it ("= 52 roll"). The value in and out is in the counted unit, like
  everything stored. Until Dec 2026 To order took cases while New order and Receive took
  single units under a bare "Qty", so 13 cases could go in as 13 rolls.
-->
<template>
  <div class="w-32">
    <div class="flex items-center gap-1.5">
      <input :id="id" v-model="text" type="number" min="0" step="any" inputmode="decimal" :aria-label="label" class="field w-20 shrink-0 text-right tabular-nums" />
      <span class="text-[13px] leading-4 text-gray-700">{{ orderUnitName(pack, Number(text) || 0) }}</span>
    </div>
    <p v-if="size !== 1" class="mt-0.5 text-[13px] text-gray-600">= {{ modelValue == null ? 0 : qtyText(modelValue) }} {{ pack.uom }}</p>
  </div>
</template>

<script setup lang="ts">
import { orderUnitName, orderUnitSize, type Packaging } from '~/utils/supplyMath'
import { qtyText } from '~/utils/supplyStatus'

const props = defineProps<{ id?: string; label: string; pack: Packaging; modelValue: number | null }>()
const emit = defineEmits<{ 'update:modelValue': [qty: number | null] }>()
const round2 = (n: number) => Math.round(n * 100) / 100
const size = computed(() => orderUnitSize(props.pack) ?? 1)
const shown = (v: number | null) => (v == null ? '' : String(round2(v / size.value)))
const text = ref<string | number>(shown(props.modelValue))
watch(text, (t) => emit('update:modelValue', t === '' || !Number.isFinite(Number(t)) ? null : round2(Number(t) * size.value)))
watch(() => props.modelValue, (v) => { if (v !== (text.value === '' ? null : round2(Number(text.value) * size.value))) text.value = shown(v) })
</script>
