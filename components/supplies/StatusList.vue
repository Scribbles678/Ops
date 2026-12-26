<!--
  Supplies → Stock: every active supply with what's on hand, what's on order, when it runs
  out and its status, most urgent first. Each name opens the supply's page. Numbers:
  GET /api/supply-outlook, the same as the Overview's.
-->
<template>
  <div>
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <p v-if="state === 'ready' && !outlook?.supplies.length" class="panel px-4 py-6 text-center text-sm text-gray-600">No supplies yet. Add them in Setup.</p>
    <template v-else-if="state === 'ready' && outlook">
      <SuppliesListFilters v-model="filters" status :vendors="vendors" :matching="matching.length" :total="outlook.supplies.length" :help="HELP" />

      <div class="panel overflow-hidden">
        <table v-if="matching.length" class="table-std">
          <thead><tr><th class="w-[32%]">Supply</th><th class="w-[18%]">On hand</th><th class="w-[15%]">On order</th><th class="w-[15%]">Runs out</th><th class="w-[20%]">Status</th></tr></thead>
          <tbody>
            <tr v-for="{ s, bar, badge } in rows" :key="s.id">
              <th scope="row" class="max-md:flex-1 max-md:basis-0">
                <NuxtLink :to="`/supplies/${s.id}`" class="text-[15px] font-medium text-blue-700 underline-offset-2 hover:underline">{{ s.name }}</NuxtLink>
                <span class="sub max-md:!hidden">{{ s.vendor_name }}</span>
              </th>
              <!-- On a phone this cell carries the whole second line, then the bar -->
              <td class="max-md:order-2 max-md:basis-full">
                <span class="sub md:!hidden">{{ statusLine(s, outlook.today) }}</span>
                <span class="max-md:!hidden"><span class="font-medium">{{ s.on_hand == null ? '—' : qtyText(s.on_hand) }}</span> <span class="text-[13px] text-gray-600">of {{ qtyText(s.max_qty) }} {{ s.uom }}</span></span>
                <span v-if="s.on_hand != null" class="relative mb-1 mt-2 block h-1.5 rounded-full bg-gray-200" aria-hidden="true">
                  <span class="block h-1.5 rounded-full" :class="bar.cls" :style="{ width: bar.width }"></span>
                  <span class="absolute -top-[3px] h-3 w-0.5 bg-gray-900" :style="{ left: bar.minAt }"></span>
                </span>
                <span class="sr-only max-md:!hidden">Min {{ qtyText(s.min_qty) }}</span>
              </td>
              <td class="max-md:!hidden">
                <template v-if="s.on_order">
                  {{ qtyText(s.on_order) }}
                  <span v-if="s.overdue_order" class="block text-[13px] font-medium text-red-800">{{ s.overdue_order.qty < s.on_order ? `${qtyText(s.overdue_order.qty)} is ` : '' }}{{ lateText(s.overdue_order.date, outlook.today) }}</span>
                  <span v-if="s.next_arrival" class="sub">{{ s.next_arrival.qty < s.on_order ? `${qtyText(s.next_arrival.qty)} ` : '' }}{{ s.next_arrival.confirmed ? 'due' : 'expected' }} {{ dayLabel(s.next_arrival.date) }}</span>
                </template>
                <template v-else>—</template>
              </td>
              <td class="max-md:!hidden">
                <template v-if="s.on_hand === 0">Out now</template>
                <template v-else-if="s.runs_out_on">{{ dayLabel(s.runs_out_on) }}<span v-if="s.runs_out_working_days" class="sub">{{ countText(s.runs_out_working_days, 'working day') }}</span></template>
                <template v-else>{{ s.status === 'unknown' ? '—' : 'Not in the next 4 months' }}</template>
                <span v-if="s.daily_usage" class="sub">uses {{ qtyText(s.daily_usage) }} a day</span>
              </td>
              <td class="fold-side max-md:order-1"><UiBadge :tone="badge.tone">{{ badge.label }}</UiBadge><span v-if="s.status === 'ok' && s.order_by" class="sub mt-0.5 max-md:!hidden">order by {{ dayLabel(s.order_by) }}</span></td>
            </tr>
          </tbody>
        </table>
        <p v-else class="px-4 py-6 text-center text-sm text-gray-600">No supplies match.</p>
      </div>
      <button v-if="matching.length > limit" type="button" class="btn-line mt-3" @click="limit += PAGE">Show more ({{ matching.length - limit }} left)</button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useSupplyData } from '~/composables/useSupplyData'
import type { ListFilters } from '~/components/supplies/ListFilters.vue'
import { dayLabel, STATUS_RANK } from '~/utils/supplyMath'
import { statusBadge, statusLine, stockBar, qtyText, lateText, NEEDS_ATTENTION } from '~/utils/supplyStatus'
import { countText, errorText } from '~/utils/supplyFormat'

const HELP = [
  "On hand is worked out from the last count, plus what was delivered since, less the daily usage for each day the site worked.",
  'The bar is on hand against the max. The dark mark is the min, the point where you order.',
  "Runs out counts what's on order by the day it's due. A late delivery isn't counted, because nobody knows when it will come.",
  {
    lead: 'What each status means:',
    items: [
      'Out: none left, or it runs out before a new order could arrive.',
      'Order now: on hand and on order together are at or below the min.',
      "On the way: it's low, and a delivery that covers it is coming.",
      'Reaches min, or Order by: within a week.',
    ],
  },
]

const { outlook, settingsVersion, loadOutlook } = useSupplyData()
const toast = useToast()
const filters = defineModel<ListFilters>({ required: true })

// ---- Loading: the list never swaps for a spinner after its first load -------------
const state = ref<'loading' | 'error' | 'ready'>(outlook.value ? 'ready' : 'loading')
const loadError = ref('')
const load = async () => {
  if (state.value === 'error') state.value = 'loading'
  try {
    await loadOutlook()
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    if (state.value === 'ready') return void toast.error(`Couldn't refresh the stock: ${errorText(err, 'no connection')}`)
    loadError.value = errorText(err, "Couldn't load the supplies.")
    state.value = 'error'
  }
}
onMounted(load)
watch(settingsVersion, load)
defineExpose({ load })

const vendors = computed(() => [...new Map((outlook.value?.supplies ?? []).map((s) => [s.vendor_id, { id: s.vendor_id, name: s.vendor_name }])).values()]
  .sort((a, b) => a.name.localeCompare(b.name)))
const byRunOut = (a: { runs_out_on: string | null; name: string }, b: { runs_out_on: string | null; name: string }) =>
  (a.runs_out_on ?? '9999').localeCompare(b.runs_out_on ?? '9999') || a.name.localeCompare(b.name)
const matching = computed(() => {
  const f = filters.value
  const q = f.find.trim().toLowerCase()
  const found = (outlook.value?.supplies ?? []).filter((s) =>
    (!q || s.name.toLowerCase().includes(q))
    && (!f.vendor || s.vendor_id === f.vendor)
    && (!f.status || (f.status === 'attention' ? NEEDS_ATTENTION.includes(s.status) : s.status === f.status)))
  if (f.sort === 'name') return found.sort((a, b) => a.name.localeCompare(b.name))
  if (f.sort === 'runs_out') return found.sort(byRunOut)
  return found.sort((a, b) => STATUS_RANK[a.status]! - STATUS_RANK[b.status]! || byRunOut(a, b))
})
const PAGE = 25
const limit = ref(PAGE)
watch(filters, () => { limit.value = PAGE })
const rows = computed(() => matching.value.slice(0, limit.value).map((s) => ({ s, bar: stockBar(s), badge: statusBadge(s) })))
</script>
