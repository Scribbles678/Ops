<!--
  A year of Supplies in four numbers (docs/SUPPLIES.md), each opening its months below: what
  ran out, counts on time, deliveries on time by vendor, and what was spent, with the year's
  price increases. GET /api/supply-reports?year= (server/utils/supplyReports.ts) does the
  arithmetic; this only words it.
-->
<template>
  <div>
    <label class="mb-3 flex items-center gap-2 text-sm text-gray-700">
      Year
      <select v-model.number="year" class="field w-28">
        <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
      </select>
    </label>

    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <p v-if="state === 'ready' && isEmpty" class="panel px-4 py-10 text-center text-sm text-gray-600">Nothing to report yet. This fills in from the counts, orders and deliveries.</p>
    <template v-else-if="state === 'ready' && r">
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <UiStatTile
          v-for="t in tiles"
          :key="t.key"
          :label="t.label"
          :value="t.value"
          :sub="t.sub"
          :tone="t.tone"
          :action="() => show(t.key)"
          :aria-pressed="section === t.key"
          :class="section === t.key ? '!border-blue-600 !bg-blue-50' : ''"
        />
      </div>

      <div ref="sectionEl" class="mt-5 scroll-mt-4">
        <div class="mb-2 flex items-center gap-1">
          <h2 class="text-base font-semibold text-gray-900">{{ SECTIONS[section].title }}</h2>
          <UiHelpButton title="How this is worked out" :how="SECTIONS[section].help" />
        </div>

        <!-- Ran out, less than a week left: the numbers, and the names when a month is opened -->
        <ul v-if="section === 'stock'" class="panel divide-y divide-gray-200 overflow-hidden">
          <li v-for="m in stock" :key="m.month">
            <p v-if="!m.known" class="flex min-h-[44px] items-center gap-3 px-4 text-sm text-gray-600"><span class="w-10 font-medium text-gray-900">{{ m.label }}</span>—</p>
            <p v-else-if="!m.ran_out.length && !m.nearly_out.length" class="flex min-h-[44px] items-center gap-3 px-4 text-sm text-green-800"><span class="w-10 font-medium text-gray-900">{{ m.label }}</span>None</p>
            <template v-else>
              <button type="button" class="flex min-h-[44px] w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600" :aria-expanded="openMonth === m.month" @click="toggleMonth(m.month)">
                <span class="w-10 font-medium text-gray-900">{{ m.label }}</span>
                <span class="w-24" :class="m.ran_out.length ? 'font-medium text-red-800' : 'text-gray-600'">{{ m.ran_out.length || 'none' }} ran out</span>
                <span class="min-w-0 flex-1 text-gray-700">{{ m.nearly_out.length || 'none' }} with less than a week left</span>
                <span aria-hidden="true" class="text-gray-500" :class="openMonth === m.month ? 'rotate-90' : ''">›</span>
              </button>
              <div v-if="openMonth === m.month" class="space-y-3 bg-gray-50 px-4 py-3 text-sm">
                <div v-for="g in namesIn(m)" :key="g.title">
                  <h3 class="font-semibold text-gray-900">{{ g.title }}</h3>
                  <ul class="gap-x-8 md:grid md:grid-cols-2">
                    <li v-for="s in g.rows" :key="s.name" class="flex justify-between gap-3 py-1"><span class="min-w-0 break-words text-gray-900">{{ s.name }}</span><span class="shrink-0 text-gray-600">{{ s.days ? countText(s.days, 'day') : 'by a count' }}</span></li>
                  </ul>
                  <button v-if="g.more" type="button" class="link" @click="allNames = true">Show {{ g.more }} more</button>
                </div>
              </div>
            </template>
          </li>
        </ul>

        <!-- The weekly counts -->
        <div v-else-if="section === 'counts'" class="panel overflow-hidden">
          <table class="table-std">
            <thead><tr><th class="w-[15%]">Month</th><th class="w-[20%]">On time</th><th class="w-[65%]">Late or missed</th></tr></thead>
            <tbody>
              <tr v-for="m in counts" :key="m.month">
                <th scope="row" class="max-md:basis-10">{{ m.label }}</th>
                <td>{{ m.due ? `${m.on_time} of ${m.due}` : '—' }}<span class="md:hidden">{{ m.due ? ' on time' : '' }}</span></td>
                <td class="fold-main">
                  <template v-if="m.late.length || m.missed.length || m.unfinished.length || m.in_progress">
                    <span v-for="l in m.late" :key="l.due_date" class="block">Due {{ dayLabel(l.due_date) }}, <span class="font-medium text-orange-800">finished {{ dayLabel(l.finished_on) }}</span>{{ l.late_lines ? ` (${countText(l.late_lines, 'supply', 'supplies')} counted late)` : '' }}</span>
                    <span v-for="d in m.missed" :key="d" class="block">Due {{ dayLabel(d) }}, <span class="font-medium text-red-800">missed</span></span>
                    <span v-for="u in m.unfinished" :key="u.due_date" class="block">Due {{ dayLabel(u.due_date) }}, <span class="font-medium text-orange-800">not finished</span> ({{ u.counted }} of {{ u.lines }} counted)</span>
                    <span v-if="m.in_progress" class="block text-gray-600">{{ m.in_progress }} under way</span>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Deliveries, the vendors that let the site down first -->
        <template v-else-if="section === 'deliveries'">
          <p v-if="!vendors.length" class="panel px-4 py-10 text-center text-sm text-gray-600">No orders received in {{ r.year }}.</p>
          <template v-else>
            <div class="panel overflow-hidden">
              <table class="table-std">
                <thead><tr><th class="w-[35%]">Vendor</th><th class="num w-[13%]">Received</th><th class="num w-[13%]">On time</th><th class="num w-[11%]">Late</th><th class="num w-[12%]">Late now</th><th class="num w-[16%]">Canceled short</th></tr></thead>
                <tbody>
                  <tr v-for="v in vendors" :key="v.vendor">
                    <th scope="row" class="fold-main">{{ v.vendor }}<span v-if="datesText(v)" class="sub">{{ datesText(v) }}</span></th>
                    <td class="num" data-label="Received">{{ v.received }}</td>
                    <td class="num" data-label="On time">{{ v.on_time }}<span class="text-gray-600">{{ share(v.on_time, v.received - v.no_eta) }}</span></td>
                    <td class="num" data-label="Late" :class="v.late ? 'font-medium text-orange-800' : ''">{{ v.late }}</td>
                    <td class="num" data-label="Late now" :class="v.overdue ? 'font-medium text-red-800' : 'max-md:hidden'">{{ v.overdue }}</td>
                    <td class="num" data-label="Canceled short" :class="v.closed_short ? 'font-medium text-orange-800' : 'max-md:hidden'">{{ v.closed_short }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <button type="button" class="btn-line mt-3" :aria-expanded="byMonth" @click="byMonth = !byMonth">{{ byMonth ? 'Hide the months' : 'Show by month' }}</button>
            <div v-if="byMonth" class="panel mt-3 overflow-hidden">
              <table class="table-std">
                <thead><tr><th class="w-[40%]">Month</th><th class="num w-[20%]">Received</th><th class="num w-[20%]">On time</th><th class="num w-[20%]">Late</th></tr></thead>
                <tbody>
                  <tr v-for="m in deliveryMonths" :key="m.month">
                    <th scope="row" class="max-md:basis-10">{{ m.label }}</th>
                    <td class="num" data-label="Received">{{ m.received }}</td>
                    <td class="num" data-label="On time">{{ m.on_time }}</td>
                    <td class="num" data-label="Late" :class="m.late ? 'font-medium text-orange-800' : ''">{{ m.late }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </template>

        <!-- What was spent, then what got dearer -->
        <template v-else>
          <p v-if="r.spend.unpriced" class="mb-2 text-sm font-medium text-orange-800">{{ countText(r.spend.unpriced, "delivery has no price, so it isn't", "deliveries have no price, so they aren't") }} in these totals.</p>
          <p v-if="!r.spend.by_vendor.length" class="panel px-4 py-10 text-center text-sm text-gray-600">Nothing received in {{ r.year }}.</p>
          <div v-else class="grid items-start gap-4 lg:grid-cols-2">
            <div v-for="g in spend" :key="g.title" class="panel overflow-hidden">
              <h3 class="bg-gray-50 px-4 py-2 text-sm font-semibold text-gray-900">{{ g.title }}</h3>
              <ul class="divide-y divide-gray-200 border-t border-gray-200">
                <li v-for="row in g.rows" :key="row.name">
                  <button type="button" class="flex min-h-[52px] w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600" :aria-expanded="openSpend === `${g.title} ${row.name}`" @click="toggleSpend(`${g.title} ${row.name}`)">
                    <span class="min-w-0 flex-1">
                      <span class="block break-words font-medium text-gray-900">{{ row.name }}</span>
                      <span class="mt-1 block h-2 rounded-full bg-gray-200" aria-hidden="true"><span class="block h-2 rounded-full bg-blue-600" :style="{ width: `${r.spend.total ? (row.total / r.spend.total) * 100 : 0}%` }"></span></span>
                    </span>
                    <span class="w-24 shrink-0 text-right tabular-nums text-gray-900">{{ money(row.total) }}</span>
                    <span aria-hidden="true" class="text-gray-500" :class="openSpend === `${g.title} ${row.name}` ? 'rotate-90' : ''">›</span>
                  </button>
                  <div v-if="openSpend === `${g.title} ${row.name}`" class="bg-gray-50 px-4 py-3 text-sm">
                    <dl class="grid grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-3">
                      <div v-for="(m, i) in r.months" :key="m.key" class="flex justify-between gap-2"><dt class="text-gray-600">{{ m.label }}</dt><dd class="tabular-nums text-gray-900">{{ row.months[i] || isKnown(m.key) ? dollars(row.months[i]!) : '—' }}</dd></div>
                    </dl>
                    <p v-if="row.unpriced" class="mt-2 text-orange-800">{{ countText(row.unpriced, 'delivery', 'deliveries') }} without a price</p>
                  </div>
                </li>
              </ul>
            </div>
          </div>

          <h2 class="mb-2 mt-6 text-base font-semibold text-gray-900">Price increases in {{ r.year }}</h2>
          <p v-if="!r.spend.increases.length" class="panel px-4 py-6 text-center text-sm text-gray-600">None.</p>
          <div v-else class="panel overflow-hidden">
            <table class="table-std">
              <thead><tr><th class="w-[42%]">Supply</th><th class="w-[24%]">Price</th><th class="num w-[12%]">Up</th><th class="w-[22%]">Changed</th></tr></thead>
              <tbody>
                <tr v-for="(i, n) in r.spend.increases.slice(0, limit)" :key="n">
                  <th scope="row" class="fold-main">{{ i.supply }}<span class="sub">{{ i.vendor }}</span></th>
                  <td>{{ unitPrice(i.old_price) }} → {{ unitPrice(i.new_price) }}</td>
                  <td class="num font-medium text-orange-800">{{ i.pct == null ? '—' : `+${i.pct}%` }}</td>
                  <td class="fold-main">{{ dayLabel(i.changed_on) }}<span v-if="i.changed_by_name" class="text-gray-600 md:block md:text-[13px]"><span class="md:hidden">, </span>{{ i.changed_by_name }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <button v-if="r.spend.increases.length > limit" type="button" class="btn-line mt-3" @click="limit = r.spend.increases.length">Show {{ r.spend.increases.length - limit }} more</button>
        </template>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { HelpLine } from '~/utils/siteMetricsHelp'
import { dayLabel } from '~/utils/supplyMath'
import { countText, errorText, money, unitPrice } from '~/utils/supplyFormat'

interface Named { name: string; days: number }
interface StockMonth { month: string; label: string; ran_out: Named[]; nearly_out: Named[] }
interface SpendRow { name: string; months: number[]; total: number; unpriced: number }
interface Tally { received: number; on_time: number; late: number; on_time_first_eta: number; moved: number; no_eta: number }
interface Missing { closed_short: number; overdue: number }
interface YearOf {
  year: number
  years: number[]
  count_day: string
  /** The month of the site's first count: before it nothing is known. */
  first_month: string | null
  months: { key: string; label: string }[]
  stock: StockMonth[]
  counts: { month: string; label: string; due: number; on_time: number; late: { due_date: string; finished_on: string; late_lines: number }[]; in_progress: number; unfinished: { due_date: string; counted: number; lines: number }[]; missed: string[] }[]
  deliveries: { by_vendor: (Tally & Missing & { vendor: string })[]; by_month: (Tally & { month: string; label: string })[]; total: Tally & Missing }
  spend: {
    by_vendor: SpendRow[]; by_category: SpendRow[]; month_totals: number[]; total: number; unpriced: number
    increases: { supply: string; vendor: string; old_price: number; new_price: number; pct: number | null; changed_on: string; changed_by_name: string | null }[]
  }
}

const r = ref<YearOf | null>(null)
const year = ref(new Date().getFullYear())
const years = computed(() => r.value?.years ?? [year.value])
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
/** Only the newest read counts, so changing the year twice can't end on the first one. */
let ticket = 0
const load = async () => {
  const mine = ++ticket
  if (state.value === 'error') state.value = 'loading'
  try {
    const got = await $fetch<YearOf>('/api/supply-reports', { params: { year: year.value } })
    if (mine !== ticket) return
    r.value = got
    state.value = 'ready'
  } catch (err: any) {
    // A refresh that failed leaves the year on screen as it was.
    if (mine !== ticket || err?.statusCode === 401 || state.value === 'ready') return
    loadError.value = errorText(err, "Couldn't load the reports.")
    state.value = 'error'
  }
}
onMounted(load)
watch(year, () => {
  state.value = 'loading'
  openMonth.value = openSpend.value = ''
  load()
})
defineExpose({ load })

const dollars = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const isKnown = (month: string) => !!r.value?.first_month && month >= r.value.first_month
const isEmpty = computed(() => !!r.value && !r.value.first_month && !r.value.deliveries.by_vendor.length && !r.value.spend.by_vendor.length)
const list = (parts: (string | false | 0)[]) => parts.filter(Boolean).join(', ')

// ---- The four numbers, and which one is open ----------------------------------------------------
type Section = 'stock' | 'counts' | 'deliveries' | 'spend'
const SECTIONS = computed<Record<Section, { title: string; help: HelpLine[] }>>(() => ({
  stock: { title: 'Ran out or nearly', help: [
    'The supplies that spent working days at zero, or with less than a week of use on the shelf, worked out from the counts, deliveries and daily usage at the time.',
    "Being below min isn't counted: that's where you order, so a supply ordered on time is often there.",
    'A supply with no daily usage is only here when a count found none left.',
    'A dash is a month before the first count: nothing is known about it.',
  ] },
  counts: { title: 'Weekly counts', help: [
    `A count is on time when every supply is counted by its due day (${r.value?.count_day ?? ''}s now), or by the next working day if the site was closed.`,
    'Missed means nothing was counted that week. Not finished means some supplies were never counted before the next count started.',
  ] },
  deliveries: { title: 'Deliveries by vendor', help: [
    'On time and late are orders that came in full, against the last date the vendor gave. An order without a date is neither.',
    "Late now: past its date and still not all here. Canceled short: the rest was canceled, so it never all came.",
  ] },
  spend: { title: 'Spent', help: ['What came in, times the price on its order, in the month it came. Open a line for its months.'] },
}))
const tiles = computed(() => {
  const y = r.value!
  const out = new Set(y.stock.flatMap((m) => m.ran_out.map((s) => s.name))).size
  const thisMonth = y.stock.at(-1)?.ran_out.length ?? 0
  const sum = (of: (m: YearOf['counts'][number]) => number) => y.counts.reduce((t, m) => t + of(m), 0)
  const [due, onTime, late, missed, unfinished, underWay] = [sum((m) => m.due), sum((m) => m.on_time), sum((m) => m.late.length), sum((m) => m.missed.length), sum((m) => m.unfinished.length), sum((m) => m.in_progress)]
  const d = y.deliveries.total
  const dated = d.received - d.no_eta
  const known = y.stock.some((m) => isKnown(m.month))
  return [
    { key: 'stock' as const, label: 'Supplies that ran out', value: known ? out : '—', sub: known ? `${thisMonth || 'none'} in ${y.months.at(-1)!.label}` : '', tone: out ? 'bad' as const : 'none' as const },
    { key: 'counts' as const, label: 'Counts on time', value: due ? `${onTime} of ${due}` : '—', sub: list([late && `${late} late`, missed && `${missed} missed`, unfinished && `${unfinished} not finished`, underWay && `${underWay} under way`]), tone: late || missed || unfinished ? 'act' as const : 'none' as const },
    { key: 'deliveries' as const, label: 'Deliveries on time', value: dated ? `${d.on_time} of ${dated}` : '—', sub: list([d.overdue && `${d.overdue} late now`, d.closed_short && `${d.closed_short} canceled short`]), tone: d.overdue ? 'bad' as const : 'none' as const },
    { key: 'spend' as const, label: `Spent in ${y.year}`, value: dollars(y.spend.total), sub: y.spend.increases.length ? countText(y.spend.increases.length, 'price increase') : '', tone: 'none' as const },
  ]
})
const section = ref<Section>('stock')
const sectionEl = ref<HTMLElement | null>(null)
const show = async (s: Section) => {
  section.value = s
  await nextTick()
  // On a phone the section can start below the screen.
  const top = sectionEl.value?.getBoundingClientRect().top ?? 0
  if (top > innerHeight * 0.7) sectionEl.value?.scrollIntoView({ block: 'start' })
}

// ---- What each one opens: the newest month first, the worst vendor first --------------------------
const stock = computed(() => r.value!.stock.map((m) => ({ ...m, known: isKnown(m.month) })).reverse())
const openMonth = ref('')
const allNames = ref(false)
const SHORT = 10
const toggleMonth = (month: string) => {
  openMonth.value = openMonth.value === month ? '' : month
  allNames.value = false
}
const namesIn = (m: StockMonth) => [{ title: 'Ran out', rows: m.ran_out }, { title: 'Less than a week left', rows: m.nearly_out }]
  .filter((g) => g.rows.length)
  .map((g) => (allNames.value ? { ...g, more: 0 } : { ...g, rows: g.rows.slice(0, SHORT), more: Math.max(0, g.rows.length - SHORT) }))

const counts = computed(() => [...r.value!.counts].reverse())

const vendors = computed(() => [...r.value!.deliveries.by_vendor].sort((a, b) => b.overdue - a.overdue || b.closed_short + b.late - a.closed_short - a.late))
/** " (71%)" */
const share = (part: number, of: number) => (of > 0 ? ` (${Math.round((part / of) * 100)}%)` : '')
/** What the vendor did with its dates, when there's something to say. */
const datesText = (v: Tally) => list([
  v.moved && `${countText(v.moved, 'date')} moved`,
  v.on_time_first_eta !== v.on_time && `${v.on_time_first_eta} on time by the first date`,
  v.no_eta && `${v.no_eta} with no date given`,
])
const byMonth = ref(false)
const deliveryMonths = computed(() => [...r.value!.deliveries.by_month].reverse().filter((m) => m.received || isKnown(m.month)))

const spend = computed(() => {
  const s = r.value!.spend
  const all: SpendRow = { name: 'All vendors', months: s.month_totals, total: s.total, unpriced: s.unpriced }
  return [{ title: 'By vendor', rows: [...s.by_vendor, all] }, { title: 'By category', rows: s.by_category }]
})
const openSpend = ref('')
const toggleSpend = (key: string) => { openSpend.value = openSpend.value === key ? '' : key }
const limit = ref(SHORT)
</script>
