<!--
  Supplies → Supplies, "Stock status" view (docs/SUPPLIES.md phase 5; the approved supplies
  list design): every active supply with its estimated on hand, min – max, usage, what's on
  order, when it runs out and its status — most urgent first. Each name opens the supply's
  page with its chart. Read-only; the Setup view beside it is where supplies are edited.
  Numbers: GET /api/supply-outlook (the same as the calendar's panels).
-->
<template>
  <div>
    <div v-if="state === 'loading'" class="py-8 text-center text-gray-500">Loading stock status…</div>
    <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
      <p class="text-red-700">Couldn't load the stock status: {{ loadError }}</p>
      <button type="button" class="mt-2 font-medium text-red-700 underline" @click="load()">Retry</button>
    </div>
    <p v-else-if="!outlook?.supplies.length" class="py-6 text-center text-gray-500">No active supplies yet. Add them in the Setup view.</p>

    <template v-else>
      <div class="mb-3 flex flex-wrap items-end gap-3">
        <label class="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-gray-600">Search
          <input v-model="search" type="search" placeholder="Supply name" class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" />
        </label>
        <label class="flex flex-col gap-1 text-xs text-gray-600">Vendor
          <select v-model="vendor" class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900">
            <option value="">All {{ vendorNames.length }} vendors</option>
            <option v-for="v in vendorNames" :key="v" :value="v">{{ v }}</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-xs text-gray-600">Status
          <select v-model="statusFilter" class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900">
            <option value="">Everything</option>
            <option value="attention">Needs attention</option>
            <option value="critical">Critical</option>
            <option value="order_now">Order now</option>
            <option value="on_order">On order</option>
            <option value="order_soon">Order soon</option>
            <option value="ok">OK</option>
            <option value="unknown">Can't be projected</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-xs text-gray-600">Sort
          <select v-model="sort" class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900">
            <option value="urgent">Most urgent first</option>
            <option value="runs_out">Runs out soonest</option>
            <option value="name">Name</option>
          </select>
        </label>
        <p class="pb-2 text-sm text-gray-600">{{ shown.length === outlook.supplies.length ? `${shown.length} supplies` : `Showing ${shown.length} of ${outlook.supplies.length}` }}</p>
      </div>

      <div class="overflow-x-auto rounded-lg border border-gray-200">
        <table class="w-full min-w-[56rem] text-[13px]">
          <thead class="bg-gray-50 text-left text-gray-600">
            <tr>
              <th scope="col" class="px-3 py-2.5 font-medium">Supply</th>
              <th scope="col" class="px-3 py-2.5 font-medium">On hand (est.)</th>
              <th scope="col" class="px-3 py-2.5 font-medium">Min – Max</th>
              <th scope="col" class="px-3 py-2.5 text-right font-medium">Use / day</th>
              <th scope="col" class="px-3 py-2.5 font-medium">On order</th>
              <th scope="col" class="px-3 py-2.5 font-medium">Runs out</th>
              <th scope="col" class="px-3 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody class="text-gray-700">
            <tr v-for="s in shown" :key="s.id" class="border-t border-gray-100 align-top">
              <td class="px-3 py-2.5">
                <NuxtLink :to="`/supplies/${s.id}`" class="font-semibold text-blue-700 hover:text-blue-900">{{ s.name }}</NuxtLink>
                <span class="block text-xs text-gray-600">{{ s.vendor_name }} · {{ s.uom }}</span>
              </td>
              <td class="px-3 py-2.5">
                <span class="font-semibold text-gray-900">{{ s.on_hand == null ? '—' : qtyText(s.on_hand) }}</span>
                <span v-if="s.on_hand != null" class="relative mt-1 block h-1.5 w-24 rounded-full bg-gray-100">
                  <span class="block h-1.5 rounded-full" :class="stockBar(s).cls" :style="{ width: stockBar(s).width }"></span>
                  <span class="absolute -top-[3px] h-3 w-0.5 bg-gray-700" :style="{ left: stockBar(s).minAt }"></span>
                </span>
              </td>
              <td class="whitespace-nowrap px-3 py-2.5">{{ qtyText(s.min_qty) }} – {{ qtyText(s.max_qty) }}</td>
              <td class="px-3 py-2.5 text-right">{{ s.daily_usage == null ? '—' : qtyText(s.daily_usage) }}</td>
              <td class="px-3 py-2.5">
                <template v-if="s.overdue_order">{{ qtyText(s.overdue_order.qty) }} · <span class="font-medium text-red-800">was due {{ shortDay(s.overdue_order.date) }}</span></template>
                <template v-else-if="s.next_arrival">{{ qtyText(s.on_order) }} · {{ s.next_arrival.confirmed ? 'due' : 'expected' }} {{ shortDay(s.next_arrival.date) }}</template>
                <template v-else>—</template>
              </td>
              <td class="whitespace-nowrap px-3 py-2.5">
                <template v-if="s.runs_out_on">{{ dayLabel(s.runs_out_on) }}<span class="block text-xs text-gray-600">{{ s.runs_out_working_days }} working day{{ s.runs_out_working_days === 1 ? '' : 's' }}</span></template>
                <template v-else-if="s.status === 'unknown'">—</template>
                <template v-else><span class="text-gray-600">Not within 4 months</span></template>
              </td>
              <td class="px-3 py-2.5">
                <span class="inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold" :class="statusBadge(s).cls">{{ statusBadge(s).label }}</span>
                <span v-if="s.status === 'ok' && s.order_by" class="block text-xs text-gray-600">order by {{ shortDay(s.order_by) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="!shown.length" class="py-6 text-center text-gray-500">No supplies match.</p>
      </div>
      <p class="mt-2 text-xs text-gray-600">
        On hand is estimated from the last count, deliveries since and the planning usage. "Runs out" counts what's on order; an overdue delivery isn't counted on.
        Bar = on hand against max; the dark tick is the min.
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useSupplyData } from '~/composables/useSupplyData'
import { dayLabel, STATUS_RANK } from '~/utils/supplyMath'
import { statusBadge, stockBar, qtyText, NEEDS_ATTENTION } from '~/utils/supplyStatus'

const { outlook, loadOutlook } = useSupplyData()
const shortDay = (iso: string) => dayLabel(iso).replace(/^\w+, /, '')

const state = ref<'loading' | 'error' | 'ready'>(outlook.value ? 'ready' : 'loading')
const loadError = ref('')
const load = async () => {
  try {
    await loadOutlook()
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    loadError.value = err?.data?.message || err?.message || 'unknown error'
    if (state.value !== 'ready') state.value = 'error'
  }
}
onMounted(load)
defineExpose({ load })

const search = ref('')
const vendor = ref('')
const statusFilter = ref('')
const sort = ref<'urgent' | 'runs_out' | 'name'>('urgent')
const vendorNames = computed(() => [...new Set((outlook.value?.supplies ?? []).map((s) => s.vendor_name))].sort((a, b) => a.localeCompare(b)))
const shown = computed(() => {
  const q = search.value.trim().toLowerCase()
  const rows = (outlook.value?.supplies ?? []).filter((s) =>
    (!q || s.name.toLowerCase().includes(q))
    && (!vendor.value || s.vendor_name === vendor.value)
    && (!statusFilter.value || (statusFilter.value === 'attention' ? NEEDS_ATTENTION.includes(s.status) : s.status === statusFilter.value)))
  if (sort.value === 'name') return [...rows].sort((a, b) => a.name.localeCompare(b.name))
  if (sort.value === 'runs_out') return [...rows].sort((a, b) => (a.runs_out_on ?? '9999').localeCompare(b.runs_out_on ?? '9999') || a.name.localeCompare(b.name))
  return [...rows].sort((a, b) => STATUS_RANK[a.status]! - STATUS_RANK[b.status]! || (a.runs_out_on ?? '9999').localeCompare(b.runs_out_on ?? '9999') || a.name.localeCompare(b.name))
})
</script>
