<!--
  The Schedule page's tiles: Team, On leave, Hours off, Headcount, Labor hours, Unassigned,
  Shifts. Press one for the names. Every count is utils/dayHeadcount.ts, in halves. A View only
  account isn't told who is on leave: their hours are simply off. Colors: Michael's pick, Dec 2026.
-->
<template>
  <div>
    <div class="grid grid-cols-2 gap-2 xl:flex" :class="viewOnly ? 'sm:grid-cols-3' : 'sm:grid-cols-4'">
      <component
        :is="t.list ? 'button' : 'div'"
        v-for="(t, i) in tiles"
        :key="t.label"
        :type="t.list ? 'button' : undefined"
        class="flex min-h-[44px] min-w-0 items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left sm:min-h-[36px] xl:flex-auto"
        :class="[t.color, t.list ? 'hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1' : '', i === tiles.length - 1 && !viewOnly ? 'col-span-2' : '']"
        @click="t.list && (open = t.key)"
      >
        <span class="text-sm leading-tight">{{ t.label }}<span v-if="t.sub && !failed" class="block text-[13px] xl:ml-1 xl:inline">{{ t.sub }}</span></span>
        <span class="text-lg font-bold tabular-nums">{{ failed && t.key !== 'team' ? '—' : t.value }}</span>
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

interface Tile { key: string; label: string; value: string; color: string; sub?: string; list?: DayPerson[] }
const tiles = computed<Tile[]>(() => {
  const { totals, team, onLeave, offToday, here } = props.count
  return [
    { key: 'team', label: 'Team', value: number(totals.team), color: 'bg-gray-200 text-gray-800', list: team },
    ...(props.viewOnly ? [] : [{ key: 'leave', label: 'On leave', value: number(totals.onLeave), color: 'bg-violet-100 text-violet-800', list: onLeave }]),
    { key: 'off', label: props.isToday ? 'Hours off today' : 'Hours off', value: number(totals.hoursOff), color: 'bg-red-100 text-red-800', list: [...offToday, ...here].filter((p) => p.hoursOff > 0) },
    { key: 'headcount', label: 'Headcount', value: number(totals.headcount), sub: `(${people(here.length)})`, color: 'bg-blue-100 text-blue-800', list: here },
    { key: 'labor', label: 'Labor hours', value: number(totals.labor), color: 'bg-green-100 text-green-800' },
    { key: 'unassigned', label: 'Unassigned', value: String(props.unassigned.length), color: 'bg-orange-100 text-orange-800', list: props.unassigned },
    { key: 'shifts', label: 'Shifts', value: String(inUse.value.length), color: 'bg-gray-200 text-gray-800' },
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
