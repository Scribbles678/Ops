<!-- Record a delivery: the day it came and how much of each line. What's still due is filled in; change what's different. Enter goes to the next box; only the button saves. -->
<template>
  <UiModal :title="`Receive the ${order.vendor_name} order`" size="lg" :busy="busy" @close="emit('close')">
    <div @keydown.enter="toNextBox">
      <p class="mb-3 text-sm text-gray-700">{{ order.po_number ? `PO ${order.po_number} · ` : '' }}ordered {{ dayLabel(order.ordered_on) }}</p>
      <label for="receive-date" class="field-label">Arrived on</label>
      <input id="receive-date" v-model="on" type="date" :min="order.ordered_on" :max="today" class="field sm:max-w-[12rem]" />
      <div class="mt-3 flex flex-wrap items-center justify-between gap-x-4 text-sm">
        <span class="font-medium text-gray-900">What came</span>
        <span class="flex gap-4"><button type="button" class="link" @click="setAll(true)">All of it</button><button type="button" class="link" @click="setAll(false)">Clear all</button></span>
      </div>
      <ul class="mt-1 divide-y divide-gray-200 border-y border-gray-200">
        <li v-for="l in lines" :key="l.line.id" class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-3">
          <span class="min-w-0 flex-1 basis-40 break-words text-sm text-gray-900">{{ l.line.supply_name }}<span class="block text-[13px] text-gray-600">{{ partText(l.line) }}</span><span class="block text-[13px] text-gray-600">{{ !l.due ? 'All here' : l.line.qty_received ? `${units(l.due, l.line)} of ${units(l.line.qty_ordered, l.line)} ${orderUnitName(l.line)} still to come` : `${orderQtyText(l.due, l.line)} ordered` }}</span><span v-if="(l.qty ?? 0) > l.due" class="block text-[13px] font-medium text-orange-800" role="status">That's {{ orderQtyText(Math.round((l.qty! - l.due) * 100) / 100, l.line) }} more than ordered. Is it right?</span></span>
          <SuppliesSellingQty v-model="l.qty" :pack="l.line" :label="`Arrived now, ${l.line.supply_name}`" />
        </li>
      </ul>
      <p class="mt-2 text-[13px] text-gray-600">Leave empty what didn't come. It stays on the order.</p>
      <p v-if="error" role="alert" class="form-error mt-3">{{ error }}</p>
    </div>
    <template #footer>
      <button type="button" class="btn-line" :disabled="busy" @click="emit('close')">Cancel</button>
      <button type="button" class="btn-main" :disabled="busy" @click="save">{{ busy ? 'Saving…' : 'Record delivery' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { SupplyOrder } from '~/composables/useSupplyData'
import { dayLabel, orderQtyText, orderUnitName, orderUnitSize } from '~/utils/supplyMath'
import { toNextBox } from '~/utils/nextBox'
import { errorText, newRequestId, partText } from '~/utils/supplyFormat'
import { qtyText } from '~/utils/supplyStatus'

const props = defineProps<{ order: SupplyOrder; today: string }>()
const emit = defineEmits<{ close: []; saved: [order: SupplyOrder]; stale: [] }>()

const on = ref(props.today)
const fill = (o: SupplyOrder) => o.lines.filter((line) => line.qty_ordered > 0).map((line) => {
  const due = Math.max(0, Math.round((line.qty_ordered - line.qty_received) * 100) / 100)
  return { line, due, qty: due as number | null }
})
const lines = ref(fill(props.order))
/** In what the vendor sells it by: "4" of "8" cases. */
const units = (qty: number, l: SupplyOrder['lines'][number]) => qtyText(qty / (orderUnitSize(l) ?? 1))
const setAll = (came: boolean) => { for (const l of lines.value) l.qty = came ? l.due : null }
const requestId = newRequestId()
const busy = ref(false)
const error = ref('')
// Someone else recorded a delivery meanwhile: start again from what's still due now, and
// say so. A refresh that changes nothing (back from another app) leaves what was typed.
watch(() => props.order.lines.map((l) => `${l.id} ${l.qty_ordered} ${l.qty_received}`).join(), () => {
  lines.value = fill(props.order)
  error.value ||= 'Someone else changed this order meanwhile. The amounts are what is still due now: check them.'
})
const save = async () => {
  busy.value = true
  error.value = ''
  try {
    emit('saved', await $fetch<SupplyOrder>(`/api/supply-orders/${props.order.id}/receive`, {
      method: 'POST',
      body: { request_id: requestId, received_on: on.value, lines: lines.value.map((l) => ({ line_id: l.line.id, qty: l.qty, received: l.line.qty_received })) },
    }))
  } catch (err: any) {
    error.value = errorText(err, 'The delivery was not recorded.')
    if (err?.statusCode === 409) emit('stale')
  } finally {
    busy.value = false
  }
}
</script>
