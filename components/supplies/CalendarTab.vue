<!--
  Supplies → Calendar (docs/SUPPLIES.md phase 5; the picked design: calendar A with B's
  panels below it). Summary tiles, a month of counts, orders, deliveries and purchase
  requests' needed-by dates, then Needs attention (soonest run-out first), Coming in and
  Purchase requests. Every entry opens its details. The month comes from
  GET /api/supply-calendar; deliveries still due, and every supply's status, from the
  outlook (GET /api/supply-outlook) — the same numbers as the status list and the chart.
  The grid itself is components/supplies/MonthGrid.vue, shared with the Team Leads' view.
-->
<template>
  <section class="space-y-5" aria-labelledby="calendar-title">
    <div v-if="state === 'loading'" class="rounded-lg bg-white p-6 text-center text-gray-500 shadow">Loading the calendar…</div>
    <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
      <p class="text-red-700">Couldn't load the calendar: {{ loadError }}</p>
      <button type="button" class="mt-2 font-medium text-red-700 underline" @click="loadAll()">Retry</button>
    </div>

    <template v-else-if="cal && outlook">
      <SuppliesMonthGrid
        title-id="calendar-title"
        :month="cal.month"
        :today="cal.today"
        :grid="cal.grid"
        :work-days="cal.work_days"
        :events="events"
        :legend="['count_done', 'count_late', 'order', 'received', 'due', 'overdue', 'request_need']"
        :busy="monthBusy"
        note="Click any entry for its details. Days the site doesn't work are shaded. A dashed delivery has no confirmed ETA from the vendor yet — it's placed by the vendor's lead time."
        @go="goMonth"
      >
        <template #before>
          <!-- Summary tiles -->
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div class="rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm">
              <p class="text-[13px] text-gray-600">Next weekly count</p>
              <template v-if="countTile.inProgress">
                <p class="mt-1 text-2xl font-semibold text-gray-900">In progress</p>
                <p class="mt-1 text-xs" :class="countTile.late ? 'font-medium text-orange-800' : 'text-gray-600'">{{ countTile.inProgress }}</p>
              </template>
              <template v-else>
                <p class="mt-1 text-2xl font-semibold" :class="countTile.late ? 'text-orange-800' : 'text-gray-900'">{{ countTile.big }}</p>
                <p class="mt-1 text-xs text-gray-600">{{ countTile.sub }}</p>
              </template>
            </div>
            <div class="rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm">
              <p class="text-[13px] text-gray-600">Below min right now</p>
              <p class="mt-1 text-2xl font-semibold text-gray-900">{{ outlook.summary.below_min }} suppl{{ outlook.summary.below_min === 1 ? 'y' : 'ies' }}</p>
              <p v-if="soonestRunOut" class="mt-1 flex items-center gap-1 text-xs font-medium text-red-800">
                <svg aria-hidden="true" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
                {{ soonestRunOut.name }} runs out {{ dayLabel(soonestRunOut.runs_out_on!) }}
              </p>
              <p v-else class="mt-1 text-xs text-gray-600">Nothing projected to run out<template v-if="outlook.summary.unknown"> · {{ outlook.summary.unknown }} can't be projected yet</template></p>
            </div>
            <div class="rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm">
              <p class="text-[13px] text-gray-600">Deliveries due this week</p>
              <p class="mt-1 text-2xl font-semibold text-gray-900">{{ dueThisWeek }}</p>
              <p v-if="overdueOrders.length" class="mt-1 flex items-center gap-1 text-xs font-medium text-red-800">
                <svg aria-hidden="true" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /></svg>
                {{ overdueOrders.length }} overdue since {{ dayLabel(overdueOrders[0]!.eta!) }}
              </p>
              <p v-else class="mt-1 text-xs text-gray-600">None overdue</p>
            </div>
            <div class="rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm">
              <p class="text-[13px] text-gray-600">Open purchase requests</p>
              <p class="mt-1 text-2xl font-semibold text-gray-900">{{ requests.open.length }}</p>
              <p class="mt-1 text-xs text-gray-600">{{ requests.open.length ? `Next needed by ${dayLabel(nextNeeded!)}` : 'None waiting' }}</p>
            </div>
          </div>
        </template>
      </SuppliesMonthGrid>

      <!-- B's panels -->
      <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <section class="rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm" aria-labelledby="attention-title">
          <div class="flex items-baseline justify-between gap-2">
            <h3 id="attention-title" class="text-[15px] font-semibold text-gray-900">Needs attention</h3>
            <span class="text-xs text-gray-600">soonest run-out first</span>
          </div>
          <p v-if="!attention.length" class="mt-2 text-sm text-gray-600">Nothing needs attention: every projected supply is covered.</p>
          <NuxtLink
            v-for="s in attention.slice(0, 8)"
            :key="s.id"
            :to="`/supplies/${s.id}`"
            class="block border-b border-gray-100 py-2.5 last:border-b-0 hover:bg-gray-50"
          >
            <span class="flex items-center justify-between gap-2">
              <span class="text-sm font-semibold text-gray-900">{{ s.name }}</span>
              <span class="inline-flex flex-none items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="statusBadge(s).cls">{{ statusBadge(s).label }}</span>
            </span>
            <span class="mt-0.5 block text-xs text-gray-600">{{ statusLine(s, cal.today) }}</span>
            <span class="relative mt-1.5 block h-1.5 rounded-full bg-gray-100">
              <span class="block h-1.5 rounded-full" :class="stockBar(s).cls" :style="{ width: stockBar(s).width }"></span>
              <span class="absolute -top-[3px] h-3 w-0.5 bg-gray-700" :style="{ left: stockBar(s).minAt }"></span>
            </span>
          </NuxtLink>
          <p v-if="attention.length > 8" class="mt-2 text-xs text-gray-600">and {{ attention.length - 8 }} more on the Supplies tab.</p>
          <p class="mt-2 text-[11px] text-gray-600">Bar = on hand against max; the dark tick is the min.</p>
          <p v-if="outlook.summary.unknown" class="mt-1 text-[11px] text-gray-600">
            {{ outlook.summary.unknown }} suppl{{ outlook.summary.unknown === 1 ? 'y has' : 'ies have' }} no count or no daily usage yet, so can't be projected.
          </p>
        </section>

        <section class="rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm" aria-labelledby="coming-title">
          <h3 id="coming-title" class="mb-2 text-[15px] font-semibold text-gray-900">Coming in</h3>
          <p v-if="!outlook.open_orders.length" class="text-sm text-gray-600">Nothing on order.</p>
          <dl v-else class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2.5 text-[13px]">
            <template v-for="o in outlook.open_orders" :key="o.id">
              <dt :class="o.overdue ? 'font-semibold text-red-800' : 'text-gray-600'">{{ o.overdue ? 'Overdue' : o.eta ? shortDayLabel(o.eta) : 'No ETA' }}</dt>
              <dd>
                <span class="font-medium text-gray-900">{{ o.vendor_name }}</span> · {{ linesText(o.lines) }}
                <span class="block text-xs" :class="o.overdue ? 'text-red-800' : o.eta_kind === 'estimated' ? 'text-orange-800' : 'text-gray-600'">{{ orderStatusText(o) }}</span>
              </dd>
            </template>
          </dl>
        </section>

        <section class="rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm" aria-labelledby="requests-title">
          <div class="mb-2 flex items-baseline justify-between">
            <h3 id="requests-title" class="text-[15px] font-semibold text-gray-900">Purchase requests</h3>
            <NuxtLink to="/supplies?tab=requests" class="text-xs text-blue-600 hover:text-blue-800">See all</NuxtLink>
          </div>
          <p v-if="!requests.open.length" class="text-sm text-gray-600">No open requests.</p>
          <ul v-else class="flex flex-col gap-2.5 text-[13px]">
            <li v-for="r in requests.open.slice(0, 5)" :key="r.id" class="flex justify-between gap-2">
              <span>{{ r.item }}<span class="block text-xs text-gray-600">needed by {{ dayLabel(r.need_by) }} · {{ r.status === 'ordered' ? (r.expected_on ? `due ${dayLabel(r.expected_on)}` : 'ordered') : `waiting ${waitingDays(r)}` }}</span></span>
              <span class="self-start whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold" :class="r.status === 'ordered' ? 'bg-violet-100 text-violet-800' : 'bg-blue-100 text-blue-800'">{{ r.status === 'ordered' ? 'Ordered' : 'Submitted' }}</span>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type OpenOrderOutlook, type PurchaseRequest, type SupplyOrder, type SupplyCountSummary } from '~/composables/useSupplyData'
import { dayLabel, addDaysISO, daysBetween } from '~/utils/supplyMath'
import { statusBadge, statusLine, stockBar, NEEDS_ATTENTION, qtyText } from '~/utils/supplyStatus'
import { dueEvent, receivedEvent, orderStatusText, shortDayLabel, type CalEvent, type Delivery } from '~/utils/supplyCalendarEvents'

const { outlook, loadOutlook, settingsVersion, requestsVersion } = useSupplyData()
const errorText = (err: any, fallback: string) => err?.data?.message || err?.message || fallback
const money2 = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

// ---- Data ---------------------------------------------------------------------------------
interface CountRow {
  id: string; due_date: string; count_date: string; started_at: string; started_by_name: string | null
  finished_at: string | null; finished_on: string | null; finished_by_name: string | null; late_reason: string | null
  lines: number; counted: number; below_min: number; over_max: number; late_lines: number
}
interface Calendar {
  month: string; today: string; grid: { first: string; last: string; start: string; end: string }
  work_days: number[]; count_weekday: number; next_due_date: string; active_supplies: number
  counts: CountRow[]; missed: string[]; upcoming: string[]
  placed: { date: string; order_id: string }[]
  deliveries: Delivery[]
  orders: SupplyOrder[]
  requests: { id: string; item: string; quantity: number; need_by: string; status: string; requested_by_name: string; requested_for: string | null; team_name: string | null; ordered_on: string | null; expected_on: string | null }[]
}
const cal = ref<Calendar | null>(null)
const countList = ref<{ today: string; due_date: string; count_day: string; counts: SupplyCountSummary[] } | null>(null)
const requests = ref<{ open: PurchaseRequest[]; closed: PurchaseRequest[] }>({ open: [], closed: [] })
const month = ref('')
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const monthBusy = ref(false)

const loadAll = async () => {
  try {
    const [c, , counts, reqs] = await Promise.all([
      $fetch<Calendar>('/api/supply-calendar', { params: month.value ? { month: month.value } : {} }),
      loadOutlook(),
      $fetch<typeof countList.value>('/api/supply-counts'),
      $fetch<{ open: PurchaseRequest[]; closed: PurchaseRequest[] }>('/api/supply-requests'),
    ])
    cal.value = c
    month.value = c.month
    countList.value = counts
    requests.value = reqs
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    loadError.value = errorText(err, 'unknown error')
    state.value = 'error'
  }
}
onMounted(loadAll)
// Another tab changed something the calendar shows.
watch([settingsVersion, requestsVersion], () => loadAll())
defineExpose({ load: loadAll })

const goMonth = async (m: string) => {
  monthBusy.value = true
  try {
    cal.value = await $fetch<Calendar>('/api/supply-calendar', { params: { month: m } })
    month.value = m
  } catch (err: any) {
    loadError.value = errorText(err, 'unknown error')
  } finally {
    monthBusy.value = false
  }
}

// ---- Tiles ---------------------------------------------------------------------------------
const countTile = computed(() => {
  const list = countList.value
  const latest = list?.counts[0]
  const out = { big: '', sub: '', inProgress: '', late: false }
  if (!list || !cal.value) return out
  const lastDone = list.counts.find((c) => c.finished_at)
  out.sub = lastDone ? `Last done ${dayLabel(lastDone.finished_on!)}, ${time(lastDone.finished_at!)}` : 'None done yet'
  if (latest && !latest.finished_at) {
    out.inProgress = `${latest.counted} of ${latest.lines} counted · due ${dayLabel(latest.due_date)}`
    out.late = list.today > latest.due_date
    return out
  }
  const covered = latest && latest.due_date >= list.due_date
  if (!covered && list.due_date < list.today) {
    out.big = `Overdue — ${dayLabel(list.due_date)}`
    out.late = true
  } else {
    out.big = dayLabel(cal.value.next_due_date)
  }
  return out
})
const soonestRunOut = computed(() =>
  (outlook.value?.supplies ?? []).filter((s) => s.runs_out_on).sort((a, b) => a.runs_out_on!.localeCompare(b.runs_out_on!))[0] ?? null)
const overdueOrders = computed(() => (outlook.value?.open_orders ?? []).filter((o) => o.overdue).sort((a, b) => a.eta!.localeCompare(b.eta!)))
// The coming seven days, today included (on a Sunday that's the week ahead, as in the design).
const dueThisWeek = computed(() => {
  if (!cal.value) return 0
  const end = addDaysISO(cal.value.today, 6)
  return (outlook.value?.open_orders ?? []).filter((o) => !o.overdue && o.eta && o.eta >= cal.value!.today && o.eta <= end).length
})
const nextNeeded = computed(() => requests.value.open.map((r) => r.need_by).sort()[0] ?? null)
const waitingDays = (r: PurchaseRequest) => {
  const n = daysBetween(r.asked_on, cal.value?.today ?? r.asked_on)
  return n <= 0 ? 'since today' : `${n} day${n === 1 ? '' : 's'}`
}

// ---- Panels ---------------------------------------------------------------------------------
const attention = computed(() => (outlook.value?.supplies ?? []).filter((s) => NEEDS_ATTENTION.includes(s.status)))
const linesText = (lines: OpenOrderOutlook['lines']) => {
  const first = lines[0]
  if (!first) return 'all here'
  return `${qtyText(first.remaining)} ${first.uom} ${first.supply_name}${lines.length > 1 ? ` + ${lines.length - 1} more` : ''}`
}

// ---- The month's entries ---------------------------------------------------------------------
const toOrders: [string, string] = ['Open Orders', '/supplies?tab=orders']
const orderLines = (o: SupplyOrder) => o.lines.map((l) => `${l.supply_name}: ${qtyText(l.qty_ordered)} ${l.uom}${l.qty_received ? ` (${qtyText(l.qty_received)} received)` : ''}`)
const orderFacts = (o: SupplyOrder): [string, string][] => [
  ['Vendor', o.vendor_name],
  ...(o.po_number ? [['PO', o.po_number] as [string, string]] : []),
  ['Ordered', `${dayLabel(o.ordered_on)}${o.created_by_name ? ` by ${o.created_by_name}` : ''}`],
  ['ETA', o.confirmed_arrival ? `${dayLabel(o.confirmed_arrival)} (confirmed)` : 'not confirmed'],
  ['Total', `${money2(o.total)}${o.unpriced_lines ? ` · ${o.unpriced_lines} without a price` : ''}`],
  ['Status', o.status === 'received' ? `received ${dayLabel(o.received_on!)}` : o.status === 'closed' ? `closed ${dayLabel(o.closed_on!)}` : o.status === 'partial' ? 'partly received' : 'open'],
]

const events = computed(() => {
  const c = cal.value
  const out: CalEvent[] = []
  if (!c) return out
  const toCount = (id: string) => ['Open this count', `/supplies?tab=count&count=${id}`] as [string, string]

  for (const k of c.counts) {
    const countFacts: [string, string][] = [
      ['Due', dayLabel(k.due_date)],
      ['Started', `${dayLabel(k.count_date)}, ${time(k.started_at)}${k.started_by_name ? ` by ${k.started_by_name}` : ''}`],
      ['Supplies', `${k.counted} of ${k.lines} counted${k.late_lines ? ` · ${k.late_lines} after the due day` : ''}`],
      ['Found', `${k.below_min} below min, ${k.over_max} over max`],
    ]
    if (k.finished_at) {
      const lateDays = daysBetween(k.due_date, k.finished_on!)
      const late = lateDays > 0
      out.push({
        key: `count-${k.id}`, date: k.finished_on!, tone: late ? 'late' : 'count', icon: late ? 'clock' : 'check',
        title: 'Weekly count', detail: late ? `${lateDays} day${lateDays === 1 ? '' : 's'} late` : `${k.counted}/${k.lines} · ${time(k.finished_at)}`,
        dialogTitle: `Weekly count · ${dayLabel(k.finished_on!)}`,
        status: late ? `Due ${dayLabel(k.due_date)} · completed ${lateDays} day${lateDays === 1 ? '' : 's'} late` : 'Completed on time',
        statusCls: late ? 'text-orange-800' : 'text-emerald-700',
        facts: [...countFacts, ['Completed', `${time(k.finished_at)}${k.finished_by_name ? ` by ${k.finished_by_name}` : ''}`]],
        lines: [], note: k.late_reason ? ['Reason given:', k.late_reason] : undefined, link: toCount(k.id),
      })
      if (late) {
        out.push({
          key: `count-due-${k.id}`, date: k.due_date, tone: 'late', dashed: true, icon: 'warn',
          title: 'Count not done', detail: `done ${shortDayLabel(k.finished_on!)}`,
          dialogTitle: `Weekly count due ${dayLabel(k.due_date)}`, status: `Not done on its due day — completed ${dayLabel(k.finished_on!)}`,
          statusCls: 'text-orange-800', facts: countFacts, lines: [], link: toCount(k.id),
        })
      }
    } else {
      const late = c.today > k.due_date
      out.push({
        key: `count-${k.id}`, date: k.due_date, tone: late ? 'late' : 'due_count', dashed: !late, icon: late ? 'clock' : 'clipboard',
        title: 'Count in progress', detail: `${k.counted}/${k.lines}${late ? ' · late' : ''}`,
        dialogTitle: `Weekly count due ${dayLabel(k.due_date)}`, status: late ? 'In progress and past its due day' : 'In progress',
        statusCls: late ? 'text-orange-800' : 'text-blue-800', facts: countFacts, lines: [], link: toCount(k.id),
      })
    }
  }
  for (const d of c.missed) {
    out.push({
      key: `missed-${d}`, date: d, tone: 'late', dashed: true, icon: 'warn', title: 'Count not done', detail: 'Was due today',
      dialogTitle: `Weekly count due ${dayLabel(d)}`, status: 'No count was taken that week.', statusCls: 'text-orange-800',
      facts: [], lines: [], link: ['Weekly count', '/supplies?tab=count'],
    })
  }
  for (const d of c.upcoming) {
    out.push({
      key: `upcoming-${d}`, date: d, tone: 'due_count', dashed: true, icon: 'clipboard', title: 'Weekly count due', detail: `${c.active_supplies} supplies`,
      dialogTitle: `Weekly count due ${dayLabel(d)}`, facts: [['Supplies to count', String(c.active_supplies)]], lines: [], link: ['Weekly count', '/supplies?tab=count'],
    })
  }
  // Orders placed, one entry per day.
  const placedDays = [...new Set(c.placed.map((p) => p.date))]
  for (const d of placedDays) {
    const orders = c.placed.filter((p) => p.date === d).map((p) => c.orders.find((o) => o.id === p.order_id)).filter((o): o is SupplyOrder => !!o)
    if (!orders.length) continue
    const vendors = new Set(orders.map((o) => o.vendor_name))
    out.push({
      key: `placed-${d}`, date: d, tone: 'order', icon: 'doc', title: 'Ordered',
      detail: orders.length === 1 ? orders[0]!.vendor_name : `${orders.length} orders · ${vendors.size} vendor${vendors.size === 1 ? '' : 's'}`,
      dialogTitle: `Ordered ${dayLabel(d)}`,
      facts: orders.length === 1 ? orderFacts(orders[0]!) : [],
      lines: orders.length === 1 ? orderLines(orders[0]!) : orders.map((o) => `${o.vendor_name}${o.po_number ? ` (PO ${o.po_number})` : ''}: ${o.lines.length} line${o.lines.length === 1 ? '' : 's'}, ${money2(o.total)}`),
      link: toOrders,
    })
  }
  for (const dl of c.deliveries) out.push(receivedEvent(dl, toOrders))
  // Deliveries still due, from the outlook (confirmed ETA, or the vendor's lead time).
  for (const o of outlook.value?.open_orders ?? []) {
    if (o.eta && o.eta >= c.grid.start && o.eta <= c.grid.end) out.push(dueEvent(o, toOrders))
  }
  for (const r of c.requests) {
    out.push({
      key: `req-${r.id}`, date: r.need_by, tone: 'request', icon: 'tag', title: 'Needed by · Request', detail: r.item,
      dialogTitle: `Purchase request: ${r.item}`,
      status: r.status === 'ordered' ? `Ordered ${dayLabel(r.ordered_on!)}${r.expected_on ? ` · due ${dayLabel(r.expected_on)}` : ''}` : 'Submitted — not ordered yet',
      statusCls: r.status === 'ordered' ? 'text-violet-800' : 'text-blue-800',
      facts: [['Quantity', qtyText(r.quantity)], ['Needed by', dayLabel(r.need_by)], ...(r.requested_for ? [['For', r.requested_for] as [string, string]] : []), ['Asked by', `${r.requested_by_name}${r.team_name ? ` (${r.team_name})` : ''}`]],
      lines: [], link: ['Open Purchase requests', '/supplies?tab=requests'],
    })
  }
  return out
})
</script>
