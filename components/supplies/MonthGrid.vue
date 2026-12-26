<!--
  One month of a Supplies calendar (docs/SUPPLIES.md), for the Overview and the Team Leads'
  "What's coming in": the month and its arrows, its days, and the window an entry opens.
  From 768 px it's a Monday–Sunday grid that always fits its box; below that the same days
  fold into a list of the ones with something on them, starting at today. The entries come
  in ready-made (utils/supplyCalendarEvents.ts); the parent fetches the month `go` asks for.
-->
<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="flex items-center gap-1">
        <h2 :id="titleId" class="text-base font-semibold text-gray-900">{{ heading ?? monthLabel(month) }}</h2>
        <UiHelpButton v-if="help?.length" title="How to read the calendar" :how="help" />
      </div>
      <div class="flex items-center gap-2" :class="heading ? 'max-sm:w-full' : ''">
        <button type="button" class="btn-line w-11 px-0 sm:w-9" aria-label="Previous month" @click="go(shifted(-1))">←</button>
        <span v-if="heading" class="min-w-0 flex-1 text-center text-sm font-medium text-gray-900 sm:w-32 sm:flex-none" aria-live="polite">{{ monthLabel(month) }}</span>
        <button type="button" class="btn-line w-11 px-0 sm:w-9" aria-label="Next month" @click="go(shifted(1))">→</button>
        <button type="button" class="btn-line" @click="go(thisMonth)">Today</button>
      </div>
    </div>

    <button v-if="before.length" type="button" class="btn-line mb-2 w-full md:hidden" :aria-expanded="earlier" @click="earlier = !earlier">
      {{ earlier ? 'Hide earlier days' : 'Earlier this month' }}<template v-if="!earlier && lateBefore"> ({{ lateBefore }} late)</template>
    </button>

    <div class="panel overflow-hidden" :class="busy ? 'opacity-60' : ''" :aria-busy="busy || undefined">
      <div class="hidden bg-gray-50 text-[13px] text-gray-600 md:grid md:grid-cols-[var(--days)]" :style="columns" aria-hidden="true">
        <span v-for="d in DOW" :key="d.name" class="px-1.5 py-1.5">{{ d.name }}</span>
      </div>
      <ol class="max-md:-mt-px md:grid md:grid-cols-[var(--days)]" :style="columns" :aria-labelledby="titleId">
        <li
          v-for="(day, i) in days"
          :key="day.date"
          class="min-w-0 border-t border-gray-200 max-md:gap-3 max-md:px-3 max-md:py-2 md:min-h-[5.5rem] md:space-y-1 md:p-1"
          :class="[
            isListed(day) ? 'max-md:flex' : 'max-md:hidden',
            i % 7 ? 'md:border-l' : '',
            day.date === today ? 'bg-blue-50' : !day.works || !day.inMonth ? 'md:bg-gray-100' : '',
          ]"
        >
          <p class="text-[13px] text-gray-700 max-md:w-12 max-md:shrink-0 max-md:pt-3 md:flex md:flex-wrap md:gap-x-1.5 md:px-0.5">
            <span class="sr-only">{{ dayLabel(day.date) }}</span>
            <span aria-hidden="true" :class="day.date === today ? 'font-semibold text-blue-800' : ''">
              <span class="md:hidden">{{ shortDayLabel(day.date) }}</span><span class="max-md:hidden">{{ day.label }}</span>
            </span>
            <span v-if="day.date === today" class="block font-semibold text-blue-800">Today</span>
            <span v-else-if="day.closed" class="block text-gray-600">Closed</span>
          </p>
          <ul v-if="day.entries.length" class="min-w-0 flex-1 space-y-1">
            <li v-for="e in day.entries" :key="e.key">
              <button
                type="button"
                class="block w-full truncate rounded px-1.5 py-1 text-left text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 max-md:min-h-[44px] max-md:whitespace-normal max-md:px-3 max-md:py-2 max-md:text-sm"
                :class="[TONE[e.tone], e.dashed ? 'border-dashed' : '']"
                :title="e.detail ? `${e.title}: ${e.detail}` : e.title"
                @click="open(e)"
              ><span class="font-semibold">{{ e.title }}</span>{{ e.detail ? ` ${e.detail}` : '' }}</button>
            </li>
          </ul>
          <p v-else-if="day.date === today" class="py-3 text-sm text-gray-600 md:hidden">Nothing today</p>
        </li>
      </ol>
      <p v-if="!days.some(isListed)" class="px-4 py-6 text-center text-sm text-gray-600 md:hidden">Nothing this month.</p>
    </div>

    <ul v-if="legend.length" class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-gray-700" aria-label="What the colors mean">
      <li v-for="k in legend" :key="k.label" class="flex items-center gap-1.5" :class="k.listed ? '' : 'max-md:hidden'"><span class="h-3 w-3 rounded-sm border" :class="k.cls" aria-hidden="true"></span>{{ k.label }}</li>
    </ul>

    <!-- Several of a kind on one day -->
    <UiModal v-if="several" :title="`${several.title}, ${dayLabel(several.date)}`" close-on-backdrop @close="several = null">
      <ul class="divide-y divide-gray-200">
        <li v-for="e in several.events" :key="e.key">
          <button type="button" class="flex min-h-[44px] w-full items-center gap-3 py-2 text-left hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600" @click="detail = e">
            <span class="min-w-0 flex-1 break-words text-sm font-medium text-gray-900">{{ e.detail || e.dialogTitle }}<span v-if="e.status" class="block text-[13px] font-normal" :class="e.statusCls">{{ e.status }}</span></span>
            <span aria-hidden="true" class="text-gray-500">›</span>
          </button>
        </li>
      </ul>
      <template #footer><button type="button" class="btn-line" @click="several = null">Close</button></template>
    </UiModal>

    <!-- Details of one entry; on top, so closing it goes back to the list it came from -->
    <UiModal v-if="detail" :title="detail.dialogTitle" layer="top" close-on-backdrop @close="detail = null">
      <div class="space-y-3 text-sm text-gray-900">
        <p v-if="detail.status" class="font-medium" :class="detail.statusCls">{{ detail.status }}</p>
        <dl v-if="detail.facts.length" class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <template v-for="f in detail.facts" :key="f[0]">
            <dt class="text-gray-600">{{ f[0] }}</dt>
            <dd class="min-w-0 break-words">{{ f[1] }}</dd>
          </template>
        </dl>
        <ul v-if="detail.lines.length" class="divide-y divide-gray-200 border-t border-gray-200">
          <li v-for="(l, i) in detail.lines" :key="i" class="break-words py-1.5">{{ l }}</li>
        </ul>
        <p v-if="detail.note"><span class="font-semibold">{{ detail.note[0] }}</span> {{ detail.note[1] }}</p>
        <a v-if="detail.href" :href="detail.href" target="_blank" rel="noopener noreferrer" class="link">Product page ↗</a>
      </div>
      <template #footer>
        <NuxtLink v-if="detail.link" :to="detail.link[1]" class="link mr-auto text-sm" @click="leave">{{ detail.link[0] }}</NuxtLink>
        <button type="button" class="btn-line" @click="detail = null">{{ several ? 'Back' : 'Close' }}</button>
      </template>
    </UiModal>
  </div>
</template>

<script setup lang="ts">
import { addDaysISO, dayLabel, isSupplyWorkingDay } from '~/utils/supplyMath'
import { TONE, monthLabel, shortDayLabel, type CalEvent, type Tone } from '~/utils/supplyCalendarEvents'
import type { HelpLine } from '~/utils/siteMetricsHelp'

const props = defineProps<{
  titleId: string
  /** 'YYYY-MM' */
  month: string
  today: string
  grid: { start: string; end: string }
  workDays: number[]
  closedDays?: string[]
  events: CalEvent[]
  busy?: boolean
  /** Shown instead of the month, which then sits between the arrows. */
  heading?: string
  /** Behind an ⓘ beside the heading. */
  help?: HelpLine[]
}>()
const emit = defineEmits<{ go: [month: string] }>()

const thisMonth = computed(() => props.today.slice(0, 7))
const shifted = (n: number) => {
  const [y, m] = props.month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
// Not `disabled` while a month loads: that would drop the keyboard's place on the arrow.
const go = (month: string) => { if (!props.busy) emit('go', month) }

// ---- The columns: a weekday the site never works is narrower -----------------------------------
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((name, i) => ({ name, weekday: (i + 1) % 7 }))
const columns = computed(() => ({ '--days': DOW.map((d) => `minmax(0, ${props.workDays.includes(d.weekday) ? 2 : 1}fr)`).join(' ') }))

// ---- The days -----------------------------------------------------------------------------------
/** What one line shows: an entry, or several of the same kind that day ("3 received"). */
interface Entry { key: string; date: string; tone: Tone; dashed: boolean; title: string; detail: string; events: CalEvent[] }
const entriesOn = (date: string): Entry[] => {
  const kinds = new Map<string, CalEvent[]>()
  for (const e of props.events) {
    if (e.date !== date) continue
    const kind = `${e.tone} ${e.title}`
    kinds.set(kind, [...(kinds.get(kind) ?? []), e])
  }
  return [...kinds.values()].map((events) => {
    const e = events[0]!
    const one = events.length === 1
    return {
      key: e.key, date, tone: e.tone, dashed: events.every((x) => x.dashed), events,
      title: one ? e.title : `${events.length} ${e.title.charAt(0).toLowerCase()}${e.title.slice(1)}`,
      detail: one ? e.detail : '',
    }
  })
}
const days = computed(() => {
  const closed = props.closedDays ?? []
  const out = []
  for (let d = props.grid.start; d <= props.grid.end; d = addDaysISO(d, 1)) {
    out.push({
      date: d,
      label: d.endsWith('-01') || d === props.grid.start ? dayLabel(d).replace(/^\w+, /, '') : String(Number(d.slice(8))),
      inMonth: d.slice(0, 7) === props.month,
      works: isSupplyWorkingDay(d, { weekdays: props.workDays, closed }),
      closed: closed.includes(d),
      entries: entriesOn(d),
    })
  }
  return out
})
type Day = (typeof days.value)[number]

// ---- On a phone: this month's days with something on them, from today on --------------------------
const earlier = ref(false)
watch(() => props.month, () => { earlier.value = false })
const isPast = (day: Day) => props.month === thisMonth.value && day.date < props.today
const isListed = (day: Day) => day.inMonth && (day.entries.length > 0 || day.date === props.today) && (earlier.value || !isPast(day))
const before = computed(() => days.value.filter((d) => d.inMonth && isPast(d) && d.entries.length))
/** Still not here, so the button that folds them away says so. */
const lateBefore = computed(() => before.value.flatMap((d) => d.entries).reduce((n, e) => n + (e.tone === 'overdue' ? e.events.length : 0), 0))

const LEGEND: Record<Tone, { label: string; cls: string }> = {
  count: { label: 'Count done', cls: 'border-blue-600 bg-blue-600' },
  late: { label: 'Count late or missed', cls: 'border-orange-600 bg-orange-100' },
  due_count: { label: 'Count due', cls: 'border-blue-600 bg-white' },
  order: { label: 'Order placed', cls: 'border-violet-600 bg-violet-100' },
  overdue: { label: 'Late', cls: 'border-red-600 bg-red-100' },
  due: { label: 'Expected', cls: 'border-gray-500 bg-white' },
  received: { label: 'Received', cls: 'border-green-600 bg-green-100' },
  request: { label: 'Purchase request', cls: 'border-gray-400 bg-gray-100' },
}
const tonesOf = (some: Day[]) => new Set(some.flatMap((d) => d.entries.map((e) => e.tone)))
/** Only the colors on screen; a phone's list may hold fewer than the grid. */
const legend = computed(() => {
  const shown = tonesOf(days.value)
  const listed = tonesOf(days.value.filter(isListed))
  return (Object.keys(LEGEND) as Tone[]).filter((t) => shown.has(t)).map((t) => ({ ...LEGEND[t], listed: listed.has(t) }))
})

const several = ref<Entry | null>(null)
const detail = ref<CalEvent | null>(null)
const open = (e: Entry) => {
  if (e.events.length === 1) detail.value = e.events[0]!
  else several.value = e
}
const leave = () => { detail.value = null; several.value = null }
</script>
