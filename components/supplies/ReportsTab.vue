<!--
  Supplies → Reports (docs/SUPPLIES.md phase 5): the four essentials Michael approved, month
  by month for a year — ran out / below min, weekly counts on time, deliveries on time by
  vendor, and spend by vendor and category with the year's price increases.
  GET /api/supply-reports?year= (server/utils/supplyReports.ts) does the arithmetic.
-->
<template>
  <section class="space-y-5" aria-labelledby="reports-title">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id="reports-title" class="text-lg font-semibold text-gray-900">Reports</h2>
        <p class="mt-1 text-sm text-gray-500">Month by month, from the counts, orders and deliveries recorded here.</p>
      </div>
      <label class="flex flex-col gap-1 text-xs text-gray-600">Year
        <select v-model.number="year" class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900">
          <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
        </select>
      </label>
    </div>

    <div v-if="state === 'loading' && !r" class="rounded-lg bg-white p-6 text-center text-gray-500 shadow">Loading reports…</div>
    <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
      <p class="text-red-700">Couldn't load the reports: {{ loadError }}</p>
      <button type="button" class="mt-2 font-medium text-red-700 underline" @click="load()">Retry</button>
    </div>
    <p v-else-if="r && !r.months.length" class="rounded-lg bg-white p-6 text-center text-gray-500 shadow">Nothing to report for {{ r.year }} yet.</p>

    <template v-else-if="r">
      <!-- 1. Ran out / below min -->
      <div class="rounded-lg bg-white p-5 shadow" :class="state === 'loading' ? 'opacity-60' : ''">
        <h3 class="text-[15px] font-semibold text-gray-900">1. Ran out / below min</h3>
        <p class="mt-1 text-xs text-gray-600">
          Working days each supply spent at zero or below its min, estimated from its counts, deliveries and planning usage. The target is always 0.
          Supplies without a daily usage count only when a count found them at zero or below min.
        </p>
        <div class="mt-3 overflow-x-auto">
          <table class="w-full min-w-[40rem] text-[13px]">
            <thead class="bg-gray-50 text-left text-gray-600">
              <tr>
                <th scope="col" class="px-3 py-2 font-medium">Month</th>
                <th scope="col" class="px-3 py-2 font-medium">Ran out</th>
                <th scope="col" class="px-3 py-2 font-medium">Below min</th>
              </tr>
            </thead>
            <tbody class="text-gray-700">
              <tr v-for="m in r.stock" :key="m.month" class="border-t border-gray-100 align-top">
                <td class="px-3 py-2 font-medium">{{ m.label }}</td>
                <td class="px-3 py-2">
                  <span v-if="!m.ran_out.length" class="font-medium text-green-800">None</span>
                  <span v-else class="font-medium text-red-800">{{ m.ran_out.length }} suppl{{ m.ran_out.length === 1 ? 'y' : 'ies' }}: {{ namesDays(m.ran_out) }}</span>
                </td>
                <td class="px-3 py-2">
                  <span v-if="!m.below_min.length" class="font-medium text-green-800">None</span>
                  <span v-else>{{ m.below_min.length }} suppl{{ m.below_min.length === 1 ? 'y' : 'ies' }} · {{ sumDays(m.below_min) }} supply-days<span class="block text-xs text-gray-600">{{ namesDays(m.below_min.slice(0, 4)) }}{{ m.below_min.length > 4 ? ` and ${m.below_min.length - 4} more` : '' }}</span></span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 2. Weekly counts on time -->
      <div class="rounded-lg bg-white p-5 shadow" :class="state === 'loading' ? 'opacity-60' : ''">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h3 class="text-[15px] font-semibold text-gray-900">2. Weekly counts on time</h3>
          <p class="text-sm text-gray-700"><span class="font-semibold">{{ countTotals.onTime }} of {{ countTotals.due }}</span> on time this year</p>
        </div>
        <p class="mt-1 text-xs text-gray-600">A count is on time when it's complete by its due day ({{ r.count_day }}s now). Missed = no count that week.</p>
        <div class="mt-3 overflow-x-auto">
          <table class="w-full min-w-[40rem] text-[13px]">
            <thead class="bg-gray-50 text-left text-gray-600">
              <tr>
                <th scope="col" class="px-3 py-2 font-medium">Month</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">Due</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">On time</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">Late</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">Missed</th>
                <th scope="col" class="px-3 py-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody class="text-gray-700">
              <tr v-for="m in r.counts" :key="m.month" class="border-t border-gray-100 align-top">
                <td class="px-3 py-2 font-medium">{{ m.label }}</td>
                <td class="px-3 py-2 text-right">{{ m.due }}</td>
                <td class="px-3 py-2 text-right">{{ m.on_time }}</td>
                <td class="px-3 py-2 text-right" :class="m.late.length ? 'font-semibold text-orange-800' : ''">{{ m.late.length }}</td>
                <td class="px-3 py-2 text-right" :class="m.missed.length ? 'font-semibold text-red-800' : ''">{{ m.missed.length }}</td>
                <td class="px-3 py-2 text-xs text-gray-600">
                  <span v-for="l in m.late" :key="l.due_date" class="block">Due {{ dayLabel(l.due_date) }}, completed {{ dayLabel(l.finished_on) }}<template v-if="l.late_lines"> · {{ l.late_lines }} line{{ l.late_lines === 1 ? '' : 's' }} counted late</template></span>
                  <span v-for="d in m.missed" :key="d" class="block">Missed: due {{ dayLabel(d) }}</span>
                  <span v-if="m.in_progress" class="block">{{ m.in_progress }} in progress</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 3. Deliveries on time, by vendor -->
      <div class="rounded-lg bg-white p-5 shadow" :class="state === 'loading' ? 'opacity-60' : ''">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h3 class="text-[15px] font-semibold text-gray-900">3. Deliveries on time, by vendor</h3>
          <p class="text-sm text-gray-700"><span class="font-semibold">{{ r.deliveries.total.on_time }} of {{ r.deliveries.total.received - r.deliveries.total.no_eta }}</span> on time this year</p>
        </div>
        <p class="mt-1 text-xs text-gray-600">Orders received in full, against the vendor's confirmed ETA (the last one given) — and against the first one, before any moves.</p>
        <p v-if="!r.deliveries.by_vendor.length" class="mt-3 text-sm text-gray-600">No orders received yet this year.</p>
        <div v-else class="mt-3 overflow-x-auto">
          <table class="w-full min-w-[44rem] text-[13px]">
            <thead class="bg-gray-50 text-left text-gray-600">
              <tr>
                <th scope="col" class="px-3 py-2 font-medium">Vendor</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">Received</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">On time</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">Late</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">On time vs first ETA</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">ETA moved</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">No ETA given</th>
              </tr>
            </thead>
            <tbody class="text-gray-700">
              <tr v-for="v in r.deliveries.by_vendor" :key="v.vendor" class="border-t border-gray-100">
                <td class="px-3 py-2 font-medium">{{ v.vendor }}</td>
                <td class="px-3 py-2 text-right">{{ v.received }}</td>
                <td class="px-3 py-2 text-right">{{ v.on_time }}<span class="text-gray-600">{{ pct(v.on_time, v.received - v.no_eta) }}</span></td>
                <td class="px-3 py-2 text-right" :class="v.late ? 'font-semibold text-orange-800' : ''">{{ v.late }}</td>
                <td class="px-3 py-2 text-right">{{ v.on_time_first_eta }}</td>
                <td class="px-3 py-2 text-right">{{ v.moved }}</td>
                <td class="px-3 py-2 text-right">{{ v.no_eta }}</td>
              </tr>
            </tbody>
          </table>
          <table class="mt-4 w-full min-w-[44rem] text-[13px]">
            <caption class="mb-1 text-left text-xs font-medium text-gray-600">All vendors, month by month</caption>
            <thead class="bg-gray-50 text-left text-gray-600">
              <tr>
                <th scope="col" class="px-3 py-2 font-medium">Month</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">Received</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">On time</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">Late</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">ETA moved</th>
              </tr>
            </thead>
            <tbody class="text-gray-700">
              <tr v-for="m in r.deliveries.by_month" :key="m.month" class="border-t border-gray-100">
                <td class="px-3 py-2 font-medium">{{ m.label }}</td>
                <td class="px-3 py-2 text-right">{{ m.received }}</td>
                <td class="px-3 py-2 text-right">{{ m.on_time }}</td>
                <td class="px-3 py-2 text-right" :class="m.late ? 'font-semibold text-orange-800' : ''">{{ m.late }}</td>
                <td class="px-3 py-2 text-right">{{ m.moved }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 4. Spend -->
      <div class="rounded-lg bg-white p-5 shadow" :class="state === 'loading' ? 'opacity-60' : ''">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h3 class="text-[15px] font-semibold text-gray-900">4. Spend, year to date</h3>
          <p class="text-sm text-gray-700"><span class="font-semibold">{{ money(r.spend.total) }}</span> received this year</p>
        </div>
        <p class="mt-1 text-xs text-gray-600">
          What arrived × the price paid on its order line, in the month it arrived.<template v-if="r.spend.unpriced"> {{ r.spend.unpriced }} deliver{{ r.spend.unpriced === 1 ? 'y' : 'ies' }} had no price and aren't counted.</template>
        </p>
        <p v-if="!r.spend.by_vendor.length" class="mt-3 text-sm text-gray-600">Nothing received yet this year.</p>
        <template v-else>
        <div v-for="g in spendGroups" :key="g.title" class="mt-3 overflow-x-auto">
          <table class="w-full text-[13px]" :style="{ minWidth: `${16 + r.months.length * 5.5}rem` }">
            <caption class="mb-1 text-left text-xs font-medium text-gray-600">{{ g.title }}</caption>
            <thead class="bg-gray-50 text-left text-gray-600">
              <tr>
                <th scope="col" class="px-3 py-2 font-medium">{{ g.label }}</th>
                <th v-for="m in r.months" :key="m.key" scope="col" class="px-2 py-2 text-right font-medium">{{ m.label }}</th>
                <th scope="col" class="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody class="text-gray-700">
              <tr v-for="row in g.rows" :key="row.name" class="border-t border-gray-100">
                <td class="px-3 py-2 font-medium">{{ row.name }}</td>
                <td v-for="(v, i) in row.months" :key="i" class="px-2 py-2 text-right">{{ v ? money0(v) : '—' }}</td>
                <td class="px-3 py-2 text-right font-semibold">{{ money(row.total) }}</td>
              </tr>
              <tr class="border-t border-gray-300 bg-gray-50">
                <td class="px-3 py-2 font-semibold">All</td>
                <td v-for="(v, i) in r.spend.month_totals" :key="i" class="px-2 py-2 text-right font-semibold">{{ v ? money0(v) : '—' }}</td>
                <td class="px-3 py-2 text-right font-semibold">{{ money(r.spend.total) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        </template>
        <h4 class="mt-5 text-sm font-semibold text-gray-900">Price increases this year</h4>
        <p v-if="!r.spend.increases.length" class="mt-1 text-sm text-gray-600">None recorded.</p>
        <ul v-else class="mt-1 space-y-1 text-[13px] text-gray-700">
          <li v-for="(i, n) in r.spend.increases" :key="n">
            <span class="font-medium">{{ i.supply }}</span> ({{ i.vendor }}): {{ money4(i.old_price) }} → {{ money4(i.new_price) }}<span v-if="i.pct != null" class="font-medium text-orange-800"> +{{ i.pct }}%</span>
            <span class="text-gray-600"> · {{ dayLabel(String(i.changed_at).slice(0, 10)) }}{{ i.changed_by_name ? `, ${i.changed_by_name}` : '' }}</span>
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { dayLabel } from '~/utils/supplyMath'

interface Named { name: string; days: number }
interface SpendRow { name: string; months: number[]; total: number; unpriced: number }
interface Tally { received: number; on_time: number; late: number; on_time_first_eta: number; moved: number; no_eta: number }
interface Reports {
  year: number
  years: number[]
  today: string
  count_day: string
  months: { key: string; label: string }[]
  stock: { month: string; label: string; ran_out: Named[]; below_min: Named[] }[]
  counts: { month: string; label: string; due: number; on_time: number; late: { due_date: string; finished_on: string; late_lines: number }[]; in_progress: number; missed: string[] }[]
  deliveries: { by_vendor: (Tally & { vendor: string })[]; by_month: (Tally & { month: string; label: string })[]; total: Tally }
  spend: {
    by_vendor: SpendRow[]; by_category: SpendRow[]; month_totals: number[]; total: number; unpriced: number
    increases: { supply: string; vendor: string; old_price: number; new_price: number; pct: number | null; changed_at: string; changed_by_name: string | null }[]
  }
}

const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const money0 = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const money4 = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 })
const pct = (a: number, b: number) => (b > 0 ? ` (${Math.round((a / b) * 100)}%)` : '')
const namesDays = (rows: Named[]) => rows.map((x) => (x.days ? `${x.name} (${x.days} day${x.days === 1 ? '' : 's'})` : x.name)).join(', ')
const sumDays = (rows: Named[]) => rows.reduce((t, x) => t + x.days, 0)

const r = ref<Reports | null>(null)
const year = ref<number>(new Date().getFullYear())
const years = computed(() => r.value?.years ?? [year.value])
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const load = async () => {
  state.value = 'loading'
  try {
    r.value = await $fetch<Reports>('/api/supply-reports', { params: { year: year.value } })
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    loadError.value = err?.data?.message || err?.message || 'unknown error'
    state.value = 'error'
  }
}
onMounted(load)
watch(year, load)
defineExpose({ load })

const countTotals = computed(() => ({
  due: (r.value?.counts ?? []).reduce((t, m) => t + m.due, 0),
  onTime: (r.value?.counts ?? []).reduce((t, m) => t + m.on_time, 0),
}))
const spendGroups = computed(() => r.value
  ? [{ title: 'By vendor', label: 'Vendor', rows: r.value.spend.by_vendor }, { title: 'By category', label: 'Category', rows: r.value.spend.by_category }]
  : [])
</script>
