<!--
  The printed schedule: each shift with somebody on it, each person's jobs in pale job colors
  with the job's name on them, so it reads in black and white too. Posted on a wall, so it
  says who is off, never why.
-->
<template>
  <PrintSheet :title="`Schedule ${date}`" @done="emit('done')">
    <header class="mb-3 flex items-end justify-between border-b-2 border-gray-900 pb-2">
      <div><h1 class="text-[28px] font-bold leading-tight">{{ dayName }}</h1><p class="text-[15px]">{{ team ? `${team}: schedule` : 'Schedule' }}</p></div>
      <div class="text-right"><p class="text-[15px]"><strong class="text-xl">{{ count.here.length }}</strong> {{ count.here.length === 1 ? 'person' : 'people' }}</p><p class="text-xs">Printed {{ printed }}</p></div>
    </header>
    <p v-if="!sections.length" class="text-[15px]">Nobody is on the schedule.</p>
    <table v-for="s in sections" :key="s.id" class="keep mb-4 w-full table-fixed border-collapse">
      <colgroup><col style="width: 165px" /><col /></colgroup>
      <thead>
        <tr><th colspan="2" class="pb-1 text-left font-normal"><span class="text-lg font-bold">{{ s.name }} shift</span><span class="ml-2 text-[13px]">{{ s.note }}</span></th></tr>
        <tr class="text-xs"><th></th><th class="relative h-[18px] text-left font-semibold"><span v-for="h in s.hours" :key="h.x" class="absolute top-0" :style="{ left: h.x }">{{ h.t }}</span></th></tr>
      </thead>
      <tbody>
        <tr v-for="r in s.rows" :key="r.id" class="border-t border-gray-400">
          <th class="truncate py-0 pr-2 text-left text-[13.5px] font-semibold" scope="row">{{ r.name }}</th>
          <td class="p-0"><div class="relative my-[2px] h-[21px]">
            <span
              v-for="b in r.bars" :key="b.x + b.t"
              class="absolute top-0 h-[21px] truncate rounded border px-1.5 text-[12.5px] leading-[19px]"
              :class="b.quiet ? 'border-transparent text-center' : 'font-semibold'"
              :style="{ left: b.x, width: b.w, backgroundColor: b.fill, borderColor: b.line }"
            >{{ b.t }}</span>
          </div></td>
        </tr>
      </tbody>
    </table>
  </PrintSheet>
</template>

<script setup lang="ts">
import { absencesOf, assignmentAt, type DayHeadcount } from '~/utils/dayHeadcount'
import { formatTimeOfDay, MINUTES_IN_DAY } from '~/utils/ptoDisplay'

const props = defineProps<{ date: string; dayName: string; team: string; count: DayHeadcount; shifts: any[]; slots: Record<string, any>; timeOff: Record<string, any[]>; jobFunctions: any[] }>()
const emit = defineEmits<{ done: [] }>()

const SLOT = 15
const printed = new Date().toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
const colors = computed(() => new Map(props.jobFunctions.map((j) => [j.name, /^#[0-9a-f]{6}$/i.test(j.color_code ?? '') ? j.color_code : '#9ca3af'])))
/** The job's color, mostly paper: saves ink and keeps the words readable on any color. */
const pale = (hex: string) => '#' + [1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * 0.32).toString(16).padStart(2, '0')).join('')

const sections = computed(() => props.shifts.map((s) => {
  const start = min(s.start_time), end = min(s.end_time) <= start ? min(s.end_time) + MINUTES_IN_DAY : min(s.end_time)
  const x = (m: number) => `${((m - start) / (end - start)) * 100}%`
  const w = (a: number, b: number) => `${((b - a) / (end - start)) * 100}%`
  const hours: { x: string; t: string }[] = []
  for (let m = Math.ceil(start / 60) * 60; m < end; m += 60) hours.push({ x: x(m), t: formatTimeOfDay(m).replace(':00', '') })
  const pauses = [[s.break_1_start, s.break_1_end, ''], [s.lunch_start, s.lunch_end, 'Lunch'], [s.break_2_start, s.break_2_end, '']]
    .filter(([a, b]) => a && b).map(([a, b, t]) => ({ a: min(a), b: min(b), t }))
  const people = props.count.here.filter((p) => p.shiftId === s.id)
  const off = [...props.count.offToday, ...props.count.onLeave].filter((p) => p.shiftId === s.id).map((p) => p.name).sort()
  return {
    id: s.id, name: s.name, hours,
    note: `${props.dayName}. ${people.length} ${people.length === 1 ? 'person' : 'people'}.${off.length ? ` Off: ${off.join('; ')}.` : ''}`,
    rows: people.map((p) => {
      const away = absencesOf(props.timeOff[p.id])
      const inPause = (m: number) => pauses.find((b) => m >= b.a && m < b.b)
      const isAway = (m: number) => away.some((d) => m + SLOT > d.startMin && m < d.endMin)
      // One label per slot, then runs of the same one: a job stops at a break and at time off.
      const bars: { x: string; w: string; t: string; fill: string; line: string; quiet: boolean }[] = []
      const label = (m: number) => { const q = inPause(m); return q ? `|${q.t}` : isAway(m) ? '|Off' : assignmentAt(props.slots[p.id], m)?.job ?? '' }
      for (let m = start; m < end;) {
        const t = label(m)
        let to = m
        while (to < end && label(to) === t) to += SLOT
        const quiet = t.startsWith('|'), color = colors.value.get(t) ?? '#9ca3af'
        if (t && t !== '|') bars.push({ x: x(m), w: w(m, to), t: quiet ? t.slice(1) : t, quiet, fill: quiet ? (t === '|Off' ? '#e5e7eb' : 'transparent') : pale(color), line: quiet ? 'transparent' : color })
        m = to
      }
      return { id: p.id, name: p.name, bars }
    }),
  }
}).filter((s) => s.rows.length))
</script>
