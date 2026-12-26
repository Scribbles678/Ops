<!--
  Supplies → Overview (docs/SUPPLIES.md): four numbers that each open what they count, the
  whole month, then needs attention, coming in and purchase requests. The full month stays on top of the lists
  (Michael, Oct and Dec 2026). Deliveries still due and every supply's status come from the
  outlook, the same numbers as the Supplies tab and a supply's page.
-->
<template>
  <section aria-label="Overview" class="space-y-6">
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <template v-if="state === 'ready' && cal && outlook">
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <UiStatTile label="Weekly count" :value="countTile.value" :sub="countTile.sub" :tone="countTile.late ? 'act' : 'none'" :action="() => go('count')" />
        <UiStatTile label="Needs attention" :value="attention.length" :sub="attentionSub" :tone="outNow ? 'bad' : attention.length ? 'act' : 'none'" :action="showAttention" />
        <UiStatTile label="Deliveries" :value="late.length ? `${late.length} late` : dueSoon" :sub="late.length ? `${dueSoon} more due this week` : 'due this week'" :action="() => go('orders', 'on-the-way')" />
        <UiStatTile label="To order" :value="toOrder.lines" :sub="toOrder.lines ? `from ${countText(toOrder.vendors, 'vendor')}` : 'nothing waiting'" :action="() => go('orders', 'to-order')" />
      </div>

      <div>
        <p v-if="monthError" role="alert" class="form-error mb-2">{{ monthError }}</p>
        <SuppliesMonthGrid
          title-id="overview-month"
          :month="cal.month"
          :today="cal.today"
          :grid="cal.grid"
          :work-days="cal.work_days"
          :closed-days="cal.closed_days"
          :events="events"
          :busy="monthBusy"
          @go="goMonth"
        />
      </div>

      <div ref="attentionList" class="scroll-mt-4">
        <h2 class="mb-2 text-base font-semibold text-gray-900">Needs attention</h2>
        <p v-if="!attention.length" class="panel px-4 py-6 text-center text-sm text-gray-600">Nothing. Every supply is covered.</p>
        <div v-else class="panel overflow-hidden">
          <table class="table-std">
            <thead><tr><th class="w-[36%]">Supply</th><th class="w-[20%]">Status</th><th class="w-[18%]">On hand</th><th class="w-[26%]">On order</th></tr></thead>
            <tbody>
              <tr v-for="s in attention.slice(0, limit)" :key="s.id" class="fold-2">
                <th scope="row" class="max-md:min-w-0 max-md:flex-1 max-md:basis-1/2"><NuxtLink :to="`/supplies/${s.id}`" class="font-semibold text-blue-700 hover:underline">{{ s.name }}</NuxtLink><span class="sub">{{ s.vendor_name }}</span></th>
                <td class="fold-side max-md:self-start"><UiBadge :tone="statusBadge(s).tone">{{ statusBadge(s).label }}</UiBadge></td>
                <td class="fold-next" data-label="On hand">{{ s.on_hand == null ? '—' : qtyText(s.on_hand) }} {{ s.uom }}<span class="max-md:ml-1 md:block md:text-[13px] md:text-gray-600"> min {{ qtyText(s.min_qty) }}</span></td>
                <td class="fold-next" data-label="On order">
                  <template v-if="s.overdue_order">{{ qtyText(s.on_order) }}, <span class="font-medium text-red-800">{{ countText(daysBetween(s.overdue_order.date, cal.today), 'day') }} late</span></template>
                  <template v-else-if="s.next_arrival">{{ qtyText(s.on_order) }}, {{ s.next_arrival.confirmed ? '' : 'probably ' }}{{ dayLabel(s.next_arrival.date) }}</template>
                  <template v-else>Nothing</template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <button v-if="attention.length > limit" type="button" class="btn-line mt-3" @click="limit = attention.length">Show all {{ attention.length }}</button>
        <p v-if="outlook.summary.unknown" class="mt-2 text-[13px] text-gray-600">{{ countText(outlook.summary.unknown, 'supply isn\'t', 'supplies aren\'t') }} here because {{ outlook.summary.unknown === 1 ? 'it has' : 'they have' }} no count or no daily usage yet.</p>
        <p class="mt-2 text-[13px] text-gray-600">{{ countText(outlook.summary.below_min, 'supply is', 'supplies are') }} below min. <NuxtLink :to="{ query: { tab: 'supplies', view: 'stock' } }" class="link">See every supply</NuxtLink></p>
      </div>

      <div class="grid items-start gap-6 lg:grid-cols-2">
        <div>
          <h2 class="mb-2 flex items-center justify-between text-base font-semibold text-gray-900">Coming in <NuxtLink :to="{ query: { tab: 'orders', view: 'on-the-way' } }" class="link text-sm">See all</NuxtLink></h2>
          <ul class="panel divide-y divide-gray-200 text-sm">
            <li v-for="o in outlook.open_orders.slice(0, PANEL)" :key="o.id" class="flex items-start justify-between gap-3 px-4 py-2.5">
              <span class="min-w-0 break-words"><span class="font-medium text-gray-900">{{ o.vendor_name }}</span><span class="block text-[13px] text-gray-600">{{ whatIsComing(o) }}</span></span>
              <span class="shrink-0 text-right" :class="o.overdue ? 'font-medium text-red-800' : 'text-gray-900'">{{ o.overdue ? `${countText(daysBetween(o.eta!, cal.today), 'day')} late` : o.eta ? dayLabel(o.eta) : 'No date yet' }}<span v-if="o.eta_kind === 'estimated'" class="block text-[13px] font-normal text-orange-800">not confirmed</span><span v-else-if="o.moved_from" class="block text-[13px] font-normal text-gray-600">was {{ dayLabel(o.moved_from) }}</span></span>
            </li>
            <li v-if="!outlook.open_orders.length" class="px-4 py-6 text-center text-gray-600">Nothing on order.</li>
          </ul>
        </div>
        <div>
          <h2 class="mb-2 flex items-center justify-between text-base font-semibold text-gray-900">Purchase requests <NuxtLink :to="{ query: { tab: 'orders', view: 'requests' } }" class="link text-sm">See all</NuxtLink></h2>
          <ul class="panel divide-y divide-gray-200 text-sm">
            <li v-for="r in requests.slice(0, PANEL)" :key="r.id" class="flex items-start justify-between gap-3 px-4 py-2.5">
              <span class="min-w-0 break-words"><span class="font-medium text-gray-900">{{ r.item }}</span><span class="block text-[13px]" :class="r.need_by < cal.today ? 'font-medium text-red-800' : 'text-gray-600'">Needed by {{ dayLabel(r.need_by) }}</span></span>
              <UiBadge class="shrink-0" :tone="r.status === 'ordered' ? 'info' : 'act'">{{ r.status === 'ordered' ? 'Ordered' : 'New' }}</UiBadge>
            </li>
            <li v-if="!requests.length" class="px-4 py-6 text-center text-gray-600">No open requests.</li>
          </ul>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type OpenOrderOutlook, type PurchaseRequest, type SupplyCountSummary, type ToOrderList } from '~/composables/useSupplyData'
import { dayLabel, addDaysISO, daysBetween } from '~/utils/supplyMath'
import { statusBadge, qtyText } from '~/utils/supplyStatus'
import { monthEvents, type CalendarMonth } from '~/utils/supplyCalendarEvents'
import { countText, errorText } from '~/utils/supplyFormat'

const { outlook, loadOutlook, settingsVersion, requestsVersion } = useSupplyData()
const toast = useToast()

interface CountList { today: string; due_date: string; counts: SupplyCountSummary[] }
const cal = ref<CalendarMonth | null>(null)
const counts = ref<CountList | null>(null)
const suggestions = ref<ToOrderList | null>(null)
const requests = ref<PurchaseRequest[]>([])
const month = ref('')
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
/** The newest request for a month wins, however the replies come back. */
let asked = 0
const load = async () => {
  const mine = ++asked
  try {
    const [c, , k, s, r] = await Promise.all([
      $fetch<CalendarMonth>('/api/supply-calendar', { params: month.value ? { month: month.value } : {} }),
      loadOutlook(),
      $fetch<CountList>('/api/supply-counts'),
      $fetch<ToOrderList>('/api/supply-order-suggestions'),
      $fetch<{ open: PurchaseRequest[] }>('/api/supply-requests'),
    ])
    requests.value = r.open
    counts.value = k
    suggestions.value = s
    if (mine === asked) { cal.value = c; month.value = c.month }
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    // A refresh that failed leaves the screen as it was.
    if (state.value === 'ready') { toast.error(errorText(err, "Couldn't refresh the overview.")); return }
    loadError.value = errorText(err, "Couldn't load the overview.")
    state.value = 'error'
  }
}
onMounted(load)
watch([settingsVersion, requestsVersion], load)
defineExpose({ load })

const monthBusy = ref(false)
const monthError = ref('')
const goMonth = async (m: string) => {
  const mine = ++asked
  monthBusy.value = true
  monthError.value = ''
  try {
    const c = await $fetch<CalendarMonth>('/api/supply-calendar', { params: { month: m } })
    if (mine === asked) { cal.value = c; month.value = m }
  } catch (err: any) {
    if (mine === asked) monthError.value = errorText(err, "Couldn't load that month.")
  } finally {
    if (mine === asked) monthBusy.value = false
  }
}
const events = computed(() => (cal.value ? monthEvents(cal.value, outlook.value?.open_orders ?? []) : []))

// ---- The numbers -------------------------------------------------------------------------------
const countTile = computed(() => {
  const { today, due_date: due, counts: list } = counts.value!
  const latest = list[0]
  if (latest && !latest.finished_at) {
    const late = today > latest.on_time_until
    return { value: `${latest.counted} of ${latest.lines}`, sub: `due ${dayLabel(latest.due_date)}${late ? ', late' : ''}`, late }
  }
  if (!latest || latest.due_date < due) {
    return { value: due < today ? 'Not started' : 'Due', sub: due === today ? 'today' : `${due < today ? 'was due ' : ''}${dayLabel(due)}`, late: due < today }
  }
  return { value: 'Done', sub: `${dayLabel(latest.finished_on!)}, next ${dayLabel(cal.value!.next_due_date)}`, late: false }
})
/** What someone has to act on now. A supply its order covers, or one that reaches min next week, isn't. */
const attention = computed(() => (outlook.value?.supplies ?? []).filter((s) => s.status === 'critical' || s.status === 'order_now'))
const outNow = computed(() => attention.value.filter((s) => (s.on_hand ?? 1) <= 0).length)
const attentionSub = computed(() => {
  if (outNow.value) return `${countText(outNow.value, 'is', 'are')} out now`
  const next = attention.value.map((s) => s.runs_out_on).filter(Boolean).sort()[0]
  return next ? `first runs out ${dayLabel(next)}` : attention.value.length ? 'supplies' : 'all covered'
})
const late = computed(() => (outlook.value?.open_orders ?? []).filter((o) => o.overdue))
const dueSoon = computed(() => {
  const end = addDaysISO(cal.value!.today, 6)
  return (outlook.value?.open_orders ?? []).filter((o) => !o.overdue && o.eta && o.eta <= end).length
})
const toOrder = computed(() => {
  const lines = (suggestions.value?.lines ?? []).filter((l) => !l.dismissed_at)
  return { lines: lines.length, vendors: new Set(lines.map((l) => l.vendor_id)).size }
})

const router = useRouter()
const go = (tab: string, view?: string) => router.push({ query: view ? { tab, view } : { tab } })
const attentionList = ref<HTMLElement | null>(null)
const showAttention = () => attentionList.value?.scrollIntoView({ block: 'start' })
const limit = ref(5)
/** How many the two short lists show. */
const PANEL = 5
const whatIsComing = (o: OpenOrderOutlook) => {
  const first = o.lines[0]
  return first ? `${first.supply_name}${o.lines.length > 1 ? ` and ${o.lines.length - 1} more` : ''}` : ''
}
</script>
