<!-- Record a delivery: the day it came and how much of each line. What's still due is filled in; change what's different. -->
<template>
  <UiModal :title="`Receive the ${order.vendor_name} order`" size="lg" :busy="busy" @close="emit('close')">
    <form id="receive-form" @submit.prevent="save">
      <label for="receive-date" class="field-label">Arrived on</label>
      <input id="receive-date" v-model="on" type="date" :min="order.ordered_on" :max="today" class="field sm:max-w-[12rem]" />
      <ul class="mt-3 divide-y divide-gray-200 border-y border-gray-200">
        <li v-for="l in lines" :key="l.line.id" class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-3">
          <span class="min-w-0 flex-1 basis-40 break-words text-sm text-gray-900">{{ l.line.supply_name }}<span class="block text-[13px] text-gray-600">{{ l.due ? `${orderQtyText(l.due, l.line)} still due` : 'All here' }}</span></span>
          <SuppliesSellingQty v-model="l.qty" :pack="l.line" :label="`Arrived now, ${l.line.supply_name}`" />
        </li>
      </ul>
      <p class="mt-2 text-[13px] text-gray-600">Enter 0 for what didn't come. It stays on the order.</p>
      <p v-if="error" role="alert" class="form-error mt-3">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" class="btn-line" :disabled="busy" @click="emit('close')">Cancel</button>
      <button type="submit" form="receive-form" class="btn-main" :disabled="busy">{{ busy ? 'Saving…' : 'Record delivery' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { SupplyOrder } from '~/composables/useSupplyData'
import { orderQtyText } from '~/utils/supplyMath'
import { errorText, newRequestId } from '~/utils/supplyFormat'

const props = defineProps<{ order: SupplyOrder; today: string }>()
const emit = defineEmits<{ close: []; saved: [order: SupplyOrder]; stale: [] }>()

const on = ref(props.today)
const fill = (o: SupplyOrder) => o.lines.map((line) => {
  const due = Math.max(0, Math.round((line.qty_ordered - line.qty_received) * 100) / 100)
  return { line, due, qty: due as number | null }
})
const lines = ref(fill(props.order))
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
