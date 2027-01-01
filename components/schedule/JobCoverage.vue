<!--
  The Schedule page's By job view. All jobs: how many people are on each, hour by hour, orange
  where there are fewer than the Staffing Targets ask for; below 1024 px the hours fold into a
  line that says when the job is short. One job: a line for each person on it (Meter: a line
  for each meter), drawn in % of the day so it never scrolls sideways. This is the old page's
  job dashboard. The counting is utils/jobCoverage.ts.
-->
<template>
  <div>
    <div class="mb-3">
      <!-- A dozen buttons would fill a phone, so there it's one menu. -->
      <select class="field sm:hidden" aria-label="Job" :value="job" @change="emit('job', ($event.target as HTMLSelectElement).value)">
        <option v-for="o in choices" :key="o.id" :value="o.id">{{ o.name }}</option>
      </select>
      <div class="flex flex-wrap gap-2 max-sm:hidden" role="group" aria-label="Job">
        <button
          v-for="o in choices"
          :key="o.id"
          type="button"
          :aria-pressed="job === o.id"
          class="inline-flex min-h-[36px] items-center gap-2 rounded-lg border px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          :class="job === o.id ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-gray-400 bg-white text-gray-800 hover:bg-gray-50'"
          @click="emit('job', o.id)"
        ><span v-if="o.color" class="h-3 w-3 flex-none rounded-sm border border-black/25" :style="{ backgroundColor: o.color }" />{{ o.name }}</button>
      </div>
    </div>

    <p v-if="targetsError" role="alert" class="form-error mb-3">
      The staffing targets didn't load, so nothing here can say a job is short.
      <button type="button" class="link" @click="emit('retry')">Try again</button>
    </p>

    <!-- One job -->
    <template v-if="job">
      <!-- overflow-clip, not hidden: hidden would stop the hours and the number staying in view as you scroll. -->
      <div v-if="shown?.people.length" class="panel overflow-clip">
        <div class="flex flex-wrap items-baseline gap-x-3 px-3 py-2.5 sm:px-4">
          <h2 class="flex items-center gap-2 text-base font-semibold text-gray-900"><span class="h-3 w-3 flex-none rounded-sm border border-black/25" :style="{ backgroundColor: shown.color }" />{{ shown.name }}</h2>
          <span class="text-sm text-gray-600">{{ onIt }} {{ onIt === 1 ? 'person' : 'people' }} · {{ hoursOf(shown) }} hours</span>
          <span v-if="shown.shortAt.length" class="text-sm font-semibold text-orange-900">Short {{ shown.shortAt.join('; ') }}</span>
          <span v-if="shown.doubled.length" class="text-sm font-semibold text-red-800">Two people on one: {{ shown.doubled.join('; ') }}</span>
        </div>
        <div class="relative" @pointermove="look" @pointerdown="look" @pointerleave="leave">
        <div class="sticky top-0 z-20 bg-white">
          <div class="px-3 pb-1 sm:px-4 lg:pl-[184px]" aria-hidden="true">
            <div class="relative h-4 text-xs leading-4 text-gray-600">
              <span v-for="(h, i) in coverage.hours" :key="h" class="absolute whitespace-nowrap" :style="{ left: pct(i * HOUR) }">{{ h.split(' ')[0] }}<span class="max-lg:hidden">&nbsp;{{ h.split(' ')[1] }}</span></span>
            </div>
          </div>
          <div class="border-y border-gray-200 px-3 py-1 sm:px-4 lg:flex lg:items-center">
            <span class="w-[168px] flex-none pr-3 text-sm text-gray-600 max-lg:hidden">People on it</span>
            <!-- Empty but for where the job is short, until the mouse (or a tap, or the arrow keys) picks 15 minutes. -->
            <div
              ref="track"
              class="relative h-7 min-w-0 flex-1 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              role="slider"
              tabindex="0"
              aria-label="People on it, by time of day"
              :aria-valuemin="0"
              :aria-valuemax="steps - 1"
              :aria-valuenow="at === null ? 0 : at - coverage.start"
              :aria-valuetext="at === null ? 'Arrow keys pick a time' : `${clockText(at * SLOT_MIN)}, ${said}`"
              @keydown="keys"
              @blur="byKeys && (at = null)"
            >
              <span v-for="g in shown.gaps" :key="g.from" class="absolute inset-y-0 flex items-center justify-center overflow-hidden whitespace-nowrap rounded-md bg-orange-100 text-[13px] font-semibold tabular-nums text-orange-900" :style="place(g)"><span :class="g.to - g.from < 2 ? 'hidden' : g.to - g.from < 2 * HOUR ? 'max-lg:hidden' : ''">{{ g.on }} of {{ g.need }}</span></span>
              <span v-if="!shown.gaps.length && at === null" class="absolute inset-0 flex items-center text-[13px] text-gray-600 max-lg:hidden">Move over the schedule for the number at any time</span>
              <span v-if="at !== null" class="pointer-events-none absolute inset-y-0 z-10 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[13px] tabular-nums text-white shadow" :class="isShort ? 'bg-orange-800' : 'bg-gray-900'" :style="{ left: `clamp(${CHIP_HALF}px, ${pct(at - coverage.start + 0.5)}, calc(100% - ${CHIP_HALF}px))` }"><span>{{ clockText(at * SLOT_MIN) }}</span><strong>{{ said }}</strong></span>
            </div>
          </div>
        </div>
        <!-- The 15 minutes picked, all the way down. -->
        <div v-if="at !== null" class="pointer-events-none absolute inset-y-0 left-3 right-3 z-10 sm:left-4 sm:right-4 lg:left-[184px]" aria-hidden="true">
          <div class="absolute inset-y-0 border-x border-blue-700/50 bg-blue-600/15" :style="{ left: pct(at - coverage.start), width: pct(1) }" />
        </div>
        <div v-for="(l, i) in lines" :key="l.key" class="border-gray-200 px-3 pb-2 sm:px-4 lg:flex lg:items-center lg:py-1" :class="i ? 'border-t' : ''">
          <div class="min-w-0 py-1.5 text-sm lg:w-[168px] lg:flex-none lg:py-0 lg:pr-3">
            <span class="font-semibold lg:block lg:truncate" :class="at !== null && !on(l) ? 'text-gray-500' : 'text-gray-900'">{{ l.name }}</span>
            <!-- The blocks are too narrow for words on a phone. -->
            <span class="ml-2 text-gray-600 lg:hidden">{{ l.when }}</span>
          </div>
          <div class="relative h-9 min-w-0 flex-1 rounded bg-gray-50" :class="l.blocks.length ? '' : 'max-lg:hidden'">
            <span
              v-for="b in l.blocks"
              :key="`b${b.from}`"
              class="absolute inset-y-0 flex items-center overflow-hidden whitespace-nowrap rounded-md border px-1 text-xs font-semibold sm:px-2 sm:text-[13px]"
              :style="{ ...place(b), ...paint(b.bad) }"
              :title="b.bad || l.station ? `${b.label}, ${span(b)}` : b.label"
            ><span class="truncate max-lg:hidden" :class="b.to - b.from < HOUR ? 'lg:sr-only' : ''">{{ l.station ? b.label : timesIn(b) }}<span v-if="l.station" class="sr-only">, {{ span(b) }}</span></span></span>
            <span v-for="p in l.pauses" :key="`p${p.from}`" class="absolute inset-y-0 rounded bg-gray-300" :style="place(p)" :title="`${p.label || 'Break'}, ${span(p)}`"><span class="sr-only">{{ p.label || 'Break' }}, {{ span(p) }}</span></span>
          </div>
        </div>
        </div>
      </div>
      <p v-else class="panel px-4 py-8 text-center text-sm text-gray-600">
        Nobody is on {{ choices.find((o) => o.id === job)?.name ?? 'this job' }} this day.<template v-if="shown?.shortAt.length"> Short {{ shown.shortAt.join('; ') }}.</template>
      </p>
    </template>

    <!-- All jobs -->
    <template v-else>
      <p v-if="!targetsError && !viewOnly" class="mb-3 text-sm" :class="shortJobs ? 'text-gray-700' : 'text-gray-600'">
        <strong v-if="shortJobs" class="text-orange-900">{{ shortJobs === 1 ? '1 job is' : `${shortJobs} jobs are` }} short at some point.</strong>
        <template v-else-if="hasTargets">Every job has the people its staffing targets ask for.</template>
        <template v-else>No staffing targets are set, so these are just the people on each job.</template>
        <span v-if="shortJobs" class="max-lg:hidden"> Orange: people on the job, of the people your staffing targets ask for.</span>
      </p>
      <div v-if="coverage.rows.length" class="panel overflow-hidden" :style="{ '--hours': `minmax(0, 2.4fr) repeat(${coverage.hours.length}, minmax(0, 1fr)) 6.5rem` }">
        <div class="hidden border-b border-gray-200 bg-gray-50 px-3 py-2 text-[13px] font-semibold text-gray-600 lg:grid lg:[grid-template-columns:var(--hours)]" aria-hidden="true">
          <span>Job</span><span v-for="h in coverage.hours" :key="h" class="text-center">{{ h }}</span><span class="text-right">Hours</span>
        </div>
        <div
          v-for="r in coverage.rows"
          :key="r.id"
          class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-gray-200 px-3 py-1 last:border-b-0 lg:gap-x-0 lg:[grid-template-columns:var(--hours)]"
        >
          <button type="button" class="link min-w-0 gap-2 text-left" @click="emit('job', r.id)">
            <span class="h-3 w-3 flex-none rounded-sm border border-black/25" :style="{ backgroundColor: r.color }" />
            <span class="min-w-0 break-words text-sm">{{ r.name }}</span>
          </button>
          <span
            v-for="(h, i) in r.hours"
            :key="i"
            class="mx-0.5 hidden rounded-md py-1 text-center text-[13px] tabular-nums lg:block"
            :class="h.short ? 'bg-orange-100 font-semibold text-orange-900' : 'text-gray-900'"
          >{{ h.short ? `${h.on} of ${h.need}` : h.on || '' }}</span>
          <span class="text-right text-sm tabular-nums text-gray-700">{{ hoursOf(r) }}<span class="lg:hidden"> hours</span></span>
          <span v-if="!viewOnly" class="col-span-2 pb-2 text-[13px] lg:hidden" :class="r.shortAt.length ? 'text-orange-900' : 'text-gray-600'">{{ r.shortAt.length ? `Short ${r.shortAt.join('; ')}` : r.hours.some((h) => h.need) ? 'Covered' : 'No target' }}</span>
          <span v-if="r.doubled.length" class="col-span-full pb-2 text-[13px] text-red-800">Two people on one: {{ r.doubled.join('; ') }}</span>
        </div>
      </div>
      <p v-else class="panel px-4 py-8 text-center text-sm text-gray-600">Nobody has a job on this day yet.</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { JobCoverage, JobRow } from '~/utils/jobCoverage'
import { clockRange, clockText } from '~/utils/clockText'
import { textColorOn } from '~/utils/textColor'

/** 15-minute slots of the day, [from, to). */
interface Span { from: number; to: number }

const props = defineProps<{
  coverage: JobCoverage
  /** The job being looked at; '' is all of them. */
  job: string
  /** Job id → hours on this day's schedule, as the page already counts them. */
  hours: Record<string, number>
  /** Job id → its daily Target Hours from Team Setup, where one is set. */
  targetHours: Record<string, number>
  /** Someone's breaks and lunch that day. */
  pausesOf: (employeeId: string) => (Span & { label: string })[]
  targetsError: boolean
  /** Staffing Targets aren't theirs to see, so nothing is said about them. */
  viewOnly: boolean
}>()
const emit = defineEmits<{ retry: []; job: [id: string] }>()

const SLOT_MIN = 15
/** An hour, in slots. */
const HOUR = 4
const choices = computed(() => [{ id: '', name: 'All jobs', color: '' }, ...props.coverage.jobs])
const shortJobs = computed(() => props.coverage.rows.filter((r) => r.shortAt.length).length)
const hasTargets = computed(() => props.coverage.rows.some((r) => r.hours.some((h) => h.need)))
const hoursOf = (r: JobRow) => `${props.hours[r.id] ?? 0}${props.targetHours[r.id] ? ` of ${props.targetHours[r.id]}` : ''}`

const shown = computed(() => props.coverage.rows.find((r) => r.id === props.job) ?? null)
const onIt = computed(() => new Set(shown.value?.people.map((p) => p.id)).size)
const span = (x: Span) => clockRange(x.from * SLOT_MIN, x.to * SLOT_MIN)
const lines = computed(() => {
  const r = shown.value
  if (!r) return []
  if (r.stations.length) return r.stations.map((s) => {
    const blocks = s.blocks.map((b) => ({ ...b, label: b.names.join(' and '), bad: b.names.length > 1 && s.name !== r.name }))
    return { key: s.name, name: s.name, station: true, pauses: [], blocks, when: joined(blocks).map((b) => `${b.label}, ${span(b)}`).join('; ') || 'Nobody' }
  })
  const people = [...new Map(r.people.map((p) => [p.id, p.name]))].sort((a, b) => a[1].localeCompare(b[1]))
  return people.map(([id, name]) => {
    const blocks = r.people.filter((p) => p.id === id).map((b) => ({ from: b.from, to: b.to, label: span(b), bad: false }))
    return { key: id, name, station: false, pauses: props.pausesOf(id), blocks, when: joined(blocks.map((b) => ({ ...b, label: '' }))).map(span).join('; ') }
  })
})
/** Blocks with only a break or half-hour lunch between them, said as one. */
const A_LUNCH = 2
const joined = <T extends Span & { label: string }>(blocks: T[]): T[] => blocks.reduce<T[]>((out, b) => {
  const last = out[out.length - 1]
  if (last?.label === b.label && b.from - last.to <= A_LUNCH) last.to = b.to
  else out.push({ ...b })
  return out
}, [])

// ---- One 15 minutes, all the way down ------------------------------------------------------------
const at = ref<number | null>(null)
/** Picked with the arrow keys: leaving the row puts it away. A tap moves the focus too, after it has picked. */
let byKeys = false
const track = ref<HTMLElement | null>(null)
const steps = computed(() => props.coverage.hours.length * HOUR)
/** Half the widest number ("12:45 PM 10 of 12, break time"), so it stays inside at both ends. */
const CHIP_HALF = 90
/** A mouse picks where it is; a finger where it taps, and dragging it still scrolls the page. */
const look = (e: PointerEvent) => {
  if (e.type === 'pointermove' && e.pointerType !== 'mouse') return
  const box = track.value?.getBoundingClientRect()
  if (!box) return
  const step = Math.floor(((e.clientX - box.left) / box.width) * steps.value)
  byKeys = false
  const slot = step < 0 || step >= steps.value ? null : props.coverage.start + step
  // A second tap in the same place puts it away.
  at.value = e.pointerType !== 'mouse' && slot === at.value ? null : slot
}
const leave = (e: PointerEvent) => { if (e.pointerType === 'mouse') at.value = null }
const keys = (e: KeyboardEvent) => {
  const first = props.coverage.start, last = first + steps.value - 1, now = at.value
  const to = { ArrowRight: now === null ? first : Math.min(last, now + 1), ArrowLeft: now === null ? last : Math.max(first, now - 1), Home: first, End: last, Escape: null }[e.key]
  if (to === undefined) return
  e.preventDefault()
  byKeys = true
  at.value = to
}
watch(() => props.job, () => { at.value = null })
const slot = computed(() => (at.value === null ? null : shown.value?.slots[at.value] ?? null))
const isShort = computed(() => !!slot.value?.judged && slot.value.on < slot.value.need)
const said = computed(() => {
  const x = slot.value
  if (!x) return ''
  if (!x.need) return `${x.on} ${x.on === 1 ? 'person' : 'people'}`
  return `${x.on} of ${x.need}${!x.judged && x.on < x.need ? ', break time' : ''}`
})
/** Working on it in the 15 minutes picked. */
const on = (l: { blocks: Span[] }) => l.blocks.some((b) => b.from <= at.value! && at.value! < b.to)

const pct = (slots: number) => `${(slots / (props.coverage.hours.length * HOUR)) * 100}%`
/** 2 px short of its room, so two blocks side by side don't touch. */
const place = (x: Span) => ({ left: pct(x.from - props.coverage.start), width: `calc(${pct(x.to - x.from)} - 2px)` })
/** Up to an hour and a quarter there's no room for AM and PM; the hours above say which. */
const timesIn = (x: Span) => (x.to - x.from <= HOUR + 1 ? span(x).replace(/ [AP]M/g, '') : span(x))
/** Two people on one meter is red, as on the old page. */
const paint = (bad: boolean) => {
  const color = bad ? '#DC2626' : shown.value!.color
  return { backgroundColor: color, color: bad ? '#ffffff' : textColorOn(color), borderColor: 'rgba(0, 0, 0, 0.15)' }
}
</script>
