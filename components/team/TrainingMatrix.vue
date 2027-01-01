<!-- Team Setup › Training Matrix: every job, hour by hour. Side by side from 1024 px; below it the hours wrap under the job. -->
<template>
  <section aria-labelledby="matrix-title" :style="{ '--hours': hours.length }">
    <h2 id="matrix-title" class="flex items-center gap-1 text-base font-semibold text-gray-900">Training Matrix <UiHelpButton title="Training Matrix" :how="HELP" /></h2>
    <p class="mb-3 text-[13px] text-gray-600">Trained people on shift, each hour.</p>

    <UiLoadState v-if="loading || loadError" :state="loadError ? 'error' : 'loading'" :message="loadError" @retry="load" />
    <p v-else-if="!hours.length" class="panel px-4 py-6 text-center text-sm text-gray-600">No shifts yet, so there are no hours to show. Add one under Shifts.</p>

    <template v-else>
      <ul class="panel divide-y divide-gray-200 text-sm text-gray-900">
        <li class="gap-4 bg-gray-50 px-4 py-2 text-[13px] text-gray-600 max-lg:hidden lg:grid lg:grid-cols-[18rem_minmax(0,1fr)]" aria-hidden="true">
          <span class="flex justify-between"><span>Job</span><span class="w-16 text-center">Goal</span></span>
          <span class="grid grid-cols-[repeat(var(--hours),minmax(0,1fr))] gap-0.5 text-center text-xs"><span v-for="h in hours" :key="h">{{ hourLabel(h, true) }}</span></span>
        </li>
        <li v-for="row in rows" :key="row.id" class="grid items-center gap-x-4 gap-y-2 px-4 py-2 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <div class="flex items-center gap-2">
            <span class="h-3 w-3 shrink-0 rounded-sm border border-gray-300" :style="{ backgroundColor: row.color }" aria-hidden="true"></span>
            <label :for="`goal-${row.id}`" class="min-w-0 flex-1 break-words font-semibold">{{ row.name }}<span class="sr-only">, trained goal</span>
              <UiSaveStatus
                :state="targets.stateOf(row.id)"
                :message="targets.messageOf(row.id)"
                :label="`Trained goal for ${row.name}`"
                :retryable="targets.retryableOf(row.id)"
                undoable
                @retry="targets.retry(row.id)"
                @undo="undoTarget(row.id)"
              />
            </label>
            <span class="text-[13px] text-gray-600 lg:hidden" aria-hidden="true">Goal</span>
            <!-- type="text", not "number": a number box reports text it can't read
                 as empty, which would clear the goal instead of being refused. -->
            <span class="w-16 shrink-0"><input
              :id="`goal-${row.id}`"
              :value="typed[row.id] ?? ''"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              placeholder="None"
              class="field !px-1 text-center tabular-nums"
              @input="onTargetInput(row.id, $event)"
              @change="commitTarget(row.id)"
            /></span>
          </div>
          <ol class="grid grid-cols-6 gap-0.5 sm:grid-cols-9 lg:grid-cols-[repeat(var(--hours),minmax(0,1fr))]">
            <li v-for="c in row.cells" :key="c.hour" class="rounded py-1 text-center tabular-nums leading-tight" :class="cellClass(row, c)" :aria-label="cellTitle(row, c)">
              <span class="block text-xs font-normal lg:hidden">{{ hourLabel(c.hour, true) }}</span>{{ c.trained }}<span v-if="shortBy(row, c)" class="ml-0.5 text-xs">−{{ shortBy(row, c) }}</span>
            </li>
          </ol>
        </li>
      </ul>
      <p class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-gray-700">
        <span v-for="k in LEGEND" :key="k.label" class="inline-flex items-center gap-1.5"><span class="inline-flex h-6 min-w-[1.75rem] items-center justify-center rounded px-1 tabular-nums" :class="k.cls" aria-hidden="true">{{ k.sample }}<span v-if="k.short" class="ml-0.5 text-xs">−{{ k.short }}</span></span>{{ k.label }}</span>
      </p>
    </template>
  </section>
</template>

<script setup lang="ts">
// Team Setup → Training Matrix: for each job and hour, how many people trained on
// that job are on shift, against a per-job target (job_functions.training_target,
// migration 023). Built from each person's regular shift, so time off, breaks and
// swaps don't come into it; it answers "is our training deep enough", not "can we
// cover Tuesday". Until Sep 2026 this tab was a dated coverage preview (spare
// trained people after time off and breaks for one day); that view was removed.
import { trainingDepth, type DepthRow } from '~/utils/trainingMatrix'

const HELP = [
  'For each job and hour: how many people trained on it are on shift, from everyone\'s regular shift. Time off, breaks and swaps aren\'t counted.',
  'The goal is the fewest trained people you want on shift in any hour the job is worked. Each one saves when you leave its box; empty means no goal.',
  'A job counts as worked in the hours that have a staffing target (Create Schedule, Targets).',
]

// The same classes cellClass() uses, with a sample number (and shortfall), so each
// swatch looks exactly like the cells it explains.
const CELL = {
  meets: 'bg-green-100 text-green-900 font-semibold',
  below: 'bg-orange-200 text-orange-950 font-semibold',
  noTarget: 'bg-gray-100 text-gray-900',
  notWorked: 'text-gray-500',
}
const LEGEND = [
  { label: 'Goal met', cls: CELL.meets, sample: 6 },
  { label: '2 short of the goal', cls: CELL.below, sample: 3, short: 2 },
  { label: 'No goal', cls: CELL.noTarget, sample: 6 },
  { label: 'Not worked that hour', cls: CELL.notWorked, sample: 6 },
]

type Row = DepthRow
type Cell = DepthRow['cells'][number]

const loading = ref(true)
const loadError = ref('')
const hours = ref<number[]>([])
const rows = ref<Row[]>([])

const nameOf = (id: string) => rows.value.find((r) => r.id === id)?.name ?? 'a job'

/**
 * Each Target box, keyed by job function id; null = no target. The box holds what
 * the server confirmed and what is typed, sends one change at a time, and keeps a
 * failure on screen with Retry / Undo — the old handler put the box back to the
 * saved number on any failure, so what was typed vanished behind a banner.
 */
const targets = useBoxSave<number | null>({
  namespace: 'training-target',
  save: async (id, value) => {
    await $fetch(`/api/job-functions/${id}`, { method: 'PUT', body: { training_target: value } })
  },
  label: (id) => `the trained goal for ${nameOf(id)}`,
})

/**
 * The text in each Target box. Kept apart from the box's draft, which only ever
 * holds a valid target: an entry that isn't one stays on screen, with the reason
 * beside it, instead of being replaced.
 */
const typed = ref<Record<string, string>>({})

const asText = (v: number | null | undefined) => (v == null ? '' : String(v))

/** "6 AM", or "6a" where there's only room for that. */
const hourLabel = (h: number, short = false) => `${h % 12 === 0 ? 12 : h % 12}${short ? (h >= 12 ? 'p' : 'a') : h >= 12 ? ' PM' : ' AM'}`

// As server/api/job-functions/[id].put.ts.
const MAX_TARGET = 1000

/** A box's text as a target: null when empty, undefined when it isn't a whole number 0–1000. */
const parseTarget = (text: string): number | null | undefined => {
  const v = text.trim()
  if (v === '') return null
  const n = Number(v)
  return /^\d+$/.test(v) && n <= MAX_TARGET ? n : undefined
}

const onTargetInput = (id: string, e: Event) => {
  typed.value[id] = (e.target as HTMLInputElement).value
}

/** On change (blur / Enter): send it, or say why not. Empty clears the target. */
const commitTarget = (id: string) => {
  const value = parseTarget(typed.value[id] ?? '')
  if (value === undefined) return targets.invalid(id, `A whole number from 0 to ${MAX_TARGET}`)
  targets.setDraft(id, value)
  targets.commit(id)
}

const undoTarget = (id: string) => {
  targets.undo(id)
  typed.value[id] = asText(targets.draftOf(id))
}

/**
 * The target the colours use: what's typed, while it reads as one, so the effect of
 * a number shows before it saves; otherwise the box's value.
 */
const targetOf = (row: Row): number | null => {
  const v = parseTarget(typed.value[row.id] ?? '')
  return v !== undefined ? v : targets.draftOf(row.id) ?? null
}

/** How many people short of the target an hour is; 0 when it isn't (or has none). */
const shortBy = (row: Row, c: Cell): number => {
  if (!c.worked) return 0
  const target = targetOf(row)
  return target != null && c.trained < target ? target - c.trained : 0
}

const cellClass = (row: Row, c: Cell): string => {
  if (!c.worked) return CELL.notWorked
  if (targetOf(row) == null) return CELL.noTarget
  return shortBy(row, c) ? CELL.below : CELL.meets
}

const cellTitle = (row: Row, c: Cell): string => {
  const base = `${row.name} at ${hourLabel(c.hour)}: ${c.trained} trained ${c.trained === 1 ? 'person' : 'people'} on shift.`
  if (!c.worked) return `${base} Not worked that hour.`
  const target = targetOf(row)
  if (target == null) return base
  const short = shortBy(row, c)
  return short ? `${base} ${short} short of the goal of ${target}.` : `${base} Goal of ${target} met.`
}

const load = async () => {
  loading.value = true
  loadError.value = ''
  try {
    const [jobFunctions, shifts, employees, training, staffingTargets] = await Promise.all([
      $fetch<any[]>('/api/job-functions'),
      $fetch<any[]>('/api/shifts'),
      $fetch<any[]>('/api/employees', { params: { active: 'true' } }),
      $fetch<{ employee_id: string; job_function_id: string }[]>('/api/employees/training'),
      $fetch<any[]>('/api/staffing-targets'),
    ])

    // The shared calculation (utils/trainingMatrix.ts), also behind the Staffing
    // Outlook's note on jobs below their trained goal.
    const depth = trainingDepth({ jobFunctions, shifts, employees, training, staffingTargets })
    hours.value = depth.hours
    rows.value = depth.rows
    // init() leaves a box alone while it is mid-edit or mid-save (the store outlives
    // this tab), so show whatever the box holds afterwards, not the server's number.
    for (const jf of jobFunctions) targets.init(jf.id, jf.training_target ?? null)
    typed.value = Object.fromEntries(jobFunctions.map((jf) => [jf.id, asText(targets.draftOf(jf.id))]))
  } catch (e: any) {
    loadError.value = `Couldn't load the Training Matrix: ${e.data?.message || e.message || 'unknown error'}`
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>
