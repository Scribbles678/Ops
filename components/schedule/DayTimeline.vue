<!--
  The new Schedule page's people: a card for each shift, a line for each person, their jobs as
  blocks along the day. Drawn in % of the shift, so it fits any width and never scrolls
  sideways; below 1024 px the name sits above its line. Two looks (each person picks): bright
  job colors, or soft ones with a stripe of the job's color.

  It only draws and says what was pressed. ShiftGroupedSchedule works out the lines and owns
  the window a block opens, for this view and the old grid alike.
-->
<template>
  <div class="space-y-4">
    <section v-for="s in sections" :key="s.shift.id" class="panel overflow-hidden">
      <div class="flex flex-wrap items-center gap-x-3 px-3 sm:px-4">
        <button
          type="button"
          class="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          :aria-expanded="s.open"
          @click="emit('toggle', s.shift)"
        >
          <svg class="h-4 w-4 flex-none text-gray-600" :class="s.open ? 'rotate-90' : ''" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          <span class="min-w-0"><h2 class="inline text-base font-semibold text-gray-900">{{ s.shift.name }}</h2> <span class="text-sm text-gray-600">{{ hoursText(s) }} · {{ s.note }}</span></span>
        </button>
        <span v-if="s.attendance" class="text-sm text-gray-700">{{ s.attendance }}</span>
        <button v-if="canTakeAttendance && s.rows.length" type="button" class="btn-line max-sm:mb-2" @click="emit('takeAttendance', s.shift)">{{ s.attendance ? 'Attendance' : 'Take attendance' }}</button>
      </div>

      <template v-if="s.open && s.rows.length">
        <div class="px-3 pb-1 sm:px-4 lg:pl-[184px]" aria-hidden="true">
          <div class="relative h-4 text-xs leading-4 text-gray-600">
            <span v-for="h in s.hours" :key="h.at" class="absolute whitespace-nowrap" :style="{ left: pct(h.at, s) }">{{ h.hour }}<span class="max-lg:hidden">&nbsp;{{ h.half }}</span></span>
          </div>
        </div>
        <div v-for="r in s.rows" :key="r.person.id" class="border-t border-gray-200 px-3 pb-2 sm:px-4 lg:flex lg:items-center lg:py-1">
          <button type="button" class="link !my-0 block min-w-0 truncate text-left text-sm font-semibold max-lg:!min-h-[36px] max-lg:w-full lg:w-[168px] lg:flex-none lg:pr-3" @click="picked = { person: r.person, section: s, row: r }">{{ r.person.last_name }}, {{ r.person.first_name }}</button>
          <div class="relative h-11 min-w-0 flex-1 sm:h-9">
            <span v-for="p in s.pauses" :key="p.from" class="absolute inset-y-0 flex items-center justify-center overflow-hidden rounded bg-gray-200 text-xs text-gray-700" :style="place(p, s)"><span :class="p.label ? 'max-sm:hidden' : 'sr-only'">{{ p.label || 'Break' }}</span></span>
            <button
              v-for="g in r.empty"
              :key="`e${g.from}`"
              type="button"
              class="absolute inset-y-0 rounded-md border border-dashed border-gray-300 bg-white hover:border-blue-600 hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              :style="place(g, s)"
              :aria-label="`${r.person.first_name} ${r.person.last_name}: no job ${clock(s.start + g.from * 15)} to ${clock(s.start + g.to * 15)}. Add one`"
              @click="addAt($event, r, g, s)"
            />
            <button
              v-for="b in r.jobs"
              :key="`j${b.from}`"
              type="button"
              class="absolute inset-y-0 overflow-hidden whitespace-nowrap rounded-md border px-1 text-left text-xs font-semibold hover:brightness-95 focus:outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 sm:px-2 sm:text-[13px]"
              :class="colors === 'soft' ? 'border-l-4 text-gray-900' : ''"
              :style="{ ...place(b, s), ...paint(b.label) }"
              :aria-label="`${r.person.first_name} ${r.person.last_name}: ${b.label}, ${clock(s.start + b.from * 15)} to ${clock(s.start + b.to * 15)}. Change it`"
              @click="emit('assign', r.person, s.shift, b.from, b.to, true)"
            >{{ b.label }}</button>
            <!-- Over the jobs and see-through: a job that clashes with their time off still shows, and can still be pressed. -->
            <span v-for="a in r.away" :key="`a${a.from}`" class="pointer-events-none absolute inset-y-0 flex items-center overflow-hidden rounded-md border border-dashed border-gray-500 bg-gray-100/80 px-2 text-xs text-gray-800 sm:text-[13px]" :style="place(a, s)"><span class="truncate rounded bg-gray-100 px-1">{{ a.label }}</span></span>
          </div>
        </div>
      </template>
    </section>

    <UiModal v-if="picked" :title="`${picked.person.last_name}, ${picked.person.first_name}`" size="sm" close-on-backdrop @close="picked = null">
      <p class="mb-3 text-sm text-gray-600">{{ picked.section.shift.name }} shift, {{ hoursText(picked.section) }}</p>
      <p v-if="picked.row.leave" class="text-sm text-gray-800">{{ picked.row.leave }}</p>
      <div v-else class="space-y-2">
        <button v-for="a in actions" :key="a.label" type="button" class="block w-full rounded-lg border border-gray-400 bg-white px-3 py-2 text-left hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:bg-gray-50" :disabled="a.off" @click="a.run()">
          <span class="block text-[15px] font-semibold" :class="a.off ? 'text-gray-600' : 'text-gray-900'">{{ a.label }}</span>
          <span class="block text-[13px] text-gray-600">{{ a.note }}</span>
        </button>
      </div>
      <template #footer><button type="button" class="btn-line" @click="picked = null">Close</button></template>
    </UiModal>
    <UiConfirmDialog
      v-if="clearing"
      :title="`Clear ${clearing.first_name}'s day?`"
      message="Every job they have this day is taken away and saved right away, with your other changes."
      confirm-label="Clear the day"
      danger
      @confirm="emit('clear', clearing); clearing = null"
      @cancel="clearing = null"
    />
  </div>
</template>

<script setup lang="ts">
import { clock } from '~/utils/jobCoverage'

/** A stretch of the shift in 15-minute steps from its start, [from, to). */
export interface Stretch { from: number; to: number }
export interface TimelineRow { person: any; jobs: (Stretch & { label: string })[]; empty: Stretch[]; away: (Stretch & { label: string })[]; /** Why nothing can be changed: on leave. */ leave: string }
export interface TimelineSection {
  shift: any
  open: boolean
  note: string
  attendance: string
  /** Minutes of the day. */
  start: number
  end: number
  steps: number
  hours: { at: number; hour: string; half: string }[]
  pauses: (Stretch & { label: string })[]
  rows: TimelineRow[]
}

const props = defineProps<{ sections: TimelineSection[]; colors: 'bright' | 'soft'; colorOf: (job: string) => string; inkOn: (hex: string) => string; canTakeAttendance?: boolean }>()
const emit = defineEmits<{
  toggle: [shift: any]
  takeAttendance: [shift: any]
  /** `existing`: a job was pressed, not an empty stretch. */
  assign: [person: any, shift: any, from: number, to: number, existing: boolean]
  timeOff: [person: any]
  callIn: [person: any]
  swap: [person: any]
  clear: [person: any]
}>()

const pct = (step: number, s: TimelineSection) => `${(step / s.steps) * 100}%`
/** 2 px short of its room, so two blocks side by side don't touch. */
const place = (x: Stretch, s: TimelineSection) => ({ left: pct(x.from, s), width: `calc(${pct(x.to - x.from, s)} - 2px)` })
const hoursText = (s: TimelineSection) => `${clock(s.start)} to ${clock(s.end)}`

/** Each channel mixed towards white (255) or black (0). */
const mix = (hex: string, towards: number, part: number) => {
  const full = /^#[0-9a-f]{6}$/i.test(hex) ? hex : '#9ca3af'
  return '#' + [1, 3, 5].map((i) => { const c = parseInt(full.slice(i, i + 2), 16); return Math.round(c + (towards - c) * part).toString(16).padStart(2, '0') }).join('')
}
const paint = (job: string) => {
  const color = props.colorOf(job)
  return props.colors === 'soft'
    ? { backgroundColor: mix(color, 255, 0.8), borderColor: mix(color, 255, 0.55), borderLeftColor: mix(color, 0, 0.2) }
    : { backgroundColor: color, color: props.inkOn(color), borderColor: 'rgba(0, 0, 0, 0.15)' }
}

const AN_HOUR = 4
/** An hour from where the empty stretch was pressed (its start, from the keyboard), or less when it ends sooner. */
const addAt = (e: MouseEvent, r: TimelineRow, g: Stretch, s: TimelineSection) => {
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const step = e.detail === 0 ? 0 : Math.floor(((e.clientX - box.left) / box.width) * (g.to - g.from))
  const from = Math.max(g.from, Math.min(g.to - 1, g.from + step))
  emit('assign', r.person, s.shift, from, Math.min(from + AN_HOUR, g.to), false)
}

const picked = ref<{ person: any; section: TimelineSection; row: TimelineRow } | null>(null)
const clearing = ref<any>(null)
const actions = computed(() => {
  const at = picked.value
  if (!at) return []
  const then = (run: () => void) => () => { picked.value = null; run() }
  const empty = !at.row.jobs.length
  return [
    { label: 'Time off', note: 'All day or part of it', off: false, run: then(() => emit('timeOff', at.person)) },
    { label: 'Called in', note: 'Off all day, unplanned', off: false, run: then(() => emit('callIn', at.person)) },
    { label: 'Swap shift', note: 'Work another shift this day', off: false, run: then(() => emit('swap', at.person)) },
    { label: 'Clear the day', note: empty ? 'They have no jobs this day' : 'Take away every job', off: empty, run: then(() => { clearing.value = at.person }) },
  ]
})
</script>
