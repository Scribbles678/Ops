<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <UiPageHeader :title="d?.supply.name ?? 'Supply'" :subtitle="subtitle" :back="{ to: '/supplies?tab=supplies', label: 'Supplies' }" />
      <UiLoadState :state="state" :message="loadError" @retry="load" />

      <template v-if="state === 'ready' && d">
        <p class="-mt-2 mb-4">
          <UiBadge v-if="o" :tone="statusBadge(o).tone" class="!text-sm">{{ statusBadge(o).label }}</UiBadge>
          <UiBadge v-else class="!text-sm">Inactive</UiBadge>
        </p>

        <!-- A planning number that needs changing, with the better one ready to use -->
        <div v-for="a in advice" :key="a.text" class="panel mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 !border-orange-300 !bg-orange-50 px-4 py-3">
          <p class="min-w-0 flex-1 basis-60 text-sm text-orange-900">{{ a.text }}</p>
          <button v-if="!viewOnly" type="button" class="btn-line" @click="changing = a.values">{{ a.button }}</button>
        </div>

        <div v-if="o" class="grid gap-4 lg:grid-cols-3">
          <div class="panel min-w-0 p-3 sm:p-4 lg:col-span-2">
            <SuppliesSupplyChart
              v-if="o.daily_usage != null && o.last_count"
              :name="o.name"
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
              :runs-out-on="o.runs_out_on"
              :runs-out-no-delivery="o.runs_out_no_delivery"
            />
            <p v-else class="py-6 text-center text-sm text-gray-700">{{ o.last_count ? 'Set the daily usage to see when this runs out.' : 'The chart starts with its first weekly count.' }}</p>
          </div>

          <div class="panel min-w-0 px-4 py-1">
            <dl class="divide-y divide-gray-200">
              <div v-for="f in facts" :key="f.name" class="flex items-start justify-between gap-4 py-2.5 text-[15px]">
                <dt class="flex shrink-0 items-center gap-1 text-gray-600">{{ f.name }}<UiHelpButton v-if="f.how" title="How on hand is worked out" :how="HELP" :numbers="f.how" numbers-title="This supply" /></dt>
                <dd class="min-w-0 break-words text-right font-medium" :class="f.bad ? 'text-red-800' : 'text-gray-900'">{{ f.value }}<span v-if="f.note" class="block text-[13px] font-normal text-gray-600">{{ f.note }}</span></dd>
              </div>
            </dl>
            <button v-if="!viewOnly" type="button" class="btn-line my-3 w-full" @click="changing = {}">Change min, max or usage</button>
          </div>
        </div>

        <h2 class="mb-2 mt-6 text-base font-semibold text-gray-900">What happened</h2>
        <div class="panel overflow-hidden">
          <table v-if="d.events.length" class="table-std">
            <thead><tr><th class="w-[15%]">Date</th><th class="w-[31%]">What</th><th class="num w-[12%]">Quantity</th><th class="num w-[15%]">On hand</th><th class="num w-[13%]">Used a day</th><th class="w-[14%]">By</th></tr></thead>
            <tbody>
              <tr v-for="(e, i) in d.events.slice(0, all ? undefined : SHORT)" :key="i">
                <th scope="row" class="max-md:grow">{{ dayLabel(e.date) }}</th>
                <td class="max-md:order-2 max-md:basis-full" :class="e.late ? 'font-medium text-orange-800' : ''">{{ e.what }}</td>
                <td class="num max-md:order-1"><template v-if="e.qty != null">{{ e.kind === 'received' ? '+' : '' }}{{ qtyText(e.qty) }}</template></td>
                <td class="num max-md:order-3" :data-label="e.on_hand == null ? undefined : 'On hand'"><template v-if="e.on_hand != null">{{ qtyText(e.on_hand) }}<span v-if="e.expected != null" class="sub max-md:!inline"> expected {{ qtyText(e.expected) }}</span></template></td>
                <td class="num max-md:order-3" :data-label="e.used_per_day == null ? undefined : 'Used a day'"><template v-if="e.used_per_day != null">{{ qtyText(e.used_per_day) }}</template></td>
                <td class="max-md:order-3" :data-label="e.by ? 'By' : undefined"><template v-if="e.by">{{ e.by }}</template></td>
              </tr>
            </tbody>
          </table>
          <p v-else class="px-4 py-6 text-center text-sm text-gray-600">Nothing yet. Counts, orders and deliveries show here.</p>
        </div>
        <button v-if="d.events.length > SHORT && !all" type="button" class="btn-line mt-3" @click="all = true">Show more ({{ d.events.length - SHORT }} left)</button>
      </template>

      <SuppliesMinMaxWindow v-if="changing && o" :supply="o" :suggested="changing" @close="changing = null" @saved="changing = null; load()" />
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Supply, SupplyOutlook } from '~/composables/useSupplyData'
import { dayLabel, workingDaysBetween } from '~/utils/supplyMath'
import { statusBadge, onOrderText, soldByText, qtyText } from '~/utils/supplyStatus'
import { countText, errorText } from '~/utils/supplyFormat'

/**
 * One supply (docs/SUPPLIES.md): where it stands, the chart, the plain facts, and what
 * happened to it. Its min, max and daily usage can be changed here, with a better number
 * offered when the min is too low for the vendor or the counts disagree with the usage.
 * Data: GET /api/supplies/:id/outlook.
 */
interface Detail {
  today: string
  work_days: number[]
  closed_days: string[]
  supply: { id: string; name: string; description: string | null; vendor_part_number: string | null; sap_part_number: string | null; vendor_name: string; is_active: boolean } & Pick<Supply, 'uom' | 'order_unit' | 'order_unit_size'>
  /** null when it's inactive. */
  outlook: SupplyOutlook | null
  projection: { date: string; level: number; levelNoDelivery: number; arriving: number }[]
  history: { date: string; level: number; counted: boolean }[]
  counts: { date: string; qty: number }[]
  receipts: { date: string; qty: number }[]
  usage: { planning: number | null; seen: { per_day: number; used: number; days: number; periods: number } | null; drifts: boolean }
  events: { date: string; kind: string; what: string; qty: number | null; on_hand: number | null; expected: number | null; used_per_day: number | null; by: string | null; late: boolean }[]
}

const route = useRoute()
const toast = useToast()
const { viewOnly } = useAuth()
const d = ref<Detail | null>(null)
const o = computed(() => d.value?.outlook ?? null)
useHead(() => ({ title: d.value ? `${d.value.supply.name} · Supplies` : 'Supply' }))

const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const load = async () => {
  const id = String(route.params.id)
  if (d.value?.supply.id !== id) state.value = 'loading'
  try {
    d.value = await $fetch<Detail>(`/api/supplies/${id}/outlook`)
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    if (state.value === 'ready') return void toast.error(`Couldn't refresh this supply: ${errorText(err, 'no connection')}`)
    loadError.value = errorText(err, "Couldn't load this supply.")
    state.value = 'error'
  }
}
onMounted(load)
watch(() => route.params.id, (id) => { if (id) load() })

const SHORT = 10
const all = ref(false)

const subtitle = computed(() => {
  if (!d.value) return ''
  return `${d.value.supply.vendor_name} · sold by the ${soldByText(d.value.supply)}`
})

// ---- Change min, max or daily usage ---------------------------------------------------------
/** The window is open, with these values already typed in. */
const changing = ref<{ min_qty?: number; daily_usage?: number } | null>(null)
const advice = computed(() => {
  const out: { text: string; button: string; values: { min_qty?: number; daily_usage?: number } }[] = []
  const [s, u] = [o.value, d.value?.usage]
  if (s?.min_suggested != null) out.push({ text: `Min is too low: it would run out before an order arrives. Try ${qtyText(s.min_suggested)}.`, button: 'Change min', values: { min_qty: s.min_suggested } })
  if (s && u?.seen && u.seen.per_day > 0 && (u.drifts || u.planning == null)) {
    out.push({ text: `The counts show ${qtyText(u.seen.per_day)} used a day${u.planning == null ? '' : `, not ${qtyText(u.planning)}`}.`, button: u.planning == null ? 'Set usage' : 'Change usage', values: { daily_usage: u.seen.per_day } })
  }
  return out
})

// ---- The facts -----------------------------------------------------------------------------------
const HELP = ["It's an estimate: the last count, plus what was delivered since, less the daily usage for each day the site worked."]
const onHandSums = computed(() => {
  const s = o.value!
  if (!s.last_count) return undefined
  const worked = workingDaysBetween(s.last_count.date, d.value!.today, { weekdays: d.value!.work_days, closed: d.value!.closed_days })
  return [
    `${qtyText(s.last_count.qty)} counted ${dayLabel(s.last_count.date)}`,
    s.received_since ? `+ ${qtyText(s.received_since)} delivered since` : '',
    s.daily_usage == null ? 'Daily usage not set, so nothing is taken off' : `− ${qtyText(s.daily_usage)} a day for ${countText(worked, 'working day')}`,
    `= ${qtyText(s.on_hand ?? 0)} ${s.uom}${s.on_hand === 0 ? ' (never below 0)' : ''}`,
  ].filter(Boolean)
})
interface Fact { name: string; value: string; note?: string; bad?: boolean; how?: string[] }
const facts = computed(() => {
  const s = o.value!
  const { supply, today, usage } = d.value!
  const known = s.status !== 'unknown'
  const lead = s.lead_time
  const seen = usage.seen && qtyText(usage.seen.per_day)
  const parts = [supply.vendor_part_number && `Vendor ${supply.vendor_part_number}`, supply.sap_part_number && `SAP ${supply.sap_part_number}`].filter(Boolean).join(', ')
  const onOrder = onOrderText(s, today, true)
  const out: Fact[] = [
    { name: 'On hand now', value: s.on_hand == null ? 'Not counted yet' : `${qtyText(s.on_hand)} ${s.uom}`, how: onHandSums.value },
    { name: 'On order', value: onOrder[0]!.toUpperCase() + onOrder.slice(1), bad: !!s.overdue_order },
    { name: 'Runs out', value: s.on_hand === 0 ? 'Out now' : s.runs_out_on ? dayLabel(s.runs_out_on) : known ? 'Not in the next 4 months' : '—', note: s.on_hand && s.runs_out_working_days ? countText(s.runs_out_working_days, 'working day') : '', bad: s.status === 'critical' },
    { name: 'Order by', value: !known ? '—' : !s.order_by ? 'Not in the next 4 months' : s.order_by <= today ? 'Now' : dayLabel(s.order_by) },
    { name: 'Min and max', value: `${qtyText(s.min_qty)} and ${qtyText(s.max_qty)}` },
    { name: 'Last counted', value: s.last_count ? dayLabel(s.last_count.date) : 'Not yet', note: s.last_count ? `${qtyText(s.last_count.qty)} ${s.uom}` : '' },
    { name: 'Used a day', value: s.daily_usage == null ? 'Not set' : qtyText(s.daily_usage), note: !seen ? 'Two counts will show what is really used' : s.daily_usage != null && !usage.drifts ? `Counts agree: ${seen}` : `The counts show ${seen}` },
    {
      name: 'Takes to arrive',
      value: countText(lead.days, 'working day'),
      note: lead.recent.length > 1 ? `Last ${lead.recent.length} orders: ${lead.recent.join(', ')}` : lead.recent.length ? `Last order: ${lead.recent[0]}` : lead.basis === 'vendor' ? "The vendor's usual lead time" : 'A guess: no lead time is set',
    },
  ]
  if (parts) out.push({ name: 'Part numbers', value: parts })
  if (supply.description) out.push({ name: 'About', value: supply.description })
  return out
})

/** What's on order, for the chart. Only the first is known to be confirmed or not. */
const arrivals = computed(() => (d.value?.projection ?? []).filter((p) => p.arriving > 0).map((p) => {
  const next = o.value?.next_arrival
  return { date: p.date, qty: p.arriving, confirmed: !!next?.confirmed && next.date === p.date && next.qty === p.arriving }
}))
</script>
