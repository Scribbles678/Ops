<!--
  Staffing Outlook → Day by day: every working day in the period as a calendar (a list on a
  phone), coloured as usual / tight / short by what time off adds to a normal day, with
  people off and any training gap. A day opens its detail (emits `pick`).
-->
<template>
  <section class="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h2 class="text-base font-bold text-gray-900">Day by day</h2>
      <p class="text-sm text-gray-600">Pick a day to see who's off and which jobs go short.</p>
    </div>

    <!-- A grid on a computer… -->
    <div class="mt-3 hidden overflow-x-auto sm:block">
      <div class="min-w-[720px] space-y-2">
        <div class="grid gap-2 text-xs font-bold uppercase tracking-wide text-gray-600" :style="gridCols">
          <span v-for="c in columns" :key="c.iso">{{ c.label }}</span>
        </div>
        <div v-for="w in weeks" :key="w.monday" class="grid gap-2" :style="gridCols">
          <template v-for="(d, i) in w.cells" :key="`${w.monday}-${i}`">
            <button
              v-if="d"
              type="button"
              class="flex min-h-[112px] flex-col items-start gap-1.5 rounded-lg border p-2.5 text-left hover:ring-2 hover:ring-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              :class="STATUS_STYLE[d.status].cell"
              :aria-label="`${dayShort(d.date)}: ${statusText(d)}, ${offText(d)}${d.trainingGaps.length ? `, training gap: ${d.trainingGaps.join(', ')}` : ''}`"
              @click="emit('pick', d.date)"
            >
              <span class="text-sm font-bold text-gray-900">{{ dayNum(d.date) }}</span>
              <span class="rounded-full border bg-white px-2 py-0.5 text-xs font-bold" :class="STATUS_STYLE[d.status].chip">{{ statusText(d) }}</span>
              <span class="text-xs text-gray-700">{{ offText(d) }}</span>
              <span v-if="d.trainingGaps.length" class="rounded border px-1.5 text-[11px] font-bold" :class="CAUSE_STYLE.training.chip">Training gap · {{ d.trainingGaps.join(', ') }}</span>
            </button>
            <div v-else aria-hidden="true"></div>
          </template>
        </div>
      </div>
    </div>

    <!-- …a list on a phone. -->
    <ul class="mt-3 space-y-1.5 sm:hidden">
      <template v-for="w in weeks" :key="`list-${w.monday}`">
        <li class="pt-2 text-xs font-bold uppercase tracking-wide text-gray-600">Week of {{ dayShort(w.monday).replace(/^\w+, /, '') }}</li>
        <li v-for="d in w.cells.filter(Boolean) as OutlookDay[]" :key="d.date">
          <button
            type="button"
            class="flex min-h-[44px] w-full items-center gap-3 rounded-lg border bg-white px-3 py-1.5 text-left"
            :class="d.status === 'usual' ? 'border-gray-200' : STATUS_STYLE[d.status].cell.split(' ')[0]"
            @click="emit('pick', d.date)"
          >
            <span class="w-14 text-sm font-bold text-gray-900">{{ dayNum(d.date) }}</span>
            <span class="flex flex-1 flex-col">
              <span class="text-sm font-bold" :class="STATUS_STYLE[d.status].ink">{{ statusText(d) }}</span>
              <span class="text-xs text-gray-600">{{ offText(d) }}<template v-if="d.trainingGaps.length"> · Training gap: {{ d.trainingGaps.join(', ') }}</template></span>
            </span>
            <span aria-hidden="true" class="text-gray-500">›</span>
          </button>
        </li>
      </template>
    </ul>

    <div class="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-gray-700">
      <span v-for="l in LEGEND" :key="l.status" class="flex items-center gap-1.5"><span class="h-3.5 w-3.5 rounded border" :class="STATUS_STYLE[l.status].cell"></span>{{ l.text }}</span>
      <span class="flex items-center gap-1.5"><span class="rounded border px-1.5 font-bold" :class="CAUSE_STYLE.training.chip">Training gap</span>time off leaves a job short because of who's trained</span>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { OutlookDay } from '~/utils/staffingOutlookTypes'
import { CAUSE_STYLE, LEGEND, STATUS_STYLE, dayNum, dayShort, offText, statusText } from '~/utils/staffingOutlookDisplay'

const props = defineProps<{ days: OutlookDay[] }>()
const emit = defineEmits<{ pick: [date: string] }>()

const NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const isoDow = (ymd: string) => new Date(`${ymd}T12:00:00Z`).getUTCDay() || 7
const mondayOf = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - (isoDow(ymd) - 1))
  return d.toISOString().slice(0, 10)
}

/** Monday to Friday, plus a weekend day only when the team works it. */
const columns = computed(() =>
  [...new Set([1, 2, 3, 4, 5, ...props.days.map((d) => isoDow(d.date))])].sort().map((iso) => ({ iso, label: NAMES[iso]! }))
)
const gridCols = computed(() => ({ gridTemplateColumns: `repeat(${columns.value.length}, minmax(0, 1fr))` }))
const weeks = computed(() => {
  const byWeek = new Map<string, (OutlookDay | null)[]>()
  for (const d of props.days) {
    const monday = mondayOf(d.date)
    if (!byWeek.has(monday)) byWeek.set(monday, columns.value.map(() => null))
    byWeek.get(monday)![columns.value.findIndex((c) => c.iso === isoDow(d.date))] = d
  }
  return [...byWeek].map(([monday, cells]) => ({ monday, cells }))
})
</script>
