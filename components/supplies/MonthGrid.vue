<!--
  One month of a Supplies calendar (docs/SUPPLIES.md): the month and its arrows, the
  legend, a Monday–Sunday grid (days the site doesn't work shaded, today marked) and the
  details window an entry opens. The entries come in ready-made (utils/supplyCalendarEvents.ts);
  the parent fetches the month when `go` asks for another. Used by the Calendar tab and by
  the Team Leads' "What's coming in".
-->
<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 :id="titleId" class="text-lg font-semibold text-gray-900">{{ heading ?? monthLabel(month) }}</h2>
      <div class="flex items-center gap-2">
        <button type="button" aria-label="Previous month" :disabled="busy" class="min-h-[2.5rem] rounded border border-gray-300 bg-white px-3 text-sm hover:bg-gray-50 disabled:opacity-50" @click="emit('go', shifted(-1))">←</button>
        <button type="button" aria-label="Next month" :disabled="busy" class="min-h-[2.5rem] rounded border border-gray-300 bg-white px-3 text-sm hover:bg-gray-50 disabled:opacity-50" @click="emit('go', shifted(1))">→</button>
        <button type="button" :disabled="busy || month === today.slice(0, 7)" class="min-h-[2.5rem] rounded border border-gray-300 bg-white px-3 text-sm hover:bg-gray-50 disabled:opacity-50" @click="emit('go', today.slice(0, 7))">Today</button>
      </div>
    </div>

    <slot name="before" />

    <ul class="flex flex-wrap gap-x-4 gap-y-2 text-xs text-gray-700" aria-label="What the colors mean">
      <li v-for="k in legend" :key="k" class="flex items-center gap-1.5"><span class="inline-block h-3 w-3 rounded-sm border" :class="LEGEND[k].cls"></span>{{ LEGEND[k].label }}</li>
    </ul>

    <div class="overflow-x-auto rounded-lg bg-white shadow" :class="busy ? 'opacity-60' : ''">
      <div class="min-w-[52rem]">
        <div class="grid grid-cols-7 border-b border-gray-200 bg-gray-50 text-center text-xs font-medium text-gray-600">
          <div v-for="(d, i) in DOW" :key="d" class="px-2 py-2" :class="i < 6 ? 'border-r border-gray-200' : ''">{{ d }}</div>
        </div>
        <div class="grid grid-cols-7">
          <div
            v-for="(day, i) in days"
            :key="day.date"
            class="flex min-h-[8.25rem] flex-col gap-1 border-b border-gray-200 p-1.5"
            :class="[
              i % 7 < 6 ? 'border-r' : '',
              day.date === today ? 'bg-blue-50' : !day.working || !day.inMonth ? 'bg-gray-50' : '',
            ]"
          >
            <span class="text-xs" :class="day.date === today ? 'font-bold text-blue-700' : day.inMonth ? 'text-gray-700' : 'text-gray-500'">
              {{ day.label }}<template v-if="day.date === today"> · Today</template>
            </span>
            <button
              v-for="e in day.events"
              :key="e.key"
              type="button"
              class="flex w-full gap-1 rounded px-1.5 py-0.5 text-left text-[11px] leading-snug focus:outline-none focus:ring-2 focus:ring-blue-500"
              :class="[TONE[e.tone], e.dashed ? 'border-dashed' : '']"
              @click="detail = e"
            >
              <svg aria-hidden="true" width="12" height="12" class="mt-px flex-none" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" :d="ICON[e.icon]" /></svg>
              <span class="min-w-0"><span class="block font-semibold">{{ e.title }}</span><span class="block truncate">{{ e.detail }}</span></span>
            </button>
          </div>
        </div>
      </div>
    </div>
    <p v-if="note" class="text-xs text-gray-600">{{ note }}</p>

    <!-- Details of one entry -->
    <UiModal v-if="detail" :title="detail.dialogTitle" close-on-backdrop @close="detail = null">
      <div class="text-sm text-gray-700">
        <p v-if="detail.status" class="mb-3 font-medium" :class="detail.statusCls">{{ detail.status }}</p>
        <dl v-if="detail.facts.length" class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <template v-for="f in detail.facts" :key="f[0]">
            <dt class="text-gray-600">{{ f[0] }}</dt>
            <dd>{{ f[1] }}</dd>
          </template>
        </dl>
        <ul v-if="detail.lines.length" class="mt-3 max-h-48 space-y-0.5 overflow-y-auto rounded-md bg-gray-50 px-3 py-2">
          <li v-for="(l, i) in detail.lines" :key="i">{{ l }}</li>
        </ul>
        <p v-if="detail.note" class="mt-3 rounded-md bg-gray-50 px-3 py-2"><span class="font-semibold">{{ detail.note[0] }}</span> {{ detail.note[1] }}</p>
        <a v-if="detail.href" :href="detail.href" target="_blank" rel="noopener noreferrer" class="mt-3 inline-block text-blue-600 hover:text-blue-800">Product page ↗</a>
      </div>
      <template #footer>
        <NuxtLink v-if="detail.link" :to="detail.link[1]" class="mr-auto text-sm font-medium text-blue-600 hover:text-blue-800" @click="detail = null">{{ detail.link[0] }} →</NuxtLink>
        <button type="button" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="detail = null">Close</button>
      </template>
    </UiModal>
  </div>
</template>

<script setup lang="ts">
import { addDaysISO, isSupplyWorkingDay } from '~/utils/supplyMath'
import { TONE, ICON, LEGEND, monthLabel, type CalEvent, type LegendKey } from '~/utils/supplyCalendarEvents'

const props = defineProps<{
  titleId: string
  /** 'YYYY-MM' */
  month: string
  today: string
  grid: { start: string; end: string }
  workDays: number[]
  events: CalEvent[]
  legend: LegendKey[]
  busy?: boolean
  note?: string
  /** Shown instead of "October 2026". */
  heading?: string
}>()
const emit = defineEmits<{ go: [month: string] }>()

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const detail = ref<CalEvent | null>(null)

const shifted = (n: number) => {
  const [y, m] = props.month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}

const days = computed(() => {
  const out = []
  for (let d = props.grid.start; d <= props.grid.end; d = addDaysISO(d, 1)) {
    out.push({
      date: d,
      inMonth: d.slice(0, 7) === props.month,
      working: isSupplyWorkingDay(d, props.workDays),
      label: d.endsWith('-01') || d === props.grid.start
        ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
        : String(Number(d.slice(8))),
      events: props.events.filter((e) => e.date === d),
    })
  }
  return out
})
</script>
