<!--
  Take attendance: first which shift, or All (a roll call of everybody on shift now),
  then one person at a time. There is no button that marks everybody at once (Michael,
  Jan 2027). Built for a phone. Each tap is saved by itself with its time, so Done only closes.
  What late means: utils/attendance.ts. docs/SCHEDULE-PAGE.md
-->
<template>
  <UiModal v-if="!picked" title="Take attendance" size="sm" close-on-backdrop @close="emit('close')">
    <p class="mb-3 text-sm text-gray-600">Which shift?</p>
    <div class="space-y-2">
      <button v-for="c in choices" :key="c.key" type="button" :class="CHOICE" @click="pick(c.key)">
        <span class="min-w-0 flex-1">
          <span class="block break-words text-[15px] font-semibold text-gray-900">{{ c.name }}</span>
          <span class="block text-[13px] text-gray-600">{{ c.sub }}</span>
        </span>
        <span v-if="c.taken" class="text-right text-[13px] text-gray-700">{{ c.taken }}</span>
      </button>
    </div>
    <template #footer><button type="button" class="btn-line" @click="emit('close')">Cancel</button></template>
  </UiModal>

  <UiModal v-else :key="picked" :title="shift ? `Attendance: ${shift.name} shift` : 'Attendance: everyone on shift now'" size="lg" @close="emit('close')">
    <div class="mb-1 flex flex-wrap items-baseline gap-x-2" aria-live="polite">
      <span class="text-2xl font-bold text-gray-900">{{ hereCount }} of {{ listed.length }}</span>
      <span class="text-sm text-gray-700">{{ summary }}</span>
      <UiHelpButton title="How attendance works" :how="HOW" />
    </div>
    <p v-if="offline" role="status" class="mb-2 rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900">
      No connection. {{ waiting }} {{ waiting === 1 ? 'mark is' : 'marks are' }} kept on this device and sent when it's back. The times are right.
    </p>
    <p v-if="error" role="alert" class="form-error mb-2">{{ error }}</p>

    <template v-for="g in groups" :key="g.title">
      <h4 class="mt-3 text-sm font-semibold text-gray-700">{{ g.title }}: {{ g.rows.length }}</h4>
      <ul class="divide-y divide-gray-200 border-b border-gray-200">
        <li v-for="r in g.rows" :key="r.id" class="flex min-h-[56px] items-center gap-2 py-1.5">
          <div class="min-w-0 flex-1">
            <div class="break-words font-semibold text-gray-900">{{ r.name }}</div>
            <div class="text-sm" :class="r.tone">{{ r.sub }}</div>
          </div>
          <button v-for="b in r.buttons" :key="b.label" type="button" :class="b.main ? HERE_BUTTON : 'btn-line !px-3'" :aria-label="`${b.label}: ${r.name}`" @click="b.press">{{ b.label }}</button>
        </li>
      </ul>
    </template>
    <p v-if="!listed.length" class="py-4 text-sm text-gray-600">{{ mode === 'shift' ? 'Nobody on this shift should be here now.' : 'Nobody on this team is on shift right now.' }}</p>
    <p v-if="mode === 'shift' && off.length" class="mt-3 text-sm text-gray-600">Off today, not asked about: {{ off.map((p) => p.name).join('; ') }}.</p>
    <p v-if="mode === 'roll_call'" class="mt-3 text-sm text-gray-600">
      This team's people who should be here now: on shift, and not off, called in or gone for the day.
      <template v-if="count.noShift.length">No shift is set for {{ count.noShift.map((p) => p.name).join('; ') }}, so they're not on it.</template>
      <button v-if="roll" type="button" class="link" @click="freshRollCall">Start a new one</button>
    </p>

    <template #footer>
      <button type="button" class="btn-line" @click="picked = ''">Back to shifts</button>
      <button type="button" class="btn-main" @click="emit('close')">Done</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import { absencesOf, assignmentAt, inBuilding, pauseAt, presenceAt, type DayHeadcount, type DayPerson } from '~/utils/dayHeadcount'
import { dueAt, readMark, siteMinutes, LATE_GRACE_MINUTES, type AttendanceCheck, type MarkState } from '~/utils/attendance'
import { formatTimeOfDay, ptoTimeToMinutes } from '~/utils/ptoDisplay'
import { clockRange } from '~/utils/clockText'
import { newCheckId } from '~/composables/useAttendance'

const HERE_BUTTON = 'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-green-700 bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 sm:min-h-[36px]'
/** A roll call somebody pressed on this recently is still going on: All joins it instead of starting another. */
const SAME_ROLL_CALL_MINUTES = 15
const HOW = [
  'Press Here or Not here for each person. The time of every press is saved.',
  `Someone marked Not here, then Here once the shift has started, came late. Up to ${LATE_GRACE_MINUTES} minutes and over ${LATE_GRACE_MINUTES} minutes are counted apart. No attendance point is given by itself.`,
  'Starting attendance late never makes anyone late. An approved late arrival counts from the time that was approved.',
  'Shifts, shift swaps, time off, call-ins and the time of day decide who is asked about. Someone who left early or whose shift is over is listed apart and not counted.',
  'All is everyone on this team whose shift is running right now. It never counts as late. It works without Wi-Fi.',
]

const props = defineProps<{
  shifts: any[]
  /** Shift id → "4 of 5 here", for the ones already taken. */
  notes: Record<string, string>
  count: DayHeadcount
  shiftOf: (employeeId: string) => any | null
  timeOff: Record<string, any[]>
  slots: Record<string, any>
  checks: AttendanceCheck[]
  waiting: number
  offline: boolean
  error: string
  timeZone?: string | null
}>()
const emit = defineEmits<{ close: []; tap: [kind: 'shift' | 'roll_call', id: string, employeeIds: string[], state: MarkState]; callIn: [employeeId: string] }>()

const CHOICE = 'flex min-h-[56px] w-full items-center gap-3 rounded-lg border border-gray-400 bg-white px-3 py-2 text-left hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600'
const ALL = 'all'
/** A shift's id, ALL, or '' while choosing. */
const picked = ref('')
const shift = computed<any | null>(() => props.shifts.find((s) => s.id === picked.value) ?? null)
const mode = computed<'shift' | 'roll_call'>(() => (picked.value === ALL ? 'roll_call' : 'shift'))
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`
const choices = computed(() => {
  const min = (s: any) => ptoTimeToMinutes(s.start_time) ?? 0
  return [
    ...props.shifts
      .map((s) => ({ s, on: props.count.here.filter((p) => p.shiftId === s.id) }))
      .filter((c) => c.on.length)
      .sort((a, b) => min(a.s) - min(b.s))
      .map(({ s, on }) => {
        const when = presenceAt(s, [], nowMin.value), left = on.filter((p) => stateOf(p.id) !== 'gone').length
        return {
          key: s.id as string, name: s.name as string,
          sub: `${clockRange(min(s), ptoTimeToMinutes(s.end_time) ?? 0)}${when === 'gone' ? '' : `, ${people(left)}`}`,
          taken: props.notes[s.id] ?? (when === 'gone' ? 'Over' : when === 'before' ? 'Not started' : ''),
        }
      }),
    { key: ALL, name: 'All', sub: `Everyone on shift right now, ${people(whoIsIn(nowMin.value).length)}`, taken: '' },
  ]
})
/** All picks up a roll call that is going on, or starts one with whoever is in now. */
const pick = (key: string) => {
  if (key === ALL) {
    const going = goingOn()
    rollId.value = going?.id ?? newCheckId()
    listAt.value = siteMinutes(going?.started_at ?? Date.now(), props.timeZone)
  }
  picked.value = key
}
const now = ref(Date.now())
const tick = setInterval(() => { now.value = Date.now() }, 15_000)
onBeforeUnmount(() => clearInterval(tick))
const nowMin = computed(() => siteMinutes(now.value, props.timeZone))
const clock = (at: string) => formatTimeOfDay(siteMinutes(at, props.timeZone))

// ---- Which roll call -----------------------------------------------------------------------
const lastPress = (c: AttendanceCheck) => Math.max(...[c.started_at, ...c.marks.flatMap((m) => [m.here_at, m.not_here_at])].map((t) => (t ? Date.parse(t) : 0)))
const goingOn = () => [...props.checks].reverse().find((c) => c.kind === 'roll_call' && Date.now() - lastPress(c) < SAME_ROLL_CALL_MINUTES * 60_000)
const rollId = ref('')
const stateOf = (id: string) => presenceAt(props.shiftOf(id), absencesOf(props.timeOff[id]), nowMin.value)
const whoIsIn = (min: number) => props.count.here.filter((p) => inBuilding(props.shiftOf(p.id), absencesOf(props.timeOff[p.id]), min)).map((p) => p.id)
/**
 * Who has to be found is who should be here at the minute the roll call started, so nobody drops
 * off it because their shift ended meanwhile, and a call-in that comes in late still counts.
 */
const listAt = ref(0)
const inside = computed(() => whoIsIn(listAt.value))
const freshRollCall = () => { rollId.value = newCheckId(); listAt.value = siteMinutes(Date.now(), props.timeZone) }
const roll = computed(() => props.checks.find((c) => c.id === rollId.value) ?? null)
const standUp = computed(() => props.checks.find((c) => c.kind === 'shift' && c.shift_id === picked.value) ?? null)

const check = computed(() => (mode.value === 'shift' ? standUp.value : roll.value))
const markOf = (id: string) => check.value?.marks.find((m) => m.employee_id === id) ?? null
const mark = (ids: string[], state: MarkState) =>
  emit('tap', mode.value, mode.value === 'shift' ? picked.value : rollId.value, ids, state)

const off = computed(() => [...props.count.offToday, ...props.count.onLeave].filter((p) => p.shiftId === picked.value))
/** On this shift, never marked, and done for the day: nobody to look for any more. */
const gone = computed(() => mode.value === 'shift' ? props.count.here.filter((p) => p.shiftId === picked.value && !markOf(p.id) && stateOf(p.id) === 'gone') : [])
const listed = computed<DayPerson[]>(() => mode.value === 'shift'
  ? props.count.here.filter((p) => p.shiftId === picked.value && !gone.value.includes(p))
  : props.count.here.filter((p) => inside.value.includes(p.id) || !!markOf(p.id)))

const dueOf = (id: string) => dueAt(ptoTimeToMinutes(props.shiftOf(id)?.start_time) ?? 0, absencesOf(props.timeOff[id]))
/** Off right now and coming later: an approved late arrival, or a few hours off in the middle of the day. */
const isLater = (id: string) => mode.value === 'shift' && (stateOf(id) === 'out' || (stateOf(id) === 'before' && dueOf(id) > (ptoTimeToMinutes(shift.value?.start_time) ?? 0)))
const backAt = (id: string) => dueAt(Math.max(nowMin.value, ptoTimeToMinutes(props.shiftOf(id)?.start_time) ?? 0), absencesOf(props.timeOff[id]))
const unmarked = computed(() => listed.value.filter((p) => !markOf(p.id) && !isLater(p.id)))
const hereCount = computed(() => listed.value.filter((p) => markOf(p.id)?.here_at).length)
const summary = computed(() => {
  const not = listed.value.filter((p) => markOf(p.id) && !markOf(p.id)!.here_at).length
  const later = listed.value.filter((p) => !markOf(p.id) && isLater(p.id)).length
  const left = listed.value.length - hereCount.value - not - later
  const started = check.value ? ` · started ${clock(check.value.started_at)}` : ''
  if (mode.value === 'roll_call' && hereCount.value === listed.value.length) return `here, everyone is accounted for${started}`
  return `here${not ? ` · ${not} not here` : ''}${left ? ` · ${left} to go` : ''}${later ? ` · ${later} due later` : ''}${started}`
})

interface Row { id: string; name: string; sub: string; tone: string; buttons: { label: string; main?: boolean; press: () => void }[] }
const groups = computed<{ title: string; rows: Row[] }[]>(() => {
  const gray = 'text-gray-600'
  const here = (p: DayPerson, label = 'Here') => ({ label, main: true, press: () => mark([p.id], 'here') })
  const undo = (p: DayPerson, what: 'undo_here' | 'undo_not_here' = 'undo_here') => ({ label: 'Undo', press: () => mark([p.id], what) })
  const row = (p: DayPerson, sub: string, tone: string, buttons: Row['buttons']): Row => ({ id: p.id, name: p.name, sub, tone, buttons })
  const seen = listed.value.filter((p) => markOf(p.id)?.here_at)
  const pack = (list: { title: string; rows: Row[] }[]) => list.filter((g) => g.rows.length)
  const ask = (p: DayPerson) => [{ label: 'Not here', press: () => mark([p.id], 'not_here') }, here(p)]
  const not = listed.value.filter((p) => markOf(p.id) && !markOf(p.id)!.here_at)
  const notHere = (more: (p: DayPerson) => Row['buttons'] = () => []) => ({
    title: 'Not here',
    rows: not.map((p) => row(p, `Not here at ${clock(markOf(p.id)!.not_here_at!)}`, 'text-red-800', [undo(p, 'undo_not_here'), ...more(p), here(p, 'Here now')])),
  })

  if (mode.value === 'roll_call') {
    // Marked Not here at this morning's stand-up and never seen since: probably not in the building, so say so.
    const absent = new Set(props.checks.filter((c) => c.kind === 'shift').flatMap((c) => c.marks.filter((m) => !m.here_at).map((m) => m.employee_id)))
    const where = (p: DayPerson) => {
      const a = assignmentAt(props.slots[p.id], nowMin.value), pause = pauseAt(props.shiftOf(p.id), nowMin.value)
      if (pause) return `${pause.name} until ${formatTimeOfDay(pause.until)}`
      return a ? `${a.job} until ${formatTimeOfDay(a.until)}` : `${p.shiftName} shift`
    }
    const left = listed.value.filter((p) => !markOf(p.id))
    return pack([
      { title: 'To check', rows: left.filter((p) => !absent.has(p.id)).map((p) => row(p, where(p), gray, ask(p))) },
      { title: 'Marked Not here at their stand-up', rows: left.filter((p) => absent.has(p.id)).map((p) => row(p, where(p), gray, ask(p))) },
      notHere(),
      { title: 'Here', rows: seen.map((p) => row(p, clock(markOf(p.id)!.here_at!), 'text-green-800', [undo(p)])) },
    ])
  }
  const job = (p: DayPerson) => assignmentAt(props.slots[p.id], ptoTimeToMinutes(shift.value?.start_time) ?? 0)?.job ?? 'No job at the start'
  return pack([
    { title: 'To check', rows: unmarked.value.map((p) => row(p, p.note || job(p), gray, ask(p))) },
    notHere((p) => [{ label: 'Call-in', press: () => emit('callIn', p.id) }]),
    { title: 'Due later', rows: listed.value.filter((p) => !markOf(p.id) && isLater(p.id)).map((p) => row(p, `Approved, due ${formatTimeOfDay(backAt(p.id))}`, gray, [here(p)])) },
    { title: 'Here', rows: seen.map((p) => {
      const m = markOf(p.id)!, what = readMark(m, dueOf(p.id), props.timeZone)
      return row(p, what.kind === 'late' ? `Came at ${clock(m.here_at!)}, ${what.minutes} min late` : clock(m.here_at!), what.kind === 'late' ? 'text-orange-800' : 'text-green-800', [undo(p)])
    }) },
    { title: 'Gone for the day, not asked about', rows: gone.value.map((p) => row(p, p.note || 'Shift is over', gray, [])) },
  ])
})
</script>
