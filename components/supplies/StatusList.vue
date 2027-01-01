<!--
  Supplies → Stock: every active supply with a battery for how long it lasts, what's on hand,
  its min, what's coming and the days it lasts, lowest stock first. Each name opens the
  supply's page. Numbers: GET /api/supply-outlook, the same as the Overview's.
-->
<template>
  <div>
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <p v-if="state === 'ready' && !outlook?.supplies.length" class="panel px-4 py-6 text-center text-sm text-gray-600">No supplies yet.{{ viewOnly ? '' : ' Add them in Setup.' }}</p>
    <template v-else-if="state === 'ready' && outlook">
      <SuppliesListFilters v-model="filters" status :vendors="vendors" :matching="matching.length" :total="outlook.supplies.length" :help="help" />

      <div class="panel overflow-hidden">
        <table v-if="matching.length" class="table-std">
          <thead><tr><th class="w-[33%]">Supply</th><th class="w-[13%]">Level</th><th class="w-[13%]">On hand</th><th class="w-[10%]">Min</th><th class="w-[19%]">Coming</th><th class="w-[12%]">Lasts</th></tr></thead>
          <tbody>
            <tr v-for="{ s, battery, coming } in rows" :key="s.id" class="fold-2">
              <th scope="row" class="max-md:min-w-0 max-md:flex-1 max-md:basis-1/2">
                <NuxtLink :to="`/supplies/${s.id}`" class="font-semibold text-blue-700 hover:underline">{{ s.name }}</NuxtLink>
                <span class="sub">{{ s.vendor_name }}</span>
              </th>
              <td class="fold-side max-md:self-start">
                <SuppliesStockBattery v-if="battery" v-bind="battery" />
                <span v-else class="text-gray-600">{{ statusBadge(s).label }}</span>
              </td>
              <td class="fold-next" data-label="On hand"><template v-if="s.on_hand != null"><span class="font-semibold">{{ onHandText(s) }}</span> <span class="text-gray-600">{{ s.uom }}</span></template><template v-else>—</template></td>
              <td class="fold-next" data-label="Min">{{ qtyText(s.min_qty) }}</td>
              <td class="fold-next max-md:!order-4 max-md:basis-full" data-label="Coming">
                <span v-for="c in coming" :key="c.text" class="md:block" :class="c.bad ? 'font-medium text-red-800' : c.act ? 'font-medium text-orange-800' : c.none ? 'text-gray-600' : ''">{{ c.text }} <span v-if="c.late" class="font-medium text-red-800">{{ c.late }}</span></span>
              </td>
              <td class="fold-next" data-label="Lasts">{{ s.lasts_days === 0 ? 'Out now' : s.lasts_days ? countText(s.lasts_days, 'day') : '—' }}</td>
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
import { BATTERY_BARS, DEFAULT_BAR_WEEKS, DEFAULT_WORK_DAYS, LOW_BARS, STATUS_RANK, weeksText } from '~/utils/supplyMath'
import { batteryOf, comingLines, onHandText, statusBadge, qtyText, NEEDS_ATTENTION } from '~/utils/supplyStatus'
import { countText, errorText } from '~/utils/supplyFormat'

const { outlook, settingsVersion, loadOutlook } = useSupplyData()

/** What a bar stands for, in the site's own setting and its own working week. */
const barWeeks = computed(() => outlook.value?.weeks_per_bar ?? DEFAULT_BAR_WEEKS)
const weekDays = computed(() => outlook.value?.work_days.length ?? DEFAULT_WORK_DAYS.length)
const help = computed(() => [
  `Each bar is ${weeksText(barWeeks.value)} of stock (${barWeeks.value * weekDays.value} working days), so a full battery is ${weeksText(barWeeks.value * BATTERY_BARS)} or more. The supplies coordinator can change this in Settings.`,
  {
    lead: "The battery is what's on site now. An order counts once it's delivered.",
    items: [
      `Green: 3 or 4 bars.`,
      `Orange: 2 bars, ${weeksText(barWeeks.value * LOW_BARS.orange)} or less.`,
      `Red: 1 bar, ${weeksText(barWeeks.value * LOW_BARS.red)} or less, or out.`,
    ],
  },
  "Order now, under Coming, means what's here and what's on order are together at or below the min. Runs out first means it's gone before the order comes.",
  "Lasts is how many working days what's here will last. What's coming isn't counted until it arrives.",
  'On hand is worked out from the last count, plus what was delivered since, less the daily usage for each day the site worked. It shows whole units, rounded down.',
])

const toast = useToast()
const { viewOnly } = useAuth()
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
const byLasts = (a: { lasts_days: number | null; name: string }, b: { lasts_days: number | null; name: string }) =>
  (a.lasts_days ?? Infinity) - (b.lasts_days ?? Infinity) || a.name.localeCompare(b.name)
const matching = computed(() => {
  const f = filters.value
  const q = f.find.trim().toLowerCase()
  const found = (outlook.value?.supplies ?? []).filter((s) =>
    (!q || s.name.toLowerCase().includes(q))
    && (!f.vendor || s.vendor_id === f.vendor)
    && (!f.status || (f.status === 'attention' ? NEEDS_ATTENTION.includes(s.status) : s.status === f.status)))
  if (f.sort === 'name') return found.sort((a, b) => a.name.localeCompare(b.name))
  if (f.sort === 'runs_out') return found.sort(byLasts)
  return found.sort((a, b) => STATUS_RANK[a.status]! - STATUS_RANK[b.status]! || byLasts(a, b))
})
const PAGE = 25
const limit = ref(PAGE)
watch(filters, () => { limit.value = PAGE })
const rows = computed(() => matching.value.slice(0, limit.value).map((s) => ({
  s, battery: batteryOf(s, outlook.value!.today, barWeeks.value, weekDays.value), coming: comingLines(s, outlook.value!.today),
})))
</script>
