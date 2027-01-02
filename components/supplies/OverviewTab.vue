<!--
  Supplies → Overview (docs/SUPPLIES.md): where this week's count and orders stand in one line
  (Jan 2027: only the coordinator can look in Ariba), four numbers that each open the tab where that work
  is done, then the whole month (Michael, Dec 28 2026). Three lists sat under the month until
  then, each a copy of the top of Stock, On the way or Requests. Deliveries still due and every
  supply's status come from the outlook, the same numbers as those tabs.
-->
<template>
  <section aria-label="Overview" class="space-y-6">
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <template v-if="state === 'ready' && cal && outlook">
      <NuxtLink v-if="week" :to="{ query: { tab: 'orders', view: 'to-order' } }" class="panel flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-[15px] hover:bg-gray-50">
        <span class="min-w-0 font-medium text-gray-900">{{ weekText(week) }}<span v-if="week.overdue && week.ordered < week.vendors" class="ml-2 inline-block"><UiBadge tone="act">{{ week.vendors - week.ordered }} not ordered yet</UiBadge></span></span>
        <span class="link shrink-0">See the orders</span>
      </NuxtLink>
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <UiStatTile label="Weekly count" :value="countTile.value" :sub="countTile.sub" :tone="countTile.late ? 'act' : 'none'" :action="() => go('count')" />
        <UiStatTile label="Needs attention" :value="attention.length ? countText(attention.length, 'supply', 'supplies') : 'Nothing'" :sub="attentionSub" :tone="attention.some((s) => s.status === 'critical') ? 'bad' : attention.length ? 'act' : 'none'" :action="() => go('supplies', { view: 'stock', all: '1' })" />
        <UiStatTile label="Deliveries" :value="late.length ? `${late.length} late` : dueSoon" :sub="late.length ? `${dueSoon} more due this week` : 'due this week'" :action="() => go('orders', { view: 'on-the-way' })" />
        <UiStatTile label="Requests" :value="requests.length ? `${requests.length} open` : 'None'" :sub="requestsSub" :tone="requestsLate ? 'bad' : 'none'" :action="() => go('orders', { view: 'requests' })" />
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
    </template>
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type OrderWeek, type PurchaseRequest, type SupplyCountSummary } from '~/composables/useSupplyData'
import { dayLabel, addDaysISO } from '~/utils/supplyMath'
import { monthEvents, type CalendarMonth } from '~/utils/supplyCalendarEvents'
import { countText, errorText } from '~/utils/supplyFormat'
import { weekText } from '~/utils/supplyStatus'

const { outlook, loadOutlook, settingsVersion, requestsVersion } = useSupplyData()
const toast = useToast()

/** count_id is this week's count; null while nobody has entered a number. */
interface CountList { today: string; due_date: string; count_id: string | null; counts: SupplyCountSummary[] }
const cal = ref<CalendarMonth | null>(null)
const counts = ref<CountList | null>(null)
const requests = ref<PurchaseRequest[]>([])
const week = ref<OrderWeek | null>(null)
const month = ref('')
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
/** The newest request for a month wins, however the replies come back. */
let asked = 0
const load = async () => {
  const mine = ++asked
  try {
    const [c, , k, r, w] = await Promise.all([
      $fetch<CalendarMonth>('/api/supply-calendar', { params: month.value ? { month: month.value } : {} }),
      loadOutlook(),
      $fetch<CountList>('/api/supply-counts'),
      $fetch<{ open: PurchaseRequest[] }>('/api/supply-requests'),
      $fetch<OrderWeek>('/api/supply-order-week'),
    ])
    week.value = w
    requests.value = r.open
    counts.value = k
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
/** "today", "tomorrow", else "Tue, Dec 29". */
const dayWord = (iso: string) => {
  const { today } = cal.value!
  return iso === today ? 'today' : iso === addDaysISO(today, 1) ? 'tomorrow' : dayLabel(iso)
}
const countTile = computed(() => {
  const { today, due_date: due, count_id: id, counts: list } = counts.value!
  const mine = list.find((c) => c.id === id)
  if (mine && !mine.finished_on) {
    const late = today > mine.on_time_until
    return { value: `${mine.counted} of ${mine.lines}`, sub: `due ${dayWord(mine.due_date)}${late ? ', late' : ''}`, late }
  }
  if (!mine) {
    return { value: due < today ? 'Not started' : 'Due', sub: due === today ? 'today' : `${due < today ? 'was due ' : ''}${dayLabel(due)}`, late: due < today }
  }
  return { value: 'Done', sub: `${dayLabel(mine.finished_on!)}, next ${dayLabel(cal.value!.next_due_date)}`, late: false }
})
/** What someone has to act on now. A supply its order covers, or one that reaches min next week, isn't. */
const attention = computed(() => (outlook.value?.supplies ?? []).filter((s) => s.status === 'critical' || s.status === 'order_now'))
const outNow = computed(() => attention.value.filter((s) => (s.on_hand ?? 1) <= 0).length)
const attentionSub = computed(() => {
  if (outNow.value) return `${countText(outNow.value, 'is', 'are')} out now`
  const next = attention.value.map((s) => s.runs_out_on).filter(Boolean).sort()[0]
  return next ? `first runs out ${dayWord(next)}` : attention.value.length ? 'to order' : 'every supply is covered'
})
const late = computed(() => (outlook.value?.open_orders ?? []).filter((o) => o.overdue))
const dueSoon = computed(() => {
  const end = addDaysISO(cal.value!.today, 6)
  return (outlook.value?.open_orders ?? []).filter((o) => !o.overdue && o.eta && o.eta <= end).length
})
const requestsLate = computed(() => requests.value.filter((r) => r.need_by < cal.value!.today).length)
const requestsSub = computed(() => {
  if (requestsLate.value) return `${requestsLate.value} past ${requestsLate.value === 1 ? 'its' : 'their'} day`
  const next = requests.value.map((r) => r.need_by).sort()[0]
  return next ? `next needed ${dayWord(next)}` : 'nothing asked for'
})

const router = useRouter()
const go = (tab: string, query: Record<string, string> = {}) => router.push({ query: { tab, ...query } })
</script>
