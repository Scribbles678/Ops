<!--
  "What's coming in" (docs/SUPPLIES.md): the Team Leads' read-only calendar on the Purchase
  requests page. Deliveries on the day they're expected or came, and purchase requests
  on the day they're expected or came. No counts, orders placed or prices.
  GET /api/supply-incoming; drawn by MonthGrid.vue like the Overview's calendar.
-->
<template>
  <section aria-labelledby="incoming-title">
    <UiLoadState :state="state" :message="loadError" @retry="load(asked)" />
    <SuppliesMonthGrid
      v-if="data"
      :class="state === 'ready' ? '' : 'mt-3'"
      title-id="incoming-title"
      heading="What's coming in"
      :help="HELP"
      :month="data.month"
      :today="data.today"
      :grid="data.grid"
      :work-days="data.work_days"
      :closed-days="data.closed_days"
      :events="events"
      :busy="busy"
      @go="load"
    />
  </section>
</template>

<script setup lang="ts">
import type { OpenOrderOutlook } from '~/composables/useSupplyData'
import { dayLabel } from '~/utils/supplyMath'
import { qtyText } from '~/utils/supplyStatus'
import { errorText } from '~/utils/supplyFormat'
import { dueEvent, receivedEvent, type CalEvent, type Delivery } from '~/utils/supplyCalendarEvents'

const HELP = [
  "Deliveries from the site's vendors and purchase requests, on the day they're expected or came in. Open one for what's in it.",
  "A dashed line means the vendor hasn't given a date, so the day is worked out from how long it usually takes.",
  "Days the site doesn't work are shaded.",
]

interface Incoming {
  month: string
  today: string
  grid: { start: string; end: string }
  work_days: number[]
  closed_days: string[]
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
/** The month last asked for ('' = this one); only its reply is shown, however the replies come back. */
const asked = ref('')
let ticket = 0
const load = async (month = '') => {
  const mine = ++ticket
  asked.value = month
  if (state.value === 'error') state.value = 'loading'
  busy.value = true
  try {
    const got = await $fetch<Incoming>('/api/supply-incoming', { params: month ? { month } : {} })
    if (mine !== ticket) return
    data.value = got
    state.value = 'ready'
  } catch (err: any) {
    if (mine !== ticket || err?.statusCode === 401) return
    loadError.value = errorText(err, "Couldn't load what's coming in.")
    state.value = 'error'
  } finally {
    if (mine === ticket) busy.value = false
  }
}
onMounted(() => load())

const events = computed(() => {
  const d = data.value
  if (!d) return []
  const out: CalEvent[] = [...d.open_orders.map((o) => dueEvent(o)), ...d.deliveries.map((x) => receivedEvent(x))]
  for (const r of d.requests) {
    const came = r.status === 'received'
    const late = !came && r.expected_on! < d.today
    out.push({
      key: `req-${r.id}`, date: came ? r.received_on! : r.expected_on!, tone: came ? 'received' : late ? 'overdue' : 'request', icon: 'tag',
      title: came ? 'Request here' : late ? 'Request late' : 'Request expected', detail: r.item,
      dialogTitle: r.item,
      status: came ? `Came in ${dayLabel(r.received_on!)}` : `Expected ${dayLabel(r.expected_on!)}${late ? ', not here yet' : ''}`,
      statusCls: came ? 'text-green-800' : late ? 'text-red-800' : 'text-gray-800',
      facts: [['How many', qtyText(r.quantity)], ...(r.ordered_on ? [['Ordered', dayLabel(r.ordered_on)] as [string, string]] : []), ['Needed by', dayLabel(r.need_by)], ...(r.requested_for ? [['For', r.requested_for] as [string, string]] : []), ['Asked by', `${r.requested_by_name}${r.team_name ? ` (${r.team_name})` : ''}`]],
      lines: [],
    })
  }
  return out
})
</script>
