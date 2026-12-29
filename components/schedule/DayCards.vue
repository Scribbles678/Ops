<!--
  The Schedule page's tiles: Team, On leave, Hours off, Headcount, Labor hours, Unassigned,
  Shifts. Press one for the names. Every count is utils/dayHeadcount.ts, in halves. A View only
  account isn't told who is on leave: their hours are simply off. One slim white bar, only the
  headcount in blue: Michael's pick, Dec 2026, after big cards and soft colors.
-->
<template>
  <div>
    <!-- One white bar. The lines between the numbers are the gray behind it, so they stay right when it wraps. -->
    <div class="grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-gray-200 bg-gray-200 md:flex">
      <component
        :is="t.list ? 'button' : 'div'"
        v-for="(t, i) in tiles"
        :key="t.label"
        :type="t.list ? 'button' : undefined"
        class="flex min-w-0 flex-col items-start bg-white px-2 py-1.5 text-left sm:px-3 md:flex-1 xl:px-4"
        :class="[t.key === 'headcount' ? 'md:flex-[1.5]' : '', t.list ? 'hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600' : '', i === tiles.length - 1 ? (viewOnly ? 'max-md:col-span-3' : 'max-md:col-span-2') : '']"
        @click="t.list && (open = t.key)"
      >
        <span class="text-xl font-bold leading-7 tabular-nums" :class="t.key === 'headcount' ? 'text-blue-700' : 'text-gray-900'">{{ failed && t.key !== 'team' ? '—' : t.value }}</span>
        <span class="text-xs leading-tight sm:text-[13px]" :class="t.key === 'headcount' ? 'font-semibold text-gray-900' : 'text-gray-600'">{{ t.label }}<span v-if="t.sub && !failed" class="block font-normal text-gray-600 xl:ml-1 xl:inline">{{ t.sub }}</span></span>
      </component>
    </div>

    <UiModal v-if="shown" :title="`${shown.label}: ${shown.value}`" size="lg" close-on-backdrop @close="open = ''">
      <p v-if="shown.key === 'headcount'" class="mb-3 text-sm text-gray-700">{{ people(count.here.length) }}<template v-if="checkedIn !== null">, {{ checkedIn }} checked in so far</template>.</p>
      <p v-if="!shown.list!.length" class="text-sm text-gray-600">Nobody.</p>
      <div v-for="g in groups" :key="g.name" class="mb-3">
        <h4 class="mb-1 text-sm font-semibold text-gray-900">{{ g.name }} <span class="font-normal text-gray-600">· {{ people(g.people.length) }}</span></h4>
        <ul class="divide-y divide-gray-200 border-y border-gray-200 text-sm">
          <li v-for="p in g.people" :key="p.id" class="flex justify-between gap-3 py-1.5">
            <span>{{ p.name }}</span>
            <span class="text-right text-gray-600">{{ p.note }}<strong v-if="amount(p)" class="ml-3 text-gray-900">{{ amount(p) }}</strong></span>
          </li>
        </ul>
      </div>
      <template #footer><button type="button" data-autofocus class="btn-line" @click="open = ''">Close</button></template>
    </UiModal>
  </div>
</template>

<script setup lang="ts">
import type { DayHeadcount, DayPerson } from '~/utils/dayHeadcount'

const props = defineProps<{
  count: DayHeadcount
  shifts: any[]
  unassigned: DayPerson[]
  isToday: boolean
  viewOnly: boolean
  /** People marked Here at today's stand-ups, once attendance has been taken. */
  checkedIn: number | null
  /** Time off couldn't be read, so nothing that depends on it can be trusted. */
  failed: boolean
}>()

const open = ref('')
const number = (n: number) => String(Math.round(n * 10) / 10)
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`
const inUse = computed(() => props.shifts.filter((s) => props.count.here.some((p) => p.shiftId === s.id)))

interface Tile { key: string; label: string; value: string; sub?: string; list?: DayPerson[] }
const tiles = computed<Tile[]>(() => {
  const { totals, team, onLeave, offToday, here } = props.count
  return [
    { key: 'team', label: 'Team', value: number(totals.team), list: team },
    ...(props.viewOnly ? [] : [{ key: 'leave', label: 'On leave', value: number(totals.onLeave), list: onLeave }]),
    { key: 'off', label: props.isToday ? 'Hours off today' : 'Hours off', value: number(totals.hoursOff), list: [...offToday, ...here].filter((p) => p.hoursOff > 0) },
    { key: 'headcount', label: 'Headcount', value: number(totals.headcount), sub: `(${people(here.length)})`, list: here },
    { key: 'labor', label: 'Labor hours', value: number(totals.labor) },
    { key: 'unassigned', label: 'Unassigned', value: String(props.unassigned.length), list: props.unassigned },
    { key: 'shifts', label: 'Shifts', value: String(inUse.value.length) },
  ]
})

const shown = computed(() => tiles.value.find((t) => t.key === open.value && t.list) ?? null)
/** Beside a name: the hours off, or that they count for less than one. */
const amount = (p: DayPerson): string =>
  open.value === 'off' ? `${number(p.hoursOff)} h` : open.value !== 'unassigned' && p.counts !== 1 ? number(p.counts) : ''
/** By shift, in the page's order, then anyone without one. */
const groups = computed(() => {
  const list = [...(shown.value?.list ?? [])].sort((a, b) => a.name.localeCompare(b.name))
  return [...props.shifts.map((s) => ({ name: s.name, people: list.filter((p) => p.shiftId === s.id) })), { name: 'No shift', people: list.filter((p) => !p.shiftId) }].filter((g) => g.people.length)
})
</script>
