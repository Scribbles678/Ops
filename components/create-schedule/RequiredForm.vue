<!--
  One person's required assignment. Most are a job before lunch and a job after, so that's
  the form; "Use other times" opens any blocks. What it refuses: utils/requiredAssignments.ts.
-->
<template>
  <form ref="form" novalidate class="rounded-lg border border-blue-600 bg-white p-4" @submit.prevent="save">
    <h3 v-if="pref" ref="heading" tabindex="-1" class="text-[15px] font-semibold text-gray-900 focus:outline-none">{{ who }}</h3>
    <label v-else class="block">
      <span class="field-label">Person</span>
      <select id="required-person" v-model="personId" class="field">
        <option value="">Pick a person</option>
        <option v-for="e in people" :key="e.id" :value="e.id" :disabled="taken.has(e.id)">{{ e.first_name }} {{ e.last_name }}{{ taken.has(e.id) ? ' (already has one)' : '' }}</option>
      </select>
    </label>
    <template v-if="person">
      <p v-if="shift" class="mt-1 text-[13px] text-gray-600">Works {{ clockRange(at(shift.start_time), at(shift.end_time)) }}.</p>
      <div v-if="!custom" class="mt-3 grid gap-3 sm:grid-cols-2">
        <label v-for="(p, i) in parts" :key="p.name" class="block">
          <span class="field-label">{{ p.name }}, {{ clockRange(at(p.start), at(p.end)) }}</span>
          <select :id="`required-part-${i}`" v-model="partJobs[i]" class="field">
            <option value="">Builder decides</option>
            <option v-for="j in jobsFor(partJobs[i])" :key="j.id" :value="j.id">{{ j.name }}</option>
          </select>
        </label>
      </div>
      <div v-else class="mt-3 space-y-3">
        <fieldset v-for="(b, i) in blocks" :key="i" class="grid grid-cols-2 items-end gap-2 sm:grid-cols-[8rem_8rem_minmax(0,1fr)_auto]">
          <legend class="sr-only">Time block {{ i + 1 }}</legend>
          <label class="block min-w-0"><span class="field-label">From</span><input v-model="b.start_time" type="time" step="900" class="field" /></label>
          <label class="block min-w-0"><span class="field-label">To</span><input v-model="b.end_time" type="time" step="900" class="field" /></label>
          <label class="col-span-2 block min-w-0 sm:col-span-1"><span class="field-label">Job</span>
            <select v-model="b.job_function_id" class="field"><option value="">Pick a job</option><option v-for="j in jobsFor(b.job_function_id)" :key="j.id" :value="j.id">{{ j.name }}</option></select>
          </label>
          <button v-if="blocks.length > 1" type="button" class="link col-span-2 text-sm sm:col-span-1 sm:pb-2" @click="blocks.splice(i, 1)">Remove</button>
        </fieldset>
        <button type="button" class="link text-sm" @click="blocks.push(blank())">Add another time</button>
      </div>
      <p class="mt-2 flex flex-wrap items-center gap-x-3 text-[13px] text-gray-600">
        <span v-if="trained">Only jobs {{ person.first_name }} is trained for.</span>
        <button v-if="!custom" type="button" class="link text-[13px]" @click="toTimes">Use other times</button>
      </p>
    </template>
    <p v-if="error" role="alert" class="form-error mt-3">{{ error }}</p>
    <div class="mt-3 flex flex-wrap items-center gap-2">
      <button type="submit" class="btn-main" :disabled="saving">{{ saving ? 'Saving…' : pref ? 'Save' : 'Add' }}</button>
      <button type="button" class="btn-line" :disabled="saving" @click="emit('cancel')">Cancel</button>
      <button v-if="pref" type="button" class="link ml-auto text-sm text-red-700" :disabled="saving" @click="emit('remove')">Remove</button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { clockRange } from '~/utils/clockText'
import { isBlankBlock, requiredAssignmentProblem, shiftParts, type RequiredBlock } from '~/utils/requiredAssignments'
import { isTrainedFor } from '~/utils/scheduleEngineV2/prepare'

const props = defineProps<{
  /** The one being changed; none when adding. */
  pref?: any
  /** Its blocks, with an older before/after-lunch row already turned into times. */
  now: RequiredBlock[]
  people: any[]
  taken: Set<string>
  shifts: any[]
  jobFunctions: any[]
  /** null when it couldn't be read: every job is offered, and the server still refuses. */
  training: { employee_id: string; job_function_id: string }[] | null
  send: (employeeId: string, blocks: RequiredBlock[]) => Promise<string>
}>()
const emit = defineEmits<{ cancel: []; remove: [] }>()

const personId = ref<string>(props.pref?.employee_id ?? '')
const person = computed(() => (props.pref ? props.pref.employee : null) ?? props.people.find((e) => e.id === personId.value) ?? null)
const who = computed(() => (person.value ? `${person.value.first_name} ${person.value.last_name}` : ''))
const shift = computed(() => props.shifts.find((s) => s.id === person.value?.shift_id) ?? null)
const parts = computed(() => shiftParts(shift.value))
const at = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

const trained = computed(() => props.training?.filter((r) => r.employee_id === personId.value).map((r) => r.job_function_id) ?? null)
const active = computed(() => props.jobFunctions.filter((j) => j.is_active !== false).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))
/** The jobs they can do, and the one already chosen, so an old choice stays visible. */
const jobsFor = (chosen?: string) => active.value.filter((j) => j.id === chosen || !trained.value || isTrainedFor(trained.value, j, props.jobFunctions))

const blank = () => ({ start_time: '', end_time: '', job_function_id: '' })
const same = (b: RequiredBlock, p: { start: string; end: string }) => b.start_time.slice(0, 5) === p.start && b.end_time.slice(0, 5) === p.end
const blocks = ref<RequiredBlock[]>(props.now.map((b) => ({ start_time: b.start_time.slice(0, 5), end_time: b.end_time.slice(0, 5), job_function_id: b.job_function_id })))
const partJobs = ref<string[]>(parts.value.map((p) => props.now.find((b) => same(b, p))?.job_function_id ?? ''))
const custom = ref(!parts.value.length || props.now.some((b) => !parts.value.some((p) => same(b, p))))
watch(personId, () => {
  partJobs.value = parts.value.map(() => '')
  blocks.value = [blank()]
  custom.value = !parts.value.length
  error.value = ''
})
const fromParts = () => parts.value.flatMap((p, i) => (partJobs.value[i] ? [{ start_time: p.start, end_time: p.end, job_function_id: partJobs.value[i]! }] : []))
const toTimes = () => {
  const chosen = fromParts()
  blocks.value = chosen.length ? chosen : [blank()]
  custom.value = true
}

const saving = ref(false)
const error = ref('')
const save = async () => {
  if (saving.value) return
  if (!person.value) { error.value = 'Pick a person.'; return }
  const chosen = custom.value ? blocks.value : fromParts()
  if (!custom.value && !chosen.length) { error.value = 'Pick at least one job.'; return }
  // The server asks the same question; asking here first answers without a trip.
  error.value = requiredAssignmentProblem({ who: who.value, blocks: chosen, shift: shift.value, trainedIds: trained.value, jobFunctions: props.jobFunctions }) ?? ''
  if (error.value) return
  saving.value = true
  error.value = await props.send(personId.value, chosen.filter((b) => !isBlankBlock(b)).sort((a, b) => (a.start_time < b.start_time ? -1 : 1)))
  saving.value = false
}
const heading = ref<HTMLElement | null>(null)
const form = ref<HTMLElement | null>(null)
onMounted(() => {
  (heading.value ?? document.getElementById('required-person'))?.focus({ preventScroll: true })
  // All of it, Save included: the person may be far down the list.
  form.value?.scrollIntoView({ block: 'nearest' })
})
</script>
