<!--
  One supply's on hand, day by day: solid where it comes from counts and deliveries, dashed
  ahead with what's on order, dotted if the delivery doesn't come. Red is the last week of stock;
  the min is a dashed line, because what's on order counts toward it. The max counts that too, so
  the shelf never gets there and it isn't drawn.
  Drawn at the real width of its box, so the text is the same size on a phone as on a
  monitor; a label takes the first spot where nothing else is. The arithmetic is done
  upstream (utils/supplyMath.ts via /api/supplies/:id/outlook); this only draws it.
-->
<template>
  <div>
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <h2 class="flex items-center gap-1 text-base font-semibold text-gray-900">On hand <UiHelpButton title="How to read the chart" :how="HELP" /></h2>
      <UiSegments v-model="months" :options="SPANS" label="How much to show" class="max-sm:[&>button]:px-2.5" />
    </div>
    <p class="mt-2 min-h-[20px] text-sm text-gray-700">{{ reading ?? 'Tap or point at a day to see its number.' }}</p>

    <div ref="box" class="overflow-hidden">
      <svg
        v-if="W > 100"
        role="img"
        :aria-label="summary"
        :width="W"
        :height="H"
        class="block touch-pan-y select-none"
        @pointermove="read"
        @pointerdown="read"
        @pointerleave="(e) => { if (e.pointerType === 'mouse') day = null }"
      >
        <rect v-if="week" :x="L" :y="y(week)" :width="R - L" :height="B - y(week)" fill="#FEE2E2" />
        <path :d="ticks.slice(1).map((t) => `M${L} ${y(t)}H${R}`).join('')" stroke="#E5E7EB" />
        <path :d="`M${L} ${B}H${R}`" stroke="#9CA3AF" />
        <g font-size="12" fill="#4B5563">
          <text v-for="t in ticks" :key="t" :x="L - 6" :y="y(t) + 4" text-anchor="end">{{ qtyText(t) }}</text>
          <text v-for="t in mondays" :key="t" :x="x(t)" :y="B + 18" text-anchor="middle">{{ shortDate(t) }}</text>
        </g>
        <path :d="`M${L} ${y(min)}H${R}`" stroke="#4B5563" stroke-width="1.5" stroke-dasharray="6 4" />
        <path :d="`M${x(today)} ${T}V${B}`" stroke="#374151" />
        <path v-if="orderDay" :d="`M${x(orderDay)} ${T}V${B}`" stroke="#C2410C" stroke-dasharray="2 3" />

        <path :d="pathOf(withoutLine)" fill="none" stroke="#6B7280" stroke-width="1.5" stroke-dasharray="2 4" />
        <path :d="pathOf(past)" fill="none" stroke="#2563EB" stroke-width="2.5" stroke-linejoin="round" />
        <path :d="pathOf(aheadLine)" fill="none" stroke="#2563EB" stroke-width="2.5" stroke-dasharray="5 4" stroke-linejoin="round" />
        <circle v-for="c in counted" :key="c.date" :cx="x(c.date)" :cy="y(c.qty)" r="4.5" fill="#2563EB" stroke="#FFFFFF" stroke-width="2" />
        <circle v-if="onHand != null" :cx="x(today)" :cy="y(onHand)" r="4.5" fill="#FFFFFF" stroke="#2563EB" stroke-width="2" />
        <circle v-if="outDay" :cx="x(outDay)" :cy="B" r="5.5" fill="#B91C1C" stroke="#FFFFFF" stroke-width="2" />

        <text v-for="(l, i) in labels" :key="i" :x="l.x" :y="l.y" :text-anchor="l.anchor" :fill="l.color" :font-size="l.size" :font-weight="l.bold ? 600 : 400" stroke="#FFFFFF" stroke-width="3" stroke-linejoin="round" paint-order="stroke">{{ l.text }}</text>

        <template v-if="day">
          <path :d="`M${x(day)} ${T}V${B}`" stroke="#6B7280" stroke-dasharray="2 2" />
          <circle v-if="levelOn(day) != null" :cx="x(day)" :cy="y(levelOn(day)!)" r="4.5" fill="#1E3A8A" stroke="#FFFFFF" stroke-width="2" />
        </template>
      </svg>
    </div>

    <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-gray-700">
      <li class="flex items-center gap-1.5"><svg aria-hidden="true" width="10" height="10"><circle cx="5" cy="5" r="4.5" fill="#2563EB" /></svg>Weekly count</li>
      <li v-if="aheadLine.length > 1" class="flex items-center gap-1.5"><svg aria-hidden="true" width="22" height="4"><path d="M0 2H22" stroke="#2563EB" stroke-width="2.5" stroke-dasharray="5 4" /></svg>What's ahead</li>
      <li v-if="week" class="flex items-center gap-1.5"><svg aria-hidden="true" width="14" height="10"><rect width="14" height="10" fill="#FEE2E2" stroke="#F87171" /></svg>Less than a week left</li>
      <li v-if="withoutLine.length > 1" class="flex items-center gap-1.5"><svg aria-hidden="true" width="22" height="4"><path d="M0 2H22" stroke="#6B7280" stroke-width="1.5" stroke-dasharray="2 4" /></svg>If the delivery doesn't come{{ runsOutNoDelivery ? `: out ${dayLabel(runsOutNoDelivery)}` : '' }}</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { addDaysISO, dayLabel, daysBetween } from '~/utils/supplyMath'
import { qtyText } from '~/utils/supplyStatus'

const props = defineProps<{
  name: string
  today: string
  min: number
  /** A week of use: below it there's less than a week left. 0 when none is used. */
  week: number
  onHand: number | null
  /** The level at the start of each day up to today. */
  history: { date: string; level: number }[]
  /** End-of-day levels from today on (utils/supplyMath.ts projectSupply). */
  projection: { date: string; level: number; levelNoDelivery: number }[]
  counts: { date: string; qty: number }[]
  receipts: { date: string; qty: number }[]
  /** On order; confirmed only when the vendor gave that day. */
  arrivals: { date: string; qty: number; confirmed: boolean }[]
  orderBy: string | null
  runsOutOn: string | null
  runsOutNoDelivery: string | null
}>()

const HELP = [
  'Each dot is a weekly count. Between counts the line is worked out: less the daily usage on each day the site works, plus what was delivered.',
  "The dashed line is what to expect from here, with what's on order arriving on its day. A late delivery isn't on it, because nobody knows when it will come.",
  "The gray dashed line is the min, where you order. It counts what's on order too, so the blue line can be well below it with an order on the way.",
  'In the red part there is less than a week of use left.',
]

// ---- The window: about 40% behind today, 60% ahead ----------------------------------------
const SPANS = [{ key: '1', label: '1 month' }, { key: '2', label: '2 months' }, { key: '3', label: '3 months' }]
const months = ref('2')
const span = computed(() => Number(months.value) * 30)
const from = computed(() => addDaysISO(props.today, -Math.round(span.value * 0.4)))
const to = computed(() => addDaysISO(from.value, span.value))
const inWindow = (d: string) => d >= from.value && d <= to.value

// ---- The real size of the box ----------------------------------------------------------------
const box = ref<HTMLElement | null>(null)
const W = ref(0)
let watching: ResizeObserver | undefined
onMounted(() => {
  watching = new ResizeObserver(([e]) => { W.value = Math.floor(e!.contentRect.width) })
  watching.observe(box.value!)
})
onBeforeUnmount(() => watching?.disconnect())
const H = computed(() => (W.value < 480 ? 260 : 400))
const T = 40 // room for two rows of labels
const B = computed(() => H.value - 26)
const R = computed(() => W.value - 10)
const L = computed(() => Math.max(24, ...ticks.value.map((t) => widthOf(qtyText(t), 12) + 8)))
const x = (d: string) => L.value + (daysBetween(from.value, d) / span.value) * (R.value - L.value)
const y = (n: number) => B.value - (Math.max(0, n) / ticks.value.at(-1)!) * (B.value - T)

// ---- The lines ---------------------------------------------------------------------------------
interface Point { date: string; level: number }
const past = computed(() => props.history.filter((h) => inWindow(h.date) && h.date <= props.today))
// The end of one day is the start of the next, so the line goes on from today's dot.
const onward = (level: (p: (typeof props.projection)[number]) => number): Point[] =>
  props.onHand == null ? [] : [{ date: props.today, level: props.onHand }, ...props.projection.map((p) => ({ date: addDaysISO(p.date, 1), level: level(p) }))].filter((p) => p.date <= to.value)
const ahead = computed(() => onward((p) => p.level))
const without = computed(() => onward((p) => p.levelNoDelivery))
const arrives = computed(() => props.arrivals.some((a) => inWindow(a.date)))
/** Up to where it reaches 0 for good: after that there's nothing to draw. */
const untilOut = (points: Point[]) => points.slice(0, points.findLastIndex((p) => p.level > 0) + 2)
const aheadLine = computed(() => untilOut(ahead.value))
const withoutLine = computed(() => (arrives.value ? untilOut(without.value) : []))
const pathOf = (points: Point[]) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.level).toFixed(1)}`).join('')
const counted = computed(() => props.counts.filter((c) => inWindow(c.date)))
const levelOn = (d: string): number | null => (d <= props.today ? past.value : ahead.value).find((p) => p.date === d)?.level ?? null
const orderDay = computed(() => (props.orderBy && props.orderBy > props.today && inWindow(props.orderBy) ? props.orderBy : null))
/** Where the line reaches 0: today when there's none left, else the end of the day it runs out. */
const outDay = computed(() => {
  if (!props.runsOutOn) return null
  const d = props.onHand === 0 ? props.today : addDaysISO(props.runsOutOn, 1)
  return inWindow(d) ? d : null
})

// ---- Round numbers up the side, Mondays along the bottom ------------------------------------------
const ticks = computed(() => {
  const top = Math.max(props.min, props.week, ...past.value.map((p) => p.level), ...ahead.value.map((p) => p.level), ...counted.value.map((c) => c.qty), 0.1) * 1.05
  const size = 10 ** Math.floor(Math.log10(top))
  const step = [0.25, 0.5, 1, 2, 2.5, 5].map((m) => m * size).find((s) => top / s <= 4) ?? size * 5
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => Math.round(i * step * 100) / 100)
})
const shortDate = (d: string) => dayLabel(d).split(', ')[1]!
const mondays = computed(() => {
  const every = [7, 14, 21, 28].find((n) => (n / span.value) * (R.value - L.value) >= 58) ?? 28
  let d = from.value
  while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 1) d = addDaysISO(d, 1)
  const out: string[] = []
  for (; d <= to.value; d = addDaysISO(d, every)) if (x(d) + 22 <= W.value) out.push(d)
  return out
})

// ---- Labels: each takes its first spot clear of the others, of the lines too when it can ----------------
type Spot = [x: number, y: number, anchor: 'start' | 'middle' | 'end']
interface Label { text: string; x: number; y: number; anchor: Spot[2]; color: string; size: number; bold: boolean }
interface Area { l: number; r: number; t: number; b: number }
/** A little more than the text needs, in any of the fonts a device may use. */
const widthOf = (text: string, size: number) => text.length * size * 0.57
const areaOf = (text: string, size: number, [sx, sy, anchor]: Spot): Area => {
  const w = widthOf(text, size)
  const l = anchor === 'start' ? sx : anchor === 'end' ? sx - w : sx - w / 2
  return { l, r: l + w, t: sy - size, b: sy + 4 }
}
const crosses = (points: Point[], a: Area) => points.some((p, i) => {
  const q = points[i + 1]
  if (!q) return false
  const [x1, y1, x2, y2] = [x(p.date), y(p.level), x(q.date), y(q.level)]
  if (x2 < a.l || x1 > a.r) return false
  const at = (px: number) => y1 + ((Math.min(x2, Math.max(x1, px)) - x1) / (x2 - x1)) * (y2 - y1)
  return Math.min(at(a.l), at(a.r)) < a.b && Math.max(at(a.l), at(a.r)) > a.t
})
const labels = computed(() => {
  const out: Label[] = []
  const taken: Area[] = []
  const posts = [props.today, orderDay.value].filter((d): d is string => !!d).map(x)
  /** `needed`: shown even with no clear spot. The rest are left out then; they can be read off the day. */
  const put = (text: string, spots: Spot[], o: { color?: string; size?: number; bold?: boolean; needed?: boolean } = {}) => {
    const size = o.size ?? 13
    const free = spots.filter((s) => {
      const a = areaOf(text, size, s)
      return a.l >= (a.b < T ? 0 : L.value) && a.r <= W.value && a.b <= B.value && !taken.some((t) => a.l < t.r + 4 && a.r > t.l - 4 && a.t < t.b && a.b > t.t)
    })
    const spot = free.find((s) => {
      const a = areaOf(text, size, s)
      return ![past.value, aheadLine.value, withoutLine.value].some((line) => crosses(line, a))
        && !(y(props.min) > a.t && y(props.min) < a.b)
        && (a.b < T || !posts.some((p) => p > a.l && p < a.r))
    }) ?? (o.needed ? free[0] ?? spots[0] : null)
    if (!spot) return
    taken.push(areaOf(text, size, spot))
    out.push({ text, x: spot[0], y: spot[1], anchor: spot[2], color: o.color ?? '#374151', size, bold: !!o.bold })
  }
  /** Over its post, moved in from the edge, on the lower row or the one above. */
  const over = (d: string, text: string): Spot[] => {
    const half = widthOf(text, 13) / 2
    const at = Math.min(W.value - half, Math.max(half, x(d)))
    return [[at, T - 7, 'middle'], [at, T - 25, 'middle']]
  }
  const beside = (px: number, py: number): Spot[] => [[px + 9, py - 8, 'start'], [px - 9, py - 8, 'end'], [px + 9, py + 17, 'start'], [px - 9, py + 17, 'end']]

  put('Today', over(props.today, 'Today'), { bold: true, needed: true })
  if (orderDay.value) put(`Order by ${dayLabel(orderDay.value)}`, over(orderDay.value, `Order by ${dayLabel(orderDay.value)}`), { color: '#9A3412', bold: true, needed: true })
  if (outDay.value) {
    const [px, text] = [x(outDay.value), props.onHand === 0 ? 'Out now' : `Out ${dayLabel(props.runsOutOn!)}`]
    put(text, [-9, -26, -43, -60].flatMap((dy): Spot[] => [[px + 10, B.value + dy, 'start'], [px - 10, B.value + dy, 'end'], [R.value, B.value + dy, 'end']]), { color: '#B91C1C', bold: true, needed: true })
  }
  const along = (n: number): Spot[] => [[R.value - 2, y(n) - 6, 'end'], [R.value - 2, y(n) + 16, 'end'], [L.value + 4, y(n) - 6, 'start'], [L.value + 4, y(n) + 16, 'start']]
  put(`Order at ${qtyText(props.min)}${W.value < 480 ? '' : ", counting what's on order"}`, along(props.min), { needed: true })
  if (props.onHand) put(qtyText(props.onHand), beside(x(props.today), y(props.onHand)), { bold: true })
  for (const a of props.arrivals) {
    const d = addDaysISO(a.date, 1)
    if (inWindow(d)) put(`+${qtyText(a.qty)} ${a.confirmed ? 'due' : 'expected'}`, beside(x(d), y(levelOn(d) ?? 0)), { size: 12 })
  }
  for (const r of props.receipts) {
    const d = r.date < props.today ? addDaysISO(r.date, 1) : r.date
    if (inWindow(d)) put(`+${qtyText(r.qty)}`, beside(x(d), y(levelOn(d) ?? 0)), { size: 12 })
  }
  return out
})

// ---- One day's number, on tap or hover -----------------------------------------------------------------
const day = ref<string | null>(null)
watch(months, () => { day.value = null })
const read = (e: PointerEvent) => {
  const px = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left
  const n = Math.round(((px - L.value) / (R.value - L.value)) * span.value)
  day.value = addDaysISO(from.value, Math.min(span.value, Math.max(0, n)))
}
const reading = computed(() => {
  const d = day.value
  if (!d) return null
  const level = levelOn(d)
  if (level == null) return `${dayLabel(d)}: not counted yet`
  const came = props.receipts.filter((r) => r.date === d).reduce((t, r) => t + r.qty, 0)
  const bare = d > props.today && arrives.value ? without.value.find((p) => p.date === d)?.level : undefined
  return [
    `${dayLabel(d)}: ${counted.value.some((c) => c.date === d) ? `${qtyText(level)} counted` : `about ${qtyText(level)}`}`,
    came ? `${qtyText(came)} delivered` : '',
    bare != null && bare !== level ? `${qtyText(bare)} if the delivery doesn't come` : '',
  ].filter(Boolean).join(', ')
})

const summary = computed(() => [
  `On hand for ${props.name}, ${dayLabel(from.value)} to ${dayLabel(to.value)}.`,
  props.onHand != null ? `About ${qtyText(props.onHand)} now; order at ${qtyText(props.min)}, counting what's on order.` : '',
  props.orderBy ? `Order by ${props.orderBy <= props.today ? 'today' : dayLabel(props.orderBy)}.` : '',
  props.runsOutOn ? (props.onHand === 0 ? 'Out now.' : `Runs out ${dayLabel(props.runsOutOn)}.`) : '',
  arrives.value && props.runsOutNoDelivery ? `Without the delivery it runs out ${dayLabel(props.runsOutNoDelivery)}.` : '',
].filter(Boolean).join(' '))
</script>
