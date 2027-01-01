<!--
  The new Schedule page's By job view: each job's people hour by hour, orange where there are
  fewer than the Staffing Targets ask for. Press a job for who's on it and when. One table for
  every width: below 1024 px the hours fold into a line that says when the job is short.
  The counting is utils/jobCoverage.ts.
-->
<template>
  <div>
    <p v-if="targetsError" role="alert" class="form-error mb-3">
      The staffing targets didn't load, so nothing here can say a job is short.
      <button type="button" class="link" @click="emit('retry')">Try again</button>
    </p>
    <p v-else class="mb-3 text-sm" :class="shortJobs ? 'text-gray-700' : 'text-gray-600'">
      <strong v-if="shortJobs" class="text-orange-900">{{ shortJobs === 1 ? '1 job is' : `${shortJobs} jobs are` }} short at some point.</strong>
      <template v-else-if="hasTargets">Every job has the people its staffing targets ask for.</template>
      <template v-else>No staffing targets are set, so these are just the people on each job.</template>
      <span v-if="shortJobs" class="max-lg:hidden"> Orange: people on the job, of the people your staffing targets ask for.</span>
    </p>

    <div v-if="coverage.rows.length" class="panel overflow-hidden" :style="{ '--hours': `minmax(0, 2.4fr) repeat(${coverage.hours.length}, minmax(0, 1fr)) 4rem` }">
      <div class="hidden border-b border-gray-200 bg-gray-50 px-3 py-2 text-[13px] font-semibold text-gray-600 lg:grid lg:[grid-template-columns:var(--hours)]" aria-hidden="true">
        <span>Job</span><span v-for="h in coverage.hours" :key="h" class="text-center">{{ h }}</span><span class="text-right">Hours</span>
      </div>
      <div
        v-for="r in coverage.rows"
        :key="r.id"
        class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-gray-200 px-3 py-1 last:border-b-0 lg:gap-x-0 lg:[grid-template-columns:var(--hours)]"
      >
        <button type="button" class="link min-w-0 gap-2 text-left" @click="openId = r.id">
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
        <span class="col-span-2 pb-2 text-[13px] lg:hidden" :class="r.shortAt.length ? 'text-orange-900' : 'text-gray-600'">{{ r.shortAt.length ? `Short ${r.shortAt.join('; ')}` : r.hours.some((h) => h.need) ? 'Covered' : 'No target' }}</span>
        <span v-if="r.doubled.length" class="col-span-full pb-2 text-[13px] text-red-800">Two people on one: {{ r.doubled.join('; ') }}</span>
      </div>
    </div>
    <p v-else class="panel px-4 py-8 text-center text-sm text-gray-600">Nobody has a job on this day yet.</p>

    <UiModal v-if="shown" :title="shown.name" size="lg" close-on-backdrop @close="openId = ''">
      <p v-if="shown.shortAt.length" class="mb-3 text-sm text-orange-900">Short {{ shown.shortAt.join('; ') }}.</p>
      <p v-if="!people.length" class="text-sm text-gray-600">Nobody is on it this day.</p>
      <ul v-else class="divide-y divide-gray-200 border-y border-gray-200 text-sm">
        <li v-for="p in people" :key="p.id" class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2">
          <span class="font-medium text-gray-900">{{ p.name }}</span>
          <span class="text-gray-700"><span v-for="t in p.times" :key="t" class="block">{{ t }}</span></span>
        </li>
      </ul>
      <template #footer><button type="button" data-autofocus class="btn-line" @click="openId = ''">Close</button></template>
    </UiModal>
  </div>
</template>

<script setup lang="ts">
import type { JobCoverage, JobRow } from '~/utils/jobCoverage'
import { clockRange } from '~/utils/clockText'

const props = defineProps<{
  coverage: JobCoverage
  /** Job id → hours on this day's schedule, as the page already counts them. */
  hours: Record<string, number>
  targetsError: boolean
}>()
const emit = defineEmits<{ retry: [] }>()

const SLOT_MIN = 15
const shortJobs = computed(() => props.coverage.rows.filter((r) => r.shortAt.length).length)
const hasTargets = computed(() => props.coverage.rows.some((r) => r.hours.some((h) => h.need)))
const hoursOf = (r: JobRow) => props.hours[r.id] ?? 0

const openId = ref('')
const shown = computed(() => props.coverage.rows.find((r) => r.id === openId.value) ?? null)
const people = computed(() => {
  const out = new Map<string, { id: string; name: string; times: string[] }>()
  for (const p of shown.value?.people ?? []) {
    if (!out.has(p.id)) out.set(p.id, { id: p.id, name: p.name, times: [] })
    out.get(p.id)!.times.push(`${p.job === shown.value!.name ? '' : `${p.job}, `}${clockRange(p.from * SLOT_MIN, p.to * SLOT_MIN)}`)
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name))
})
</script>
