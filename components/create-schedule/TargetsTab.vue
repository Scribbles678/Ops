<!--
  People needed per job and hour (docs/SCHEDULE-BUILDER.md, "Staffing targets"). Each box
  saves on its own. With room for every hour it's a grid; without, each job is a line that
  opens to its hours, so nothing scrolls sideways at any width.
-->
<template>
  <UiLoadState v-if="state !== 'ready'" :state="state" :message="problem" @retry="load" />
  <p v-else-if="!jobs.length" class="panel px-4 py-3 text-sm text-gray-700">There are no job functions yet. <NuxtLink to="/details?tab=job-functions" class="link text-sm">Add them in Team Setup</NuxtLink></p>
  <p v-else-if="!hours.length" class="panel px-4 py-3 text-sm text-gray-700">There are no active shifts, so there are no hours to fill. <NuxtLink to="/details?tab=shifts" class="link text-sm">Add shifts in Team Setup</NuxtLink></p>
  <section v-else ref="panel" class="panel px-3 py-3 sm:px-4">
    <div class="flex flex-wrap items-start justify-between gap-x-4">
      <div>
        <h2 class="flex items-center gap-1 text-base font-semibold text-gray-900">People needed each hour <UiHelpButton title="People needed each hour" :how="HELP" /></h2>
        <p class="text-[13px] text-gray-600">Used for every day you build.</p>
      </div>
      <p class="text-[13px] font-medium" :class="saveNote === 'Saved' ? 'text-green-800' : 'text-gray-600'" role="status">{{ saveNote }}</p>
    </div>
    <ul v-if="failed.length" class="mt-2 space-y-1">
      <li v-for="k in failed" :key="k" class="form-error">
        {{ boxName(k) }}: {{ boxes.messageOf(k) }}
        <button v-if="boxes.retryableOf(k)" type="button" class="ml-2 font-medium underline" @click="boxes.retry(k)">Try again</button>
        <button type="button" class="ml-2 font-medium underline" @click="boxes.undo(k)">Undo</button>
      </li>
    </ul>

    <div v-if="wide" class="mt-2 grid items-center gap-1 text-center text-xs text-gray-600" :style="columns" aria-hidden="true">
      <span></span><span v-for="h in hours" :key="h.hour" :class="h.staffed ? '' : 'rounded bg-orange-100 text-orange-900'">{{ clockText(h.hour * 60, false) }}<br>{{ h.hour < 12 ? 'AM' : 'PM' }}</span>
    </div>
    <div v-for="j in shownJobs" :key="j.id" class="border-t border-gray-200" :class="wide ? 'grid items-center gap-1 py-0.5' : ''" :style="wide ? columns : undefined">
      <span v-if="wide" class="break-words text-sm font-medium text-gray-900">{{ j.name }}</span>
      <button v-else type="button" class="flex min-h-[44px] w-full items-center justify-between gap-3 text-left text-sm" :aria-expanded="open === j.id" @click="open = open === j.id ? '' : j.id">
        <span class="font-medium text-gray-900">{{ j.name }}</span><span class="flex items-center gap-2 text-[13px] text-gray-600">{{ summary(j.id) }} <svg class="h-4 w-4 flex-none transition-transform" :class="open === j.id ? 'rotate-180' : ''" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" /></svg></span>
      </button>
      <component :is="wide ? Passthrough : 'div'" v-if="wide || open === j.id" class="grid grid-cols-[repeat(auto-fill,minmax(3.75rem,1fr))] gap-1.5 pb-3">
        <label v-for="h in hours" :key="h.hour" class="min-w-0 text-center text-xs text-gray-600">
          <span :class="wide ? 'sr-only' : ''">{{ wide ? `${j.name} at ` : '' }}{{ clockText(h.hour * 60) }}</span>
          <input
            :id="`target-${j.id}-${h.hour}`"
            type="text" inputmode="numeric" autocomplete="off" maxlength="3"
            class="field px-0 text-center tabular-nums"
            :class="[boxes.stateOf(key(j.id, h.hour)) === 'error' ? 'border-red-600' : h.staffed ? '' : 'bg-orange-50', value(j.id, h.hour) ? '' : 'text-gray-500']"
            :value="typing[key(j.id, h.hour)] ?? value(j.id, h.hour)"
            :aria-invalid="boxes.stateOf(key(j.id, h.hour)) === 'error' || undefined"
            @focus="($event.target as HTMLInputElement).select()"
            @input="typing[key(j.id, h.hour)] = ($event.target as HTMLInputElement).value"
            @change="commit(j.id, h.hour)"
            @blur="forget(key(j.id, h.hour))"
            @keydown.enter.prevent="nextBox($event)"
          />
        </label>
      </component>
    </div>

    <div v-for="t in totals" :key="t.name" class="border-t border-gray-200" :class="wide ? 'grid items-center gap-1 py-1' : ''" :style="wide ? columns : undefined">
      <span v-if="wide" class="text-sm" :class="t.name === 'Needed' ? 'font-semibold text-gray-900' : 'text-gray-700'">{{ t.name }}</span>
      <button v-else type="button" class="flex min-h-[44px] w-full items-center justify-between gap-3 text-left text-sm" :aria-expanded="open === t.name" @click="open = open === t.name ? '' : t.name">
        <span class="font-medium text-gray-900">{{ t.name }}, all jobs</span><span class="flex items-center gap-2 text-[13px] text-gray-600">{{ t.note }} <svg class="h-4 w-4 flex-none transition-transform" :class="open === t.name ? 'rotate-180' : ''" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" /></svg></span>
      </button>
      <component :is="wide ? Passthrough : 'div'" v-if="wide || open === t.name" class="grid grid-cols-[repeat(auto-fill,minmax(3.75rem,1fr))] gap-1.5 pb-3">
        <span v-for="(h, i) in hours" :key="h.hour" class="text-center text-sm tabular-nums" :class="t.tone(t.numbers[i]!)">
          <span :class="wide ? 'sr-only' : 'block text-xs font-normal text-gray-600'">{{ clockText(h.hour * 60) }}</span>{{ t.text(t.numbers[i]!) }}
        </span>
      </component>
    </div>

    <div v-if="idleJobs.length" class="flex flex-wrap items-center gap-x-4 border-t border-gray-200 pt-2 text-sm">
      <span class="text-gray-600">No targets:</span>
      <button v-for="j in idleJobs" :key="j.id" type="button" class="link text-sm" @click="show(j.id)">{{ j.name }}</button>
    </div>
    <p v-if="unstaffed.length" class="mt-3 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-sm text-gray-900">
      Nobody works at {{ unstaffed.map((h) => clockText(h.hour * 60)).join(', ') }}, so targets there can't be filled. Set them to 0, or <NuxtLink to="/details?tab=shifts" class="link text-sm">change the shifts</NuxtLink>.
    </p>
  </section>
</template>

<script setup lang="ts">
import { clockText } from '~/utils/clockText'
import { shiftHours } from '~/utils/shiftHours'

const HELP = [
  'The builder tries to have at least this many people on each job, every hour. Spare people still get work.',
  'On shift counts everyone whose shift covers any part of the hour. It leaves out time off, breaks and lunch, so a given day can be tighter. The preview shows the day as it is.',
  'The hours come from your active shifts, in Team Setup.',
]
const MOST = 99
/** Room for a job's name and one hour's box: under this the grid folds. */
const NAME_PX = 116
const HOUR_PX = 40

const { jobFunctions, fetchJobFunctions, error: jobsError } = useJobFunctions()
const { employees, fetchEmployees, error: employeesError } = useEmployees()
const { shifts, fetchShifts, error: shiftsError } = useSchedule()
const { targets, fetchTargets, error: targetsError } = useStaffingTargets()
const { changed } = useBuildInputs()
const { user } = useAuth()

const state = ref<'loading' | 'error' | 'ready'>('loading')
const problem = ref('')
const key = (job: string, hour: number) => `${job}|${hour}`
const boxName = (k: string) => {
  const [job, hour] = k.split('|')
  return `${jobFunctions.value.find((j: any) => j.id === job)?.name ?? 'A job'} at ${clockText(Number(hour) * 60)}`
}
const boxes = useBoxSave<number>({
  // Per team: the same boxes must never show one team's numbers to another.
  namespace: `staffing-targets:${user.value?.team_id ?? ''}`,
  label: (k) => `the target for ${boxName(k)}`,
  save: async (k, headcount) => {
    const [job_function_id, hour] = k.split('|')
    await $fetch('/api/staffing-targets', { method: 'POST', body: { items: [{ job_function_id, hour_start: `${hour!.padStart(2, '0')}:00`, headcount }] } })
    changed()
  },
})
const typing = reactive<Record<string, string>>({})
const value = (job: string, hour: number): number => boxes.draftOf(key(job, hour)) ?? 0

// Every active job but the individual Meter N: their target goes on the parent Meter.
const jobs = computed(() => jobFunctions.value
  .filter((j: any) => j.is_active !== false && !/^Meter [0-9]+$/.test(j.name || ''))
  .sort((a: any, b: any) => (a.name || '').localeCompare(b.name || '')))
const activeShifts = computed(() => shifts.value.filter((s: any) => s && s.is_active !== false))
/** The hours somebody works, and any other that still carries a target: hidden, it could never be cleared. */
const hours = computed(() => {
  const staffed = new Set(activeShifts.value.flatMap((s: any) => shiftHours(s)))
  const kept = targets.value.filter((t: any) => t.headcount > 0).map((t: any) => Number(String(t.hour_start).slice(0, 2)))
  return [...new Set([...staffed, ...kept])].sort((a, b) => a - b).map((hour) => ({ hour, staffed: staffed.has(hour) }))
})
const unstaffed = computed(() => hours.value.filter((h) => !h.staffed))
/** Jobs opened from "No targets", kept in the grid while being filled in. */
const opened = ref<string[]>([])
const hasTarget = (id: string) => hours.value.some((h) => value(id, h.hour) > 0)
const shownJobs = computed(() => jobs.value.filter((j: any) => opened.value.includes(j.id) || hasTarget(j.id)))
const idleJobs = computed(() => jobs.value.filter((j: any) => !shownJobs.value.includes(j)))
const show = (id: string) => {
  opened.value.push(id)
  open.value = id
  nextTick(() => document.getElementById(`target-${id}-${hours.value[0]!.hour}`)?.focus())
}

const totals = computed(() => {
  const needed = hours.value.map((h) => jobs.value.reduce((n: number, j: any) => n + value(j.id, h.hour), 0))
  const onShift = hours.value.map((h) => activeShifts.value.filter((s: any) => shiftHours(s).includes(h.hour))
    .reduce((n: number, s: any) => n + employees.value.filter((e: any) => e.is_active !== false && e.shift_id === s.id).length, 0))
  const spare = onShift.map((n, i) => n - needed[i]!)
  const span = (list: number[]) => (list.length ? (Math.min(...list) === Math.max(...list) ? `${list[0]}` : `${Math.min(...list)} to ${Math.max(...list)}`) : '')
  const tight = spare.filter((n) => n < 0).length
  const plain = () => 'text-gray-700'
  return [
    { name: 'Needed', numbers: needed, note: `${span(needed)} people`, text: String, tone: () => 'font-semibold text-gray-900' },
    { name: 'On shift', numbers: onShift, note: `${span(onShift)} people`, text: String, tone: plain },
    { name: 'Spare', numbers: spare, note: tight ? `too few in ${tight} ${tight === 1 ? 'hour' : 'hours'}` : 'enough every hour', text: (n: number) => (n > 0 ? `+${n}` : `${n}`), tone: (n: number) => (n < 0 ? 'font-semibold text-red-700' : 'text-gray-700') },
  ]
})
const summary = (id: string) => {
  const set = hours.value.map((h) => value(id, h.hour)).filter((n) => n > 0)
  if (!set.length) return 'no targets'
  const [least, most] = [Math.min(...set), Math.max(...set)]
  return `${least === most ? least : `${least} to ${most}`} ${most === 1 ? 'person' : 'people'}, ${set.length} ${set.length === 1 ? 'hour' : 'hours'}`
}

const commit = (job: string, hour: number) => {
  const k = key(job, hour)
  const raw = (typing[k] ?? '').trim()
  delete typing[k]
  if (!/^\d*$/.test(raw) || Number(raw) > MOST) { boxes.invalid(k, `“${raw}” isn’t a whole number from 0 to ${MOST}. Nothing was changed.`); return }
  boxes.setDraft(k, Number(raw))
  boxes.commit(k)
}
/** Typed and put back as it was: the browser reports no change, so let go of it here. */
const forget = (k: string) => { delete typing[k] }
/** Enter saves and moves on, like a spreadsheet. */
const nextBox = (e: Event) => {
  const all = [...panel.value!.querySelectorAll<HTMLInputElement>('input')]
  const box = e.target as HTMLInputElement
  ;(all[all.indexOf(box) + 1] ?? box).focus()
  if (document.activeElement === box) box.blur()
}
const allKeys = computed(() => jobs.value.flatMap((j: any) => hours.value.map((h) => key(j.id, h.hour))))
const failed = computed(() => allKeys.value.filter((k) => boxes.stateOf(k) === 'error'))
const saveNote = computed(() => {
  const states = allKeys.value.map((k) => boxes.stateOf(k))
  return states.includes('saving') ? 'Saving…' : states.includes('error') ? 'Not everything is saved' : states.includes('saved') ? 'Saved' : 'Each box saves on its own'
})

// ---- the grid folds when there isn't room for every hour, whatever the screen or the shifts
const panel = ref<HTMLElement | null>(null)
const open = ref('')
const room = ref(0)
const wide = computed(() => room.value >= NAME_PX + hours.value.length * (HOUR_PX + 4))
const columns = computed(() => ({ gridTemplateColumns: `${NAME_PX}px repeat(${hours.value.length}, minmax(0, 1fr))` }))
/** In the grid the hours are cells of the row itself, not a box inside it. */
const Passthrough = defineComponent({ inheritAttrs: false, setup: (_p, { slots }) => () => slots.default?.() })
let watcher: ResizeObserver | null = null
watch(panel, (el) => {
  watcher?.disconnect()
  if (!el) return
  const measure = () => {
    const css = getComputedStyle(el)
    room.value = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
  }
  measure()
  watcher = new ResizeObserver(measure)
  watcher.observe(el)
})
onBeforeUnmount(() => watcher?.disconnect())

const load = async () => {
  state.value = 'loading'
  await Promise.all([fetchTargets(), fetchJobFunctions(), fetchEmployees(false), fetchShifts()])
  // The loaders record a failure instead of throwing one. Drawn anyway, it's a grid of zeros,
  // as if every target were gone.
  const missing = [targetsError.value && 'staffing targets', jobsError.value && 'job functions', employeesError.value && 'employees', shiftsError.value && 'shifts'].filter(Boolean)
  if (missing.length) {
    problem.value = `Couldn't load ${missing.join(', ')}. Nothing has been changed.`
    state.value = 'error'
    return
  }
  const saved = new Map(targets.value.map((t: any) => [key(t.job_function_id, Number(String(t.hour_start).slice(0, 2))), Number(t.headcount) || 0]))
  for (const k of allKeys.value) boxes.init(k, saved.get(k) ?? 0)
  state.value = 'ready'
}
onMounted(load)
</script>
