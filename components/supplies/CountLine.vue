<!--
  One supply on the weekly count: its name, what to expect, and a box to type the count
  in. One layout at every width, with the box always on screen: it's filled in standing in
  an aisle. A number far from expected is taken like any other; nobody is asked why.
-->
<template>
  <li class="px-4 py-3">
    <div class="flex items-center gap-2 sm:gap-3">
      <div class="min-w-0 flex-1">
        <p class="break-words text-[15px] font-medium leading-5 text-gray-900">{{ line.supply_name }}</p>
        <p class="text-[13px] leading-[18px] text-gray-600">
          <template v-if="line.expected_qty != null">Expected {{ qtyText(expected) }} {{ line.uom }}<template v-if="difference"> ({{ difference > 0 ? '+' : '−' }}{{ qtyText(Math.abs(difference)) }})</template></template><template v-else>First count, in {{ line.uom }}</template>
          · min {{ qtyText(line.min_qty) }}
          <template v-if="line.counted_qty != null">
            <span v-if="late" class="font-medium text-orange-800"> · Late</span><span v-else class="text-green-800 max-sm:hidden"> · On time</span>
            <span v-if="line.counted_qty <= line.min_qty" class="font-medium text-orange-800"> · Low</span>
            <span v-else-if="line.counted_qty > line.max_qty" class="text-gray-800"> · Over max</span>
          </template>
        </p>
        <p v-if="line.to_order_qty" class="text-[13px] leading-[18px]"><NuxtLink :to="{ query: { tab: 'orders', view: 'to-order' } }" class="font-medium text-blue-700 hover:underline">To order: {{ orderQtyText(line.to_order_qty, line) }}</NuxtLink></p>
      </div>
      <p v-if="viewOnly" class="shrink-0 text-right text-[15px] tabular-nums" :class="line.counted_qty == null ? 'text-gray-600' : 'font-medium text-gray-900'">
        <template v-if="line.counted_qty == null">Not counted yet</template><template v-else>{{ qtyText(line.counted_qty) }} <span class="text-[13px] font-normal text-gray-600">{{ line.uom }}</span></template>
      </p>
      <template v-else>
      <button v-if="line.case_pack" type="button" class="btn-line shrink-0 !px-3" :aria-expanded="packing" :aria-label="`Count ${line.supply_name} in cases`" @click="togglePacks">Cases</button>
      <UiNumberBox
        :id="`count-${line.id}`"
        class="shrink-0"
        data-count-box
        :boxes="counts"
        :box-key="line.id"
        :label="`Counted, ${line.supply_name}`"
        :before="askFirst"
        @enter="emit('next')"
      />
      </template>
    </div>

    <form v-if="packing" class="mt-2 rounded-lg bg-gray-50 p-3" @submit.prevent="usePacks">
      <div class="flex flex-wrap items-end gap-2">
        <label v-if="palletSize" class="w-20 text-[13px] text-gray-700">Pallets<input v-model="packs.pallets" type="number" min="0" step="any" inputmode="decimal" class="field" /></label>
        <label class="w-20 text-[13px] text-gray-700">Cases<input ref="firstPack" v-model="packs.cases" type="number" min="0" step="any" inputmode="decimal" class="field" /></label>
        <label class="w-20 text-[13px] text-gray-700">Loose<input v-model="packs.loose" type="number" min="0" step="any" inputmode="decimal" class="field" /></label>
        <button type="submit" class="btn-main" :disabled="packsValue == null">Use {{ packsValue == null ? 'total' : qtyText(packsValue) }}</button>
      </div>
      <p class="mt-1 text-[13px] text-gray-600">1 case = {{ qtyText(line.case_pack!) }} {{ line.uom }}<template v-if="palletSize">, 1 pallet = {{ qtyText(palletSize) }}</template></p>
    </form>

    <UiModal v-if="asking" title="Fixing a typo, or counted again?" @close="cancelAsk">
      <p class="text-sm text-gray-700">
        {{ line.supply_name }} was counted on {{ dayLabel(line.stock_on!) }}: {{ qtyText(line.counted_qty!) }} {{ line.uom }}. You entered {{ asking.value == null ? 'nothing' : qtyText(asking.value) }}.
      </p>
      <div class="mt-4 space-y-2">
        <button type="button" class="btn-line w-full" @click="answer(true)">I counted it again{{ line.stock_on! < today ? ' today' : ', after the delivery' }}</button>
        <button type="button" class="btn-line w-full" @click="answer(false)">Fixing {{ line.stock_on! < today ? `${dayLabel(line.stock_on!).split(',')[0]}'s` : 'the earlier' }} number</button>
      </div>
      <p class="mt-3 text-[13px] text-gray-600">It decides which deliveries and usage are added on top. Either way it stays on time or late as it was.</p>
      <template #footer><button type="button" class="btn-line" @click="cancelAsk">Cancel</button></template>
    </UiModal>
  </li>
</template>

<script setup lang="ts">
import type { SupplyCountLine } from '~/composables/useSupplyData'
import type { useBoxSave } from '~/composables/useBoxSave'
import { dayLabel, orderQtyText, packsTotal } from '~/utils/supplyMath'
import { numOrNull } from '~/utils/supplyFormat'
import { qtyText } from '~/utils/supplyStatus'

const props = defineProps<{
  line: SupplyCountLine
  today: string
  onTimeUntil: string
  counts: ReturnType<typeof useBoxSave<number | null>>
}>()
/** next: Enter was pressed; the sheet moves to the next box. asking: a question about this line is open (or answered). */
const emit = defineEmits<{ next: []; asking: [open: boolean] }>()

const { viewOnly } = useAuth()
const late = computed(() => !!props.line.first_counted_on && props.line.first_counted_on > props.onTimeUntil)
/** Whole units: the estimate has fractions, and nobody can count a quarter of a printhead. */
const expected = computed(() => Math.round(props.line.expected_qty ?? 0))
const difference = computed(() => (props.line.counted_qty == null || props.line.expected_qty == null ? 0 : Math.round(props.line.counted_qty - expected.value)))

// ---- Changed on a later day, or after a delivery: when is the new number true for? -----------
const asking = ref<{ value: number | null } | null>(null)
watch(asking, (a) => emit('asking', !!a), { flush: 'sync' })
const askFirst = (value: number | null) => {
  const l = props.line
  if (value == null || l.counted_qty == null || value === l.counted_qty || !l.stock_on || (l.stock_on >= props.today && !l.delivered_since)) return false
  asking.value = { value }
  return true
}
const answer = (recount: boolean) => {
  props.counts.commit(props.line.id, { recount })
  asking.value = null
}
const cancelAsk = () => {
  props.counts.undo(props.line.id)
  asking.value = null
}

// ---- Counted in pallets, cases and loose ones -----------------------------------------------
const packing = ref(false)
const packs = reactive({ pallets: '', cases: '', loose: '' })
const firstPack = ref<HTMLInputElement | null>(null)
const palletSize = computed(() => (props.line.case_pack ?? 0) * (props.line.pallet_cases ?? 0))
const togglePacks = async () => {
  packing.value = !packing.value
  Object.assign(packs, { pallets: '', cases: '', loose: '' })
  await nextTick()
  firstPack.value?.focus()
}
/** The total, or null while nothing (or something below 0) is entered. */
const packsValue = computed(() => {
  const parts = [packs.pallets, packs.cases, packs.loose].map(numOrNull)
  if (parts.every((v) => v == null) || parts.some((v) => v != null && (!Number.isFinite(v) || v < 0))) return null
  return packsTotal(props.line, { pallets: parts[0] ?? 0, cases: parts[1] ?? 0, loose: parts[2] ?? 0 })
})
const usePacks = () => {
  const value = packsValue.value
  if (value == null) return
  props.counts.setDraft(props.line.id, value)
  packing.value = false
  if (askFirst(value)) return
  props.counts.commit(props.line.id)
  emit('next')
}
</script>
