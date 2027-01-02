<!--
  On top of Orders, only when there is something: orders already placed that come after a supply
  runs out, with who to call. Worked out in server/utils/supplyOutlook.ts (too_late_order).
-->
<template>
  <section v-if="orders.length" class="panel mb-4 overflow-hidden !border-red-300" aria-label="Runs out before its delivery">
    <h3 class="bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-900">{{ orders.length === 1 ? '1 supply runs out before its delivery' : `${orders.length} supplies run out before their delivery` }}</h3>
    <ul class="divide-y divide-gray-200">
      <li v-for="o in shown" :key="o.supply_id" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
        <div class="min-w-0 flex-1 basis-60">
          <p class="break-words text-[15px] font-medium text-gray-900">{{ o.supply_name }}</p>
          <p class="text-gray-700"><span class="font-medium text-red-800">{{ o.out_now ? 'Out now' : `Out ${dayLabel(o.runs_out_on)}` }}</span> · {{ o.overdue ? `delivery ${lateText(o.date, today)}` : `delivery ${dayLabel(o.date)}` }}</p>
          <p class="text-[13px] text-gray-600">{{ [o.vendor_name, o.contact_name].filter(Boolean).join(' · ') }}<template v-if="o.contact_phone"> · <component :is="telHref(o.contact_phone) ? 'a' : 'span'" :href="telHref(o.contact_phone)" :class="telHref(o.contact_phone) ? 'whitespace-nowrap font-medium text-blue-700 hover:underline' : ''">{{ o.contact_phone }}</component></template></p>
        </div>
        <button type="button" class="link shrink-0" :aria-label="`See the ${o.vendor_name} order with ${o.supply_name}`" @click="emit('open', o.order_id)">See the order</button>
      </li>
    </ul>
    <button v-if="orders.length > SHORT && !all" type="button" class="link px-4 pb-2 text-sm" @click="all = true">Show {{ orders.length - SHORT }} more</button>
  </section>
</template>

<script setup lang="ts">
import type { TooLateOrder } from '~/composables/useSupplyData'
import { dayLabel } from '~/utils/supplyMath'
import { telHref } from '~/utils/supplyFormat'
import { lateText } from '~/utils/supplyStatus'

const props = defineProps<{ orders: TooLateOrder[]; today: string }>()
const emit = defineEmits<{ open: [orderId: string] }>()
const SHORT = 3
const all = ref(false)
const shown = computed(() => (all.value ? props.orders : props.orders.slice(0, SHORT)))
</script>
