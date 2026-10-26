<!--
  "What's coming in" (docs/SUPPLIES.md phase 6) — the Team Leads' read-only calendar on the
  Purchase requests page: deliveries due on their ETA (dashed when the vendor hasn't
  confirmed), overdue and received, and purchase requests on the day they're due or came.
  No counts, orders placed or prices. GET /api/supply-incoming; drawn by MonthGrid.vue,
  the same grid as the coordinator's calendar.
-->
<template>
  <section class="space-y-3" aria-labelledby="incoming-title">
    <div v-if="state === 'loading'" class="rounded-lg bg-white p-6 text-center text-gray-500 shadow">Loading what's coming in…</div>
    <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
      <p class="text-red-700">Couldn't load what's coming in: {{ loadError }}</p>
      <button type="button" class="mt-2 font-medium text-red-700 underline" @click="load()">Retry</button>
    </div>
    <SuppliesMonthGrid
      v-else-if="data"
      title-id="incoming-title"
      :heading="`What's coming in · ${monthLabel(data.month)}`"
      :month="data.month"
      :today="data.today"
      :grid="data.grid"
      :work-days="data.work_days"
      :events="events"
      :legend="['received', 'due', 'overdue', 'request_due']"
      :busy="busy"
      note="Deliveries from the site's vendors and purchase requests, on the day they're due or came in. Click one for what's in it. A dashed delivery has no confirmed date from the vendor yet."
      @go="load"
    />
  </section>
</template>

<script setup lang="ts">
import type { OpenOrderOutlook } from '~/composables/useSupplyData'
import { dayLabel } from '~/utils/supplyMath'
import { qtyText } from '~/utils/supplyStatus'
import { dueEvent, receivedEvent, monthLabel, type CalEvent, type Delivery } from '~/utils/supplyCalendarEvents'

interface Incoming {
  month: string
  today: string
  grid: { start: string; end: string }
  work_days: number[]
  open_orders: OpenOrderOutlook[]
  deliveries: Delivery[]
  requests: {
    id: string; item: string; quantity: number; status: 'ordered' | 'received'; need_by: string
    ordered_on: string | null; expected_on: string | null; received_on: string | null; requested_by_name: string; requested_for: string | null; team_name: string | null
  }[]
}

const data = ref<Incoming | null>(null)
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const busy = ref(false)

const load = async (month?: string) => {
  busy.value = true
  try {
    data.value = await $fetch<Incoming>('/api/supply-incoming', { params: month ? { month } : {} })
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    loadError.value = err?.data?.message || err?.message || 'unknown error'
    if (state.value !== 'ready') state.value = 'error'
  } finally {
    busy.value = false
  }
}
onMounted(() => load())
defineExpose({ load: () => load(data.value?.month) })

const events = computed(() => {
  const d = data.value
  const out: CalEvent[] = []
  if (!d) return out
  for (const o of d.open_orders) out.push(dueEvent(o))
  for (const x of d.deliveries) out.push(receivedEvent(x))
  for (const r of d.requests) {
    const came = r.status === 'received'
    out.push({
      key: `req-${r.id}`, date: came ? r.received_on! : r.expected_on!, tone: came ? 'received' : 'request', icon: 'tag',
      title: came ? 'Received · Request' : 'Due · Request', detail: r.item,
      dialogTitle: `Purchase request: ${r.item}`,
      status: came ? `Came in ${dayLabel(r.received_on!)}` : `Ordered ${dayLabel(r.ordered_on!)} · due ${dayLabel(r.expected_on!)}`,
      statusCls: came ? 'text-emerald-700' : 'text-violet-800',
      facts: [['Quantity', qtyText(r.quantity)], ['Needed by', dayLabel(r.need_by)], ...(r.requested_for ? [['For', r.requested_for] as [string, string]] : []), ['Asked by', `${r.requested_by_name}${r.team_name ? ` (${r.team_name})` : ''}`]],
      lines: [],
    })
  }
  return out
})
</script>
