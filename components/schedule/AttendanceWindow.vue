<!--
  Take attendance: a shift's stand-up, or a roll call of everybody in the building (a fire
  drill). Built for a phone. Each tap is saved by itself with its time, so Done only closes.
  What late means: utils/attendance.ts. docs/SCHEDULE-PAGE.md
-->
<template>
  <UiModal title="Attendance" size="lg" @close="emit('close')">
    <UiSegments
      v-if="shift"
      :model-value="mode"
      :options="[{ key: 'shift', label: `${shift.name} shift` }, { key: 'roll_call', label: 'Roll call now' }]"
      label="What to take"
      class="mb-3"
      @update:model-value="mode = $event as 'shift' | 'roll_call'"
    />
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
    <p v-if="!listed.length" class="py-4 text-sm text-gray-600">{{ mode === 'shift' ? 'Nobody is working this shift today.' : 'Nobody on this team is on shift right now.' }}</p>
    <p v-if="mode === 'shift' && off.length" class="mt-3 text-sm text-gray-600">Off today, not asked about: {{ off.map((p) => p.name).join('; ') }}.</p>
    <p v-if="mode === 'roll_call'" class="mt-3 text-sm text-gray-600">
      Only this team, all its shifts. Visitors and other teams are not in it.
      <button v-if="roll" type="button" class="link" @click="freshRollCall">Start a new roll call</button>
    </p>

    <template #footer>
      <button v-if="unmarked.length > 1 && mode === 'shift'" type="button" class="btn-line" @click="mark(unmarked.map((p) => p.id), 'here')">The other {{ unmarked.length }} are here</button>
      <button type="button" class="btn-main" @click="emit('close')">Done</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import { absencesOf, assignmentAt, inBuilding, type DayHeadcount, type DayPerson } from '~/utils/dayHeadcount'
import { dueAt, readMark, siteMinutes, LATE_GRACE_MINUTES, type AttendanceCheck, type MarkState } from '~/utils/attendance'
import { formatTimeOfDay, ptoTimeToMinutes } from '~/utils/ptoDisplay'
import { newCheckId } from '~/composables/useAttendance'

const HERE_BUTTON = 'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-green-700 bg-green-700 px-4 text-sm font-semibold text-white hover:bg-green-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 sm:min-h-[36px]'
/** A roll call this recent is the one going on: a second lead joins it instead of starting another. */
const SAME_ROLL_CALL_MINUTES = 60
const HOW = [
  'Press Here or Not here for each person. The time of every press is saved.',
  `Someone marked Not here, then Here once the shift has started, came late. Up to ${LATE_GRACE_MINUTES} minutes and over ${LATE_GRACE_MINUTES} minutes are counted apart. No attendance point is given by itself.`,
  'Starting attendance late never makes anyone late. An approved late arrival counts from the time that was approved.',
  'Roll call is for a fire drill: everyone on this team whose shift is running now. It works without Wi-Fi.',
]

const props = defineProps<{
  /** The shift whose stand-up this is; null opens straight on a roll call. */
  shift: any | null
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

const mode = ref<'shift' | 'roll_call'>(props.shift ? 'shift' : 'roll_call')
const now = ref(Date.now())
const tick = setInterval(() => { now.value = Date.now() }, 15_000)
onBeforeUnmount(() => clearInterval(tick))
const nowMin = computed(() => siteMinutes(now.value, props.timeZone))
const clock = (at: string) => formatTimeOfDay(siteMinutes(at, props.timeZone))

// ---- Which roll call -----------------------------------------------------------------------
const recent = [...props.checks].reverse().find((c) => c.kind === 'roll_call' && Date.now() - Date.parse(c.started_at) < SAME_ROLL_CALL_MINUTES * 60_000)
const rollId = ref(recent?.id ?? newCheckId())
/** Who has to be found: fixed when the roll call starts, so nobody drops off it because their shift ended meanwhile. */
const whoIsIn = () => props.count.here.filter((p) => p.shiftId && inBuilding(props.shiftOf(p.id), absencesOf(props.timeOff[p.id]), siteMinutes(Date.now(), props.timeZone))).map((p) => p.id)
const inside = ref(whoIsIn())
const freshRollCall = () => { rollId.value = newCheckId(); inside.value = whoIsIn() }
const roll = computed(() => props.checks.find((c) => c.id === rollId.value) ?? null)
const standUp = computed(() => props.checks.find((c) => c.kind === 'shift' && c.shift_id === props.shift?.id) ?? null)

const check = computed(() => (mode.value === 'shift' ? standUp.value : roll.value))
const markOf = (id: string) => check.value?.marks.find((m) => m.employee_id === id) ?? null
const mark = (ids: string[], state: MarkState) =>
  emit('tap', mode.value, mode.value === 'shift' ? props.shift.id : rollId.value, ids, state)

const off = computed(() => [...props.count.offToday, ...props.count.onLeave].filter((p) => p.shiftId === props.shift?.id))
const listed = computed<DayPerson[]>(() => mode.value === 'shift'
  ? props.count.here.filter((p) => p.shiftId === props.shift?.id)
  : props.count.here.filter((p) => inside.value.includes(p.id) || !!markOf(p.id)))

const dueOf = (id: string) => dueAt(ptoTimeToMinutes(props.shiftOf(id)?.start_time) ?? 0, absencesOf(props.timeOff[id]))
const isLater = (id: string) => mode.value === 'shift' && dueOf(id) > (ptoTimeToMinutes(props.shift.start_time) ?? 0) && dueOf(id) > nowMin.value
const unmarked = computed(() => listed.value.filter((p) => !markOf(p.id) && !isLater(p.id)))
const hereCount = computed(() => listed.value.filter((p) => markOf(p.id)?.here_at).length)
const summary = computed(() => {
  const not = listed.value.filter((p) => markOf(p.id) && !markOf(p.id)!.here_at).length
  const left = listed.value.length - hereCount.value - not
  const started = check.value ? ` · started ${clock(check.value.started_at)}` : ''
  if (mode.value === 'roll_call') return `${left ? 'seen' : 'seen, everyone is accounted for'}${started}`
  return `here${not ? ` · ${not} not here` : ''}${left ? ` · ${left} to go` : ''}${started}`
})

interface Row { id: string; name: string; sub: string; tone: string; buttons: { label: string; main?: boolean; press: () => void }[] }
const groups = computed<{ title: string; rows: Row[] }[]>(() => {
  const gray = 'text-gray-600'
  const here = (p: DayPerson, label = 'Here') => ({ label, main: true, press: () => mark([p.id], 'here') })
  const undo = (p: DayPerson, what: 'undo_here' | 'undo_not_here' = 'undo_here') => ({ label: 'Undo', press: () => mark([p.id], what) })
  const row = (p: DayPerson, sub: string, tone: string, buttons: Row['buttons']): Row => ({ id: p.id, name: p.name, sub, tone, buttons })
  const seen = listed.value.filter((p) => markOf(p.id)?.here_at)
  const pack = (list: { title: string; rows: Row[] }[]) => list.filter((g) => g.rows.length)

  if (mode.value === 'roll_call') {
    // Marked Not here at this morning's stand-up and never seen since: probably not in the building, so say so.
    const absent = new Set(props.checks.filter((c) => c.kind === 'shift').flatMap((c) => c.marks.filter((m) => !m.here_at).map((m) => m.employee_id)))
    const where = (p: DayPerson) => {
      const a = assignmentAt(props.slots[p.id], nowMin.value)
      return a ? `${a.job} until ${formatTimeOfDay(a.until)}` : `${p.shiftName} shift`
    }
    const left = listed.value.filter((p) => !markOf(p.id))
    return pack([
      { title: 'Not seen yet', rows: left.filter((p) => !absent.has(p.id)).map((p) => row(p, where(p), gray, [here(p)])) },
      { title: 'Marked Not here at their stand-up', rows: left.filter((p) => absent.has(p.id)).map((p) => row(p, where(p), gray, [here(p)])) },
      { title: 'Seen', rows: seen.map((p) => row(p, clock(markOf(p.id)!.here_at!), 'text-green-800', [undo(p)])) },
    ])
  }
  const job = (p: DayPerson) => assignmentAt(props.slots[p.id], ptoTimeToMinutes(props.shift.start_time) ?? 0)?.job ?? 'No job at the start'
  const not = listed.value.filter((p) => markOf(p.id) && !markOf(p.id)!.here_at)
  return pack([
    { title: 'To check', rows: unmarked.value.map((p) => row(p, p.note || job(p), gray, [{ label: 'Not here', press: () => mark([p.id], 'not_here') }, here(p)])) },
    { title: 'Not here', rows: not.map((p) => row(p, `Not here at ${clock(markOf(p.id)!.not_here_at!)}`, 'text-red-800', [undo(p, 'undo_not_here'), { label: 'Call-in', press: () => emit('callIn', p.id) }, here(p, 'Here now')])) },
    { title: 'Due later', rows: listed.value.filter((p) => !markOf(p.id) && isLater(p.id)).map((p) => row(p, `Approved, due ${formatTimeOfDay(dueOf(p.id))}`, gray, [here(p)])) },
    { title: 'Here', rows: seen.map((p) => {
      const m = markOf(p.id)!, what = readMark(m, dueOf(p.id), props.timeZone)
      return row(p, what.kind === 'late' ? `Came at ${clock(m.here_at!)}, ${what.minutes} min late` : clock(m.here_at!), what.kind === 'late' ? 'text-orange-800' : 'text-green-800', [undo(p)])
    }) },
  ])
})
</script>
