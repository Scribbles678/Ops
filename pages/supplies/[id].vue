<template>
  <div class="min-h-screen bg-gray-50 py-8">
    <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <NuxtLink to="/supplies?tab=supplies" class="btn-secondary mb-3 inline-block">← All supplies</NuxtLink>

      <div v-if="state === 'loading'" class="py-12 text-center text-gray-500">Loading…</div>
      <div v-else-if="state === 'error'" role="alert" class="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {{ loadError }} <button type="button" class="ml-2 font-medium underline" @click="load()">Retry</button>
      </div>

      <template v-else-if="d">
        <!-- Header -->
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 class="text-2xl font-bold text-gray-900">{{ d.supply.name }}</h1>
            <p class="mt-1 text-sm text-gray-600">
              {{ d.supply.vendor_name }}<template v-if="o"> · sold by the {{ o.uom }}</template><template v-if="d.supply.vendor_part_number"> · vendor # {{ d.supply.vendor_part_number }}</template><template v-if="d.supply.sap_part_number"> · SAP # {{ d.supply.sap_part_number }}</template>
            </p>
            <p v-if="d.supply.description" class="mt-1 max-w-2xl text-sm text-gray-600">{{ d.supply.description }}</p>
          </div>
          <span v-if="o" class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold" :class="statusBadge(o).cls">{{ headline }}</span>
          <span v-else class="rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Inactive</span>
        </div>

        <template v-if="o">
          <div class="mt-3 flex flex-wrap gap-x-7 gap-y-2 text-[13px] text-gray-700">
            <span><span class="text-gray-600">Min</span> <span class="font-semibold">{{ qtyText(o.min_qty) }}</span></span>
            <span><span class="text-gray-600">Max</span> <span class="font-semibold">{{ qtyText(o.max_qty) }}</span></span>
            <span v-if="o.last_count"><span class="text-gray-600">Last counted</span> <span class="font-semibold">{{ qtyText(o.last_count.qty) }}</span> on {{ dayLabel(o.last_count.date) }}</span>
            <span v-else class="text-gray-600">Not counted yet</span>
          </div>

          <!-- Usage and lead time -->
          <div class="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div class="rounded-lg border border-gray-200 bg-white px-4 py-3.5 text-[13px] text-gray-700">
              <div class="flex items-baseline justify-between gap-2">
                <span class="text-sm font-semibold text-gray-900">Daily usage</span>
                <span v-if="d.usage.seen && !d.usage.drifts" class="flex items-center gap-1 text-xs font-semibold text-green-800"><svg aria-hidden="true" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" /></svg>Counts agree</span>
                <span v-else-if="d.usage.drifts" class="flex items-center gap-1 text-xs font-semibold text-orange-800">Counts differ by more than 10% — update the planning number?</span>
              </div>
              <div class="mt-2 flex flex-wrap gap-7">
                <div>
                  <p class="text-xs text-gray-600">Planning with</p>
                  <p class="text-xl font-semibold">{{ d.usage.planning == null ? 'Not set' : qtyText(d.usage.planning) }} <span v-if="d.usage.planning != null" class="text-[13px] font-normal text-gray-600">a working day</span></p>
                </div>
                <div>
                  <p class="text-xs text-gray-600">The last {{ d.usage.seen ? (d.usage.seen.periods === 1 ? 'two counts' : `${d.usage.seen.periods + 1} counts`) : 'counts' }} show</p>
                  <template v-if="d.usage.seen">
                    <p class="text-xl font-semibold">{{ qtyText(d.usage.seen.per_day) }} <span class="text-[13px] font-normal text-gray-600">a working day</span></p>
                    <p class="text-xs text-gray-600">used {{ qtyText(d.usage.seen.used) }} over {{ d.usage.seen.days }} working days</p>
                  </template>
                  <p v-else class="text-sm text-gray-600">Needs two counts</p>
                </div>
              </div>
              <p class="mt-2 text-xs text-gray-600">If the counts drift more than 10% from the planning number, update it on the Supplies tab.</p>
            </div>
            <div class="rounded-lg border border-gray-200 bg-white px-4 py-3.5 text-[13px] text-gray-700">
              <span class="text-sm font-semibold text-gray-900">{{ o.vendor_name }}'s lead times</span>
              <div class="mt-2 flex flex-wrap gap-7">
                <div>
                  <p class="text-xs text-gray-600">Last {{ o.lead_time.recent.length || '' }} order{{ o.lead_time.recent.length === 1 ? '' : 's' }}</p>
                  <p class="text-xl font-semibold">{{ o.lead_time.recent.length ? o.lead_time.recent.join(', ') : '—' }} <span v-if="o.lead_time.recent.length" class="text-[13px] font-normal text-gray-600">business days</span></p>
                </div>
                <div>
                  <p class="text-xs text-gray-600">{{ o.lead_time.basis === 'recent' ? 'Planning with the slowest' : o.lead_time.basis === 'vendor' ? 'Planning with the vendor\'s lead time' : 'Planning with (none set)' }}</p>
                  <p class="text-xl font-semibold">{{ o.lead_time.days }} <span class="text-[13px] font-normal text-gray-600">business days</span></p>
                </div>
              </div>
              <p class="mt-2 text-xs text-gray-600">Measured from the day each order was placed to the day it was received.</p>
            </div>
          </div>

          <!-- Stat tiles -->
          <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div class="rounded-lg border border-gray-200 bg-white px-4 py-3.5">
              <p class="text-[13px] text-gray-600">On hand now (estimated)</p>
              <p class="mt-0.5 text-[26px] font-semibold">{{ o.on_hand == null ? '—' : qtyText(o.on_hand) }}</p>
              <p class="text-xs text-gray-600">{{ onHandBasis }}</p>
            </div>
            <div class="rounded-lg border border-gray-200 bg-white px-4 py-3.5">
              <p class="text-[13px] text-gray-600">Runs out</p>
              <p class="mt-0.5 text-[26px] font-semibold" :class="o.status === 'critical' ? 'text-red-800' : ''">{{ o.runs_out_on ? dayLabel(o.runs_out_on) : o.status === 'unknown' ? '—' : 'Not within 4 months' }}</p>
              <p class="text-xs text-gray-600">{{ o.runs_out_on ? `${o.runs_out_working_days} working days, counting what's on order` : o.status === 'unknown' ? 'needs a count and a daily usage' : '' }}</p>
            </div>
            <div class="rounded-lg border border-gray-200 bg-white px-4 py-3.5">
              <p class="text-[13px] text-gray-600">Next order needed by</p>
              <p class="mt-0.5 text-[26px] font-semibold" :class="o.status === 'order_now' || o.status === 'critical' ? 'text-orange-800' : ''">{{ o.order_by ? (o.order_by <= d.today ? 'Now' : dayLabel(o.order_by)) : '—' }}</p>
              <p class="text-xs text-gray-600">{{ o.order_by && o.below_min_on ? `${o.lead_time.days} business days before it would drop below min` : o.status === 'unknown' ? '' : 'No new order needed for 4 months' }}</p>
            </div>
            <div class="rounded-lg border border-gray-200 bg-white px-4 py-3.5">
              <p class="text-[13px] text-gray-600">On order</p>
              <p class="mt-0.5 text-[26px] font-semibold">{{ o.on_order ? qtyText(o.on_order) : 'Nothing' }}</p>
              <p class="text-xs" :class="o.overdue_order ? 'font-medium text-red-800' : 'text-gray-600'">{{ onOrderText }}</p>
            </div>
          </div>

          <!-- Chart -->
          <div class="mt-4 rounded-lg border border-gray-200 bg-white px-4 py-4 shadow-sm">
            <SupplyChart
              v-if="o.daily_usage != null && o.last_count"
              :name="d.supply.name"
              :today="d.today"
              :min="o.min_qty"
              :max="o.max_qty"
              :on-hand="o.on_hand"
              :history="d.history"
              :projection="d.projection"
              :counts="d.counts"
              :receipts="d.receipts"
              :arrivals="arrivals"
              :order-by="o.order_by"
              :below-min-on="o.below_min_on"
              :runs-out-on="o.runs_out_on"
              :runs-out-no-delivery="o.runs_out_no_delivery"
            />
            <p v-else class="text-sm text-gray-600">
              The chart needs {{ o.last_count ? 'a daily usage' : 'a first count' }} to draw the projection.
              {{ o.last_count ? 'Set it on the Supplies tab.' : 'It appears after the next weekly count.' }}
            </p>
          </div>
        </template>

        <!-- History -->
        <div class="mt-4 overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          <table class="w-full min-w-[45rem] text-[13px]">
            <caption class="sr-only">What happened to this supply, newest first</caption>
            <thead class="bg-gray-50 text-left text-gray-600">
              <tr>
                <th scope="col" class="px-4 py-2.5 font-medium">Date</th>
                <th scope="col" class="px-4 py-2.5 font-medium">What happened</th>
                <th scope="col" class="px-4 py-2.5 text-right font-medium">Qty</th>
                <th scope="col" class="px-4 py-2.5 text-right font-medium">On hand</th>
                <th scope="col" class="px-4 py-2.5 text-right font-medium">Used / day since last count</th>
                <th scope="col" class="px-4 py-2.5 font-medium">By</th>
              </tr>
            </thead>
            <tbody class="text-gray-700">
              <tr v-if="!d.events.length"><td colspan="6" class="px-4 py-4 text-center text-gray-600">Nothing yet.</td></tr>
              <tr v-for="(e, i) in d.events" :key="i" class="border-t border-gray-100" :class="e.late ? 'bg-orange-50' : ''">
                <td class="whitespace-nowrap px-4 py-2">{{ dayLabel(e.date) }}</td>
                <td class="px-4 py-2" :class="e.late ? 'text-orange-800' : ''">{{ e.what }}</td>
                <td class="px-4 py-2 text-right">{{ e.qty == null ? '—' : (e.kind === 'received' ? '+' : '') + qtyText(e.qty) }}</td>
                <td class="px-4 py-2 text-right">{{ e.on_hand == null ? '—' : qtyText(e.on_hand) }}<span v-if="e.expected != null" class="text-gray-600"> (expected {{ qtyText(e.expected) }})</span></td>
                <td class="px-4 py-2 text-right">{{ e.used_per_day == null ? '—' : qtyText(e.used_per_day) }}</td>
                <td class="px-4 py-2">{{ e.by || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SupplyOutlook } from '~/composables/useSupplyData'
import { dayLabel, daysBetween } from '~/utils/supplyMath'
import { statusBadge, qtyText } from '~/utils/supplyStatus'
import SupplyChart from '~/components/supplies/SupplyChart.vue'

/**
 * One supply (docs/SUPPLIES.md phase 5, the picked "chart A"): where it stands, the usage
 * its counts show against the planning number, the vendor's lead times, the run-out
 * chart and what happened to it. Data: GET /api/supplies/:id/outlook.
 */
interface Detail {
  today: string
  supply: { id: string; name: string; description: string | null; vendor_part_number: string | null; sap_part_number: string | null; vendor_name: string; is_active: boolean }
  outlook: SupplyOutlook | null
  projection: { date: string; level: number; levelNoDelivery: number; arriving: number }[]
  history: { date: string; level: number; counted: boolean }[]
  counts: { date: string; qty: number }[]
  receipts: { date: string; qty: number }[]
  usage: { planning: number | null; seen: { per_day: number; used: number; days: number; periods: number } | null; drifts: boolean }
  events: { date: string; kind: string; what: string; qty: number | null; on_hand: number | null; expected: number | null; used_per_day: number | null; by: string | null; late: boolean }[]
}

const route = useRoute()
const d = ref<Detail | null>(null)
const o = computed(() => d.value?.outlook ?? null)
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
useHead(() => ({ title: d.value ? `${d.value.supply.name} · Supplies` : 'Supply' }))

const load = async () => {
  state.value = 'loading'
  try {
    d.value = await $fetch<Detail>(`/api/supplies/${route.params.id}/outlook`)
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    loadError.value = err?.data?.message || err?.message || "Couldn't load this supply."
    state.value = 'error'
  }
}
onMounted(load)
watch(() => route.params.id, load)

const headline = computed(() => {
  const s = o.value
  if (!s) return ''
  const badge = statusBadge(s).label
  if (s.status === 'ok' && s.next_arrival) return `OK · covered by the ${dayLabel(s.next_arrival.date)} delivery`
  if (s.status === 'critical' && s.runs_out_on) return `Critical · runs out ${dayLabel(s.runs_out_on)}`
  return badge
})
const onHandBasis = computed(() => {
  const s = o.value
  if (!s?.last_count) return 'not counted yet'
  const parts = [`${qtyText(s.last_count.qty)} counted ${dayLabel(s.last_count.date)}`]
  if (s.received_since) parts.push(`+ ${qtyText(s.received_since)} received`)
  if (s.daily_usage != null) parts.push(`− usage since at ${qtyText(s.daily_usage)} a day`)
  return parts.join(' ')
})
const onOrderText = computed(() => {
  const s = o.value
  if (!s) return ''
  if (s.overdue_order) {
    const n = daysBetween(s.overdue_order.date, d.value!.today)
    return `${s.overdue_order.confirmed ? 'confirmed for' : 'expected'} ${dayLabel(s.overdue_order.date)} — ${n} day${n === 1 ? '' : 's'} overdue`
  }
  if (s.next_arrival) return `${s.next_arrival.confirmed ? 'vendor confirmed' : 'not confirmed yet, expected'} ${dayLabel(s.next_arrival.date)}`
  return 'no open orders'
})
// What's on order, for the chart's labels (the projection already includes it).
const arrivals = computed(() => (d.value?.projection ?? []).filter((p) => p.arriving > 0)
  .map((p) => ({ date: p.date, qty: p.arriving, confirmed: o.value?.next_arrival?.date === p.date ? o.value.next_arrival.confirmed : true })))
</script>
