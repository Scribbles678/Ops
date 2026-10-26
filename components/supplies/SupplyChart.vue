<!--
  One supply's on-hand chart (docs/SUPPLIES.md phase 5, the picked "chart A"): the level
  inside its min–max band — solid where it comes from counts and deliveries, dashed where
  it's projected with what's on order, dotted grey "if the delivery doesn't arrive" —
  with the weekly counts as dots, today, the order-by day, and where it drops below min
  and runs out. Hover (or tap) any day for its number. The arithmetic is done upstream
  (utils/supplyMath.ts via /api/supplies/:id/outlook); this only draws it.
-->
<template>
  <div>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-[15px] font-semibold text-gray-900">On hand, {{ shortDate(win.from) }} – {{ shortDate(win.to) }}</h2>
      <div class="inline-flex overflow-hidden rounded-md border border-gray-300" role="group" aria-label="How much to show">
        <button
          v-for="m in [1, 2, 3]"
          :key="m"
          type="button"
          :aria-pressed="months === m"
          class="min-h-[2.25rem] border-r border-gray-300 px-3 text-[13px] last:border-r-0"
          :class="months === m ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'"
          @click="months = m"
        >{{ m }} month{{ m === 1 ? '' : 's' }}</button>
      </div>
    </div>

    <ul class="mb-1 mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-gray-700">
      <li class="flex items-center gap-1.5"><svg aria-hidden="true" width="22" height="8"><line x1="1" y1="4" x2="21" y2="4" stroke="#2563EB" stroke-width="2" stroke-linecap="round" /></svg>Counted and estimated</li>
      <li v-if="projectionPath" class="flex items-center gap-1.5"><svg aria-hidden="true" width="22" height="8"><line x1="1" y1="4" x2="21" y2="4" stroke="#2563EB" stroke-width="2" stroke-dasharray="6 4" /></svg>Projected{{ hasArrivals ? ', with what\'s on order' : '' }}</li>
      <li v-if="noDeliveryPath" class="flex items-center gap-1.5"><svg aria-hidden="true" width="22" height="8"><line x1="1" y1="4" x2="21" y2="4" stroke="#6B7280" stroke-width="1.5" stroke-dasharray="3 4" /></svg>If the delivery doesn't arrive</li>
      <li class="flex items-center gap-1.5"><span class="inline-block h-2.5 w-4 border-b-2 border-t border-b-orange-600 border-t-gray-500 bg-blue-50"></span>Between min and max</li>
      <li class="flex items-center gap-1.5"><svg aria-hidden="true" width="10" height="10"><circle cx="5" cy="5" r="4" fill="#2563EB" /></svg>Weekly count</li>
    </ul>

    <div ref="wrap" class="relative">
      <svg
        role="img"
        :aria-label="ariaLabel"
        :viewBox="`0 0 ${W} ${H}`"
        class="block h-auto w-full"
        @mousemove="onMove"
        @mouseleave="hover = null"
        @touchstart.passive="onMove"
        @touchmove.passive="onMove"
      >
        <rect :x="L" :y="y(max)" :width="R - L" :height="Math.max(0, y(min) - y(max))" fill="#EFF6FF" />
        <path :d="gridPath" stroke="#E5E7EB" stroke-width="1" />
        <line :x1="L" :y1="B" :x2="R" :y2="B" stroke="#D1D5DB" stroke-width="1" />
        <g font-size="11" fill="#4B5563" text-anchor="end">
          <text v-for="t in yTicks" :key="t" :x="L - 8" :y="y(t) + 4">{{ qty(t) }}</text>
        </g>
        <g font-size="11" fill="#4B5563" text-anchor="middle">
          <template v-for="t in xTicks" :key="t">
            <line :x1="x(t)" :y1="B" :x2="x(t)" :y2="B + 4" stroke="#D1D5DB" />
            <text :x="x(t)" :y="B + 20">{{ shortDate(t) }}</text>
          </template>
        </g>

        <line :x1="L" :y1="y(max)" :x2="R" :y2="y(max)" stroke="#6B7280" stroke-width="1" />
        <text :x="R - 3" :y="y(max) - 7" font-size="11" fill="#374151" text-anchor="end">Max {{ qty(max) }}</text>
        <line :x1="L" :y1="y(min)" :x2="R" :y2="y(min)" stroke="#EA580C" stroke-width="1.5" />
        <text :x="R - 3" :y="y(min) - 7" font-size="11" fill="#374151" text-anchor="end">Min {{ qty(min) }}</text>

        <line :x1="x(today)" :y1="T" :x2="x(today)" :y2="B" stroke="#374151" stroke-width="1" />
        <text :x="x(today)" :y="T - 8" font-size="11" font-weight="600" fill="#111827" text-anchor="middle">Today</text>
        <template v-if="orderBy && inWindow(orderBy) && orderBy !== today">
          <line :x1="x(orderBy)" :y1="T" :x2="x(orderBy)" :y2="B" stroke="#7C3AED" stroke-width="1" />
          <text :x="x(orderBy)" :y="T - 8" font-size="11" font-weight="600" fill="#5B21B6" :text-anchor="x(orderBy) > R - 80 ? 'end' : 'middle'">Order by {{ shortDate(orderBy) }}</text>
        </template>

        <path v-if="noDeliveryPath" :d="noDeliveryPath" fill="none" stroke="#6B7280" stroke-width="1.5" stroke-dasharray="3 4" stroke-linejoin="round" />
        <path v-if="historyPath" :d="historyPath" fill="none" stroke="#2563EB" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
        <path v-if="projectionPath" :d="projectionPath" fill="none" stroke="#2563EB" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round" />

        <circle v-for="c in visibleCounts" :key="c.date" :cx="x(c.date)" :cy="y(c.qty)" r="4.5" fill="#2563EB" stroke="#FFFFFF" stroke-width="2" />
        <template v-if="onHand != null">
          <circle :cx="x(today)" :cy="y(onHand)" r="5" fill="#FFFFFF" stroke="#2563EB" stroke-width="2" />
          <text :x="x(today) - 8" :y="y(onHand) + 18" font-size="11" fill="#111827" text-anchor="end" font-weight="600">{{ qty(onHand) }}</text>
        </template>

        <text v-for="r in visibleReceipts" :key="`r-${r.date}`" :x="x(r.date) + 4" :y="Math.max(T + 12, y(r.top) - 6)" font-size="11" fill="#374151">Received +{{ qty(r.qty) }}</text>
        <text v-for="a in visibleArrivals" :key="`a-${a.date}`" :x="x(a.date) + 4" :y="Math.max(T + 12, y(a.top) - 6)" font-size="11" fill="#374151">{{ a.confirmed ? 'Confirmed' : 'Expected' }} +{{ qty(a.qty) }}</text>

        <template v-if="belowMinOn && inWindow(belowMinOn) && belowMinOn > today">
          <circle :cx="x(belowMinOn)" :cy="y(min)" r="5" fill="#EA580C" stroke="#FFFFFF" stroke-width="2" />
          <text :x="x(belowMinOn) - 8" :y="y(min) + 18" font-size="11" fill="#111827" text-anchor="end">Below min · {{ dayLabel(belowMinOn) }}</text>
        </template>
        <template v-if="runsOutOn && inWindow(runsOutOn)">
          <circle :cx="x(runsOutOn)" :cy="B" r="5" fill="#DC2626" stroke="#FFFFFF" stroke-width="2" />
          <text :x="Math.min(x(runsOutOn) + 8, R - 70)" :y="B - 24" font-size="11" font-weight="600" fill="#111827">Runs out</text>
          <text :x="Math.min(x(runsOutOn) + 8, R - 70)" :y="B - 11" font-size="11" fill="#111827">{{ dayLabel(runsOutOn) }}</text>
        </template>
        <template v-if="noDeliveryPath && runsOutNoDelivery && inWindow(runsOutNoDelivery) && runsOutNoDelivery !== runsOutOn">
          <circle :cx="x(runsOutNoDelivery)" :cy="B" r="4" fill="#6B7280" stroke="#FFFFFF" stroke-width="2" />
          <text :x="x(runsOutNoDelivery) + 8" :y="B - 6" font-size="11" fill="#374151">{{ shortDate(runsOutNoDelivery) }}</text>
        </template>

        <!-- Hover crosshair -->
        <template v-if="hover">
          <line :x1="x(hover.date)" :y1="T" :x2="x(hover.date)" :y2="B" stroke="#9CA3AF" stroke-width="1" stroke-dasharray="2 2" />
          <circle v-if="hover.level != null" :cx="x(hover.date)" :cy="y(hover.level)" r="4" fill="#2563EB" stroke="#FFFFFF" stroke-width="2" />
        </template>
      </svg>
      <div
        v-if="hover"
        class="pointer-events-none absolute top-2 z-10 rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-xs shadow-md"
        :style="{ left: `${(x(hover.date) / W) * 100}%`, transform: x(hover.date) > W * 0.7 ? 'translateX(calc(-100% - 8px))' : 'translateX(8px)' }"
      >
        <p class="font-semibold text-gray-900">{{ dayLabel(hover.date) }}</p>
        <p v-if="hover.level != null" class="text-gray-700">{{ hover.kind }}: <span class="font-semibold">{{ qty(hover.level) }}</span></p>
        <p v-if="hover.noDelivery != null" class="text-gray-600">If the delivery doesn't arrive: {{ qty(hover.noDelivery) }}</p>
        <p v-if="hover.note" class="text-gray-600">{{ hover.note }}</p>
      </div>
    </div>
    <p class="mt-1.5 text-xs text-gray-600">
      Each dot is a weekly count; between counts the line is estimated from the planning usage. It stays flat on the days the site doesn't work. Hover any day for its number.
    </p>
  </div>
</template>

<script setup lang="ts">
import { addDaysISO, dayLabel } from '~/utils/supplyMath'

const props = defineProps<{
  today: string
  min: number
  max: number
  onHand: number | null
  history: { date: string; level: number; counted: boolean }[]
  /** End-of-day levels from today on (utils/supplyMath.ts projectSupply). */
  projection: { date: string; level: number; levelNoDelivery: number; arriving: number }[]
  counts: { date: string; qty: number }[]
  receipts: { date: string; qty: number }[]
  arrivals: { date: string; qty: number; confirmed: boolean }[]
  orderBy: string | null
  belowMinOn: string | null
  runsOutOn: string | null
  runsOutNoDelivery: string | null
  name: string
}>()

const W = 1000
const H = 360
const L = 60
const R = 975
const T = 28
const B = 324
const months = ref(2)
const hover = ref<{ date: string; level: number | null; noDelivery: number | null; kind: string; note: string } | null>(null)
const wrap = ref<HTMLElement | null>(null)

const qty = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 })
const shortDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** The window: about 40% behind today and 60% ahead. */
const win = computed(() => {
  const span = months.value * 30
  const back = Math.round(span * 0.4)
  return { from: addDaysISO(props.today, -back), to: addDaysISO(props.today, span - back) }
})
const dayIndex = (d: string) => Math.round((new Date(`${d}T12:00:00Z`).getTime() - new Date(`${win.value.from}T12:00:00Z`).getTime()) / 86_400_000)
const spanDays = computed(() => dayIndex(win.value.to))
const x = (d: string) => L + (dayIndex(d) / spanDays.value) * (R - L)
const inWindow = (d: string) => d >= win.value.from && d <= win.value.to

// Projected points sit at the START of the next day (the projection is end-of-day),
// so the dashed line continues from today's "on hand now".
const projected = computed(() => {
  if (props.onHand == null || !props.projection.length) return []
  const pts = [{ date: props.today, level: props.onHand, noDelivery: props.onHand }]
  for (const p of props.projection) pts.push({ date: addDaysISO(p.date, 1), level: p.level, noDelivery: p.levelNoDelivery })
  return pts.filter((p) => p.date <= win.value.to)
})
const hasArrivals = computed(() => props.arrivals.some((a) => a.date >= props.today))

const yMax = computed(() => {
  const top = Math.max(props.max, ...props.history.map((h) => h.level), ...projected.value.map((p) => p.level), ...props.counts.map((c) => c.qty), 1)
  const raw = top * 1.1
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => raw / s <= 5) ?? mag * 10
  return Math.ceil(raw / step) * step
})
const yTicks = computed(() => {
  const step = yMax.value / 4
  return [0, 1, 2, 3, 4].map((i) => Math.round(step * i * 100) / 100)
})
const y = (v: number) => B - (Math.max(0, v) / yMax.value) * (B - T)
const gridPath = computed(() => yTicks.value.slice(1).map((t) => `M${L} ${y(t)}H${R}`).join(''))

const xTicks = computed(() => {
  const out: string[] = []
  // Mondays, thinned so labels never crowd.
  const every = months.value === 1 ? 7 : months.value === 2 ? 7 : 14
  let d = win.value.from
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 1) d = addDaysISO(d, 1)
  for (; d <= win.value.to; d = addDaysISO(d, every)) out.push(d)
  return out
})

const path = (pts: { date: string; v: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ')
const historyPath = computed(() => {
  const pts = props.history.filter((h) => inWindow(h.date) && h.date <= props.today).map((h) => ({ date: h.date, v: h.level }))
  return pts.length > 1 ? path(pts) : ''
})
const projectionPath = computed(() => projected.value.length > 1 ? path(projected.value.map((p) => ({ date: p.date, v: p.level }))) : '')
const noDeliveryPath = computed(() => hasArrivals.value && projected.value.length > 1 ? path(projected.value.map((p) => ({ date: p.date, v: p.noDelivery }))) : '')

const visibleCounts = computed(() => props.counts.filter((c) => inWindow(c.date)))
const levelOn = (d: string) => props.history.find((h) => h.date === d)?.level ?? projected.value.find((p) => p.date === d)?.level ?? 0
const visibleReceipts = computed(() => {
  const by = new Map<string, number>()
  for (const r of props.receipts) if (inWindow(r.date)) by.set(r.date, (by.get(r.date) ?? 0) + r.qty)
  return [...by].map(([date, q]) => ({ date: addDaysISO(date, 1), qty: q, top: levelOn(addDaysISO(date, 1)) })).filter((r) => inWindow(r.date))
})
const visibleArrivals = computed(() =>
  props.arrivals.filter((a) => a.date >= props.today && inWindow(a.date))
    .map((a) => ({ ...a, date: addDaysISO(a.date, 1), top: levelOn(addDaysISO(a.date, 1)) })))

const onMove = (e: MouseEvent | TouchEvent) => {
  const svg = e.currentTarget as SVGSVGElement
  const rect = svg.getBoundingClientRect()
  const clientX = 'touches' in e ? e.touches[0]?.clientX ?? 0 : e.clientX
  const px = ((clientX - rect.left) / rect.width) * W
  if (px < L || px > R) { hover.value = null; return }
  const d = addDaysISO(win.value.from, Math.round(((px - L) / (R - L)) * spanDays.value))
  const h = props.history.find((p) => p.date === d)
  const pr = projected.value.find((p) => p.date === d)
  const counted = props.counts.find((c) => c.date === d)
  const recv = props.receipts.filter((r) => r.date === d).reduce((t, r) => t + r.qty, 0)
  hover.value = {
    date: d,
    level: d <= props.today ? h?.level ?? null : pr?.level ?? null,
    noDelivery: d > props.today && hasArrivals.value && pr && pr.noDelivery !== pr.level ? pr.noDelivery : null,
    kind: counted ? 'Counted' : d < props.today ? 'Estimated' : d === props.today ? 'On hand now (est.)' : 'Projected',
    note: [counted ? `count: ${qty(counted.qty)}` : '', recv ? `received +${qty(recv)}` : ''].filter(Boolean).join(' · '),
  }
}

const ariaLabel = computed(() => {
  const parts = [`On hand for ${props.name} from ${dayLabel(win.value.from)} to ${dayLabel(win.value.to)}.`]
  if (props.onHand != null) parts.push(`About ${qty(props.onHand)} now; min ${qty(props.min)}, max ${qty(props.max)}.`)
  if (props.belowMinOn) parts.push(`Projected below min ${dayLabel(props.belowMinOn)}.`)
  if (props.runsOutOn) parts.push(`Projected to run out ${dayLabel(props.runsOutOn)}.`)
  if (props.orderBy) parts.push(`Next order needed by ${dayLabel(props.orderBy)}.`)
  if (hasArrivals.value && props.runsOutNoDelivery) parts.push(`Without the delivery it runs out ${dayLabel(props.runsOutNoDelivery)}.`)
  return parts.join(' ')
})
</script>
