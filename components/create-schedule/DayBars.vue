<!--
  A whole day at a glance: each person's jobs as bars, by shift, in the job colors. To look
  at only; it is changed on the Schedule page. Every shift has its own hours, so a bar is as
  wide as the room it has and nothing scrolls sideways, down to 320 px. Lunch is a gap; a
  break in the middle of one job isn't drawn.
-->
<template>
  <div class="space-y-4">
    <section v-for="s in groups" :key="s.id">
      <h2>
        <button type="button" class="flex min-h-[44px] w-full items-center gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:min-h-[36px]" :aria-expanded="!closed[s.id]" @click="closed[s.id] = !closed[s.id]">
          <svg class="h-4 w-4 flex-none text-gray-600" :class="closed[s.id] ? '' : 'rotate-90'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          <span class="text-base font-semibold text-gray-900">{{ s.name }}</span>
          <span class="text-sm text-gray-600">{{ s.people.length }} {{ s.people.length === 1 ? 'person' : 'people' }}</span>
        </button>
      </h2>
      <div v-if="!closed[s.id]">
        <div class="sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3" aria-hidden="true">
          <span class="hidden sm:block"></span>
          <div class="relative h-5 text-xs text-gray-600">
            <span v-for="h in s.hours" :key="h.at" class="absolute whitespace-nowrap" :class="h.at === 0 ? '' : h.at > 92 ? '-translate-x-full' : '-translate-x-1/2'" :style="{ left: `${h.at}%` }">{{ h.label }}</span>
          </div>
        </div>
        <ul>
          <li v-for="p in s.people" :key="p.id" class="py-1 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-center sm:gap-3 sm:py-0.5">
            <span class="block break-words text-sm font-medium text-gray-900">{{ p.name }}</span>
            <p v-if="!p.bars.length" class="rounded bg-gray-100 px-2 py-1 text-xs font-medium text-orange-800">Nothing to do yet</p>
            <template v-else>
              <span class="sr-only">{{ p.bars.map((b) => `${b.job}, ${b.when}`).join('; ') }}</span>
              <div class="relative h-6 overflow-hidden rounded bg-gray-100" aria-hidden="true">
                <span
                  v-for="b in p.bars" :key="b.left"
                  class="absolute inset-y-0 overflow-hidden whitespace-nowrap rounded border-r border-white pl-1 text-[11px] font-semibold leading-6 sm:pl-1.5 sm:text-xs sm:leading-6"
                  :style="{ left: `${b.left}%`, width: `${b.width}%`, backgroundColor: b.color, color: textColorOn(b.color) }"
                >{{ b.job }}</span>
              </div>
            </template>
          </li>
        </ul>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import type { DayPreview } from '~/composables/useScheduleBuilderV2'
import { clockRange, clockText } from '~/utils/clockText'
import { textColorOn } from '~/utils/textColor'

const props = defineProps<{ day: DayPreview }>()
const closed = reactive<Record<string, boolean>>({})

const DAY = 1440
/** An hour label every two hours, or every three on a long shift: they never touch at 320 px. */
const LONG_SHIFT = 10 * 60
const minutes = (t: string | null | undefined): number | null => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null)

const groups = computed(() => {
  const { rows, people, shifts, jobs } = props.day
  const byPerson = new Map<string, typeof rows>()
  for (const r of rows) byPerson.set(r.employee_id, [...(byPerson.get(r.employee_id) ?? []), r])

  return shifts
    .map((shift) => ({ shift, team: people.filter((p) => p.shiftId === shift.id) }))
    .filter((g) => g.team.length)
    .sort((a, b) => (minutes(a.shift.start_time) ?? 0) - (minutes(b.shift.start_time) ?? 0))
    .map(({ shift, team }) => {
      const start = minutes(shift.start_time) ?? 0
      let end = minutes(shift.end_time) ?? DAY
      if (end <= start) end += DAY // crosses midnight
      // On a night shift the small hours come after midnight, not before the shift.
      const place = (t: string) => { const m = minutes(t)!; return end > DAY && m < start && m <= end - DAY ? m + DAY : m }
      const onBreak = (from: number, to: number) =>
        [[shift.break_1_start, shift.break_1_end], [shift.break_2_start, shift.break_2_end]].some(([a, b]) => a && b && place(a) <= from && place(b) >= to)

      const spans = new Map(team.map((p) => {
        const mine: { from: number; to: number; job: string }[] = []
        const all = (byPerson.get(p.id) ?? [])
          .map((r) => ({ from: place(r.start_time), to: Math.max(place(r.end_time), place(r.start_time) + 1), job: r.job_function_id }))
          .sort((a, b) => a.from - b.from)
        for (const r of all) {
          const last = mine[mine.length - 1]
          if (last && last.job === r.job && (last.to >= r.from || onBreak(last.to, r.from))) last.to = r.to
          else mine.push({ ...r })
        }
        return [p.id, mine]
      }))
      // A copied day can hold work outside the shift: show it rather than cut it off.
      const from = Math.min(start, ...[...spans.values()].flat().map((b) => b.from))
      const to = Math.max(end, ...[...spans.values()].flat().map((b) => b.to))
      const at = (m: number) => ((m - from) / (to - from)) * 100
      const step = to - from > LONG_SHIFT ? 180 : 120
      const hours: { at: number; label: string }[] = []
      for (let m = Math.ceil(from / 60) * 60; m <= to; m += step) hours.push({ at: at(m), label: clockText(m) })
      return {
        id: shift.id,
        name: /shift/i.test(shift.name) ? shift.name : `${shift.name} shift`,
        hours,
        people: team.map((p) => ({
          id: p.id,
          name: p.name,
          bars: spans.get(p.id)!.map((b) => ({
            left: at(b.from), width: at(b.to) - at(b.from), when: clockRange(b.from, b.to),
            job: jobs[b.job]?.name ?? 'Unknown job', color: jobs[b.job]?.color ?? '#64748b',
          })),
        })),
      }
    })
})
</script>
