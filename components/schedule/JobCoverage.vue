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
      <div v-if="shown?.people.length" class="panel overflow-hidden">
        <div class="flex flex-wrap items-baseline gap-x-3 px-3 py-2.5 sm:px-4">
          <h2 class="flex items-center gap-2 text-base font-semibold text-gray-900"><span class="h-3 w-3 flex-none rounded-sm border border-black/25" :style="{ backgroundColor: shown.color }" />{{ shown.name }}</h2>
          <span class="text-sm text-gray-600">{{ onIt }} {{ onIt === 1 ? 'person' : 'people' }} · {{ hoursOf(shown) }} hours</span>
          <span v-if="shown.shortAt.length" class="text-sm font-semibold text-orange-900">Short {{ shown.shortAt.join('; ') }}</span>
          <span v-if="shown.doubled.length" class="text-sm font-semibold text-red-800">Two people on one: {{ shown.doubled.join('; ') }}</span>
        </div>
        <div class="px-3 pb-1 sm:px-4 lg:pl-[184px]" aria-hidden="true">
          <div class="relative h-4 text-xs leading-4 text-gray-600">
            <span v-for="(h, i) in coverage.hours" :key="h" class="absolute whitespace-nowrap" :style="{ left: pct(i * HOUR) }">{{ h.split(' ')[0] }}<span class="max-lg:hidden">&nbsp;{{ h.split(' ')[1] }}</span></span>
          </div>
        </div>
        <div class="hidden border-t border-gray-200 px-4 py-1 lg:flex lg:items-center">
          <span class="w-[168px] flex-none pr-3 text-sm text-gray-600">People on it</span>
          <div class="relative h-7 min-w-0 flex-1">
            <span
              v-for="(h, i) in shown.hours"
              :key="i"
              class="absolute inset-y-0 flex items-center justify-center rounded-md text-[13px] tabular-nums"
              :class="h.short ? 'bg-orange-100 font-semibold text-orange-900' : 'text-gray-900'"
              :style="{ left: pct(i * HOUR), width: `calc(${pct(HOUR)} - 2px)` }"
            >{{ h.short ? `${h.on} of ${h.need}` : h.on || '' }}</span>
          </div>
        </div>
        <div v-for="l in lines" :key="l.key" class="border-t border-gray-200 px-3 pb-2 sm:px-4 lg:flex lg:items-center lg:py-1">
          <div class="min-w-0 py-1.5 text-sm lg:w-[168px] lg:flex-none lg:py-0 lg:pr-3">
            <span class="font-semibold text-gray-900 lg:block lg:truncate">{{ l.name }}</span>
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
            ><span class="truncate max-lg:hidden" :class="b.to - b.from < HOUR ? 'lg:sr-only' : ''">{{ b.label }}<span v-if="l.station" class="sr-only">, {{ span(b) }}</span></span></span>
            <span v-for="p in l.pauses" :key="`p${p.from}`" class="absolute inset-y-0 rounded bg-gray-300" :style="place(p)" :title="`${p.label || 'Break'}, ${span(p)}`"><span class="sr-only">{{ p.label || 'Break' }}, {{ span(p) }}</span></span>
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
import { clockRange } from '~/utils/clockText'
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

const pct = (slots: number) => `${(slots / (props.coverage.hours.length * HOUR)) * 100}%`
/** 2 px short of its room, so two blocks side by side don't touch. */
const place = (x: Span) => ({ left: pct(x.from - props.coverage.start), width: `calc(${pct(x.to - x.from)} - 2px)` })
/** Two people on one meter is red, as on the old page. */
const paint = (bad: boolean) => {
  const color = bad ? '#DC2626' : shown.value!.color
  return { backgroundColor: color, color: bad ? '#ffffff' : textColorOn(color), borderColor: 'rgba(0, 0, 0, 0.15)' }
}
</script>
