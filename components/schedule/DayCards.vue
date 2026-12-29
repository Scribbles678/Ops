<!--
  The Schedule page's cards: Team − On leave − Off today = Today's headcount, then the day's
  labor hours, who has no job yet and the shifts. Press a card to see the names. Every count
  is utils/dayHeadcount.ts. A View only account isn't told who is on leave: they're "Off".
-->
<template>
  <div>
    <div class="grid grid-cols-6 gap-2 xl:flex">
      <template v-for="c in cards" :key="c.label">
        <span v-if="c.sign" class="hidden self-center text-xl text-gray-600 xl:block" aria-hidden="true">{{ c.sign }}</span>
        <component
          :is="c.list ? 'button' : 'div'"
          :type="c.list ? 'button' : undefined"
          class="flex min-w-0 flex-col items-start rounded-lg border px-3 py-2 text-left xl:flex-1"
          :class="[
            c.main ? 'col-span-6 border-blue-700 bg-blue-700 text-white xl:flex-[1.6]' : 'border-gray-200 bg-white text-gray-900',
            c.main ? '' : viewOnly && (c.label === 'Team' || c.sign) ? 'col-span-3' : 'col-span-2',
            c.list ? 'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1' : '',
            c.list && !c.main ? 'hover:border-blue-600' : '', c.list && c.main ? 'hover:bg-blue-800' : '',
          ]"
          @click="c.list && (open = c.label)"
        >
          <span class="text-sm" :class="c.main ? '' : 'text-gray-600'">{{ c.label }}</span>
          <span class="text-2xl font-bold leading-tight">{{ failed && c.needsTimeOff ? '—' : c.value }}</span>
          <span class="text-[13px]" :class="c.main ? '' : 'text-gray-600'">{{ c.sub }}</span>
        </component>
      </template>
    </div>

    <UiModal v-if="shown" :title="`${shown.label}: ${shown.list!.length}`" size="lg" close-on-backdrop @close="open = ''">
      <p v-if="!shown.list!.length" class="text-sm text-gray-600">Nobody.</p>
      <div v-for="g in groups" :key="g.name" class="mb-3">
        <h4 class="mb-1 text-sm font-semibold text-gray-900">{{ g.name }} <span class="font-normal text-gray-600">· {{ g.people.length }}</span></h4>
        <ul class="divide-y divide-gray-200 border-y border-gray-200 text-sm">
          <li v-for="p in g.people" :key="p.id" class="flex justify-between gap-3 py-1.5"><span>{{ p.name }}</span><span class="text-right text-gray-600">{{ p.note }}</span></li>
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
  laborHours: string
  unassigned: DayPerson[]
  ptoHours: string | null
  isToday: boolean
  viewOnly: boolean
  /** People marked Here at today's stand-ups, once attendance has been taken. */
  checkedIn: number | null
  /** Time off couldn't be read, so nothing that depends on it can be trusted. */
  failed: boolean
}>()

const open = ref('')
const hereOn = (id: string) => props.count.here.filter((p) => p.shiftId === id).length
const inUse = computed(() => props.shifts.filter((s) => hereOn(s.id)))

interface Card { label: string; value: string | number; sub: string; sign?: string; main?: boolean; list?: DayPerson[]; needsTimeOff?: boolean }
const cards = computed<Card[]>(() => [
  { label: 'Team', value: props.count.team.length, sub: 'everyone', list: props.count.team },
  ...(props.viewOnly ? [] : [{ label: 'On leave', value: props.count.onLeave.length, sub: 'long-term', sign: '−', list: props.count.onLeave, needsTimeOff: true }]),
  { label: 'Off today', value: props.count.offToday.length, sub: props.ptoHours === null ? 'all day' : `${props.ptoHours} PTO hours`, sign: '−', list: props.count.offToday, needsTimeOff: true },
  {
    label: props.isToday ? "Today's headcount" : 'Headcount', value: props.count.here.length, sign: '=', main: true, list: props.count.here, needsTimeOff: true,
    sub: props.checkedIn !== null ? `${props.checkedIn} checked in so far` : inUse.value.map((s) => `${s.name}: ${hereOn(s.id)}`).join(' · ') || 'nobody',
  },
  { label: 'Labor hours', value: props.laborHours, sub: 'on the floor', needsTimeOff: true },
  { label: 'Unassigned', value: props.unassigned.length, sub: 'no job yet', list: props.unassigned, needsTimeOff: true },
  { label: props.isToday ? 'Shifts today' : 'Shifts', value: inUse.value.length, sub: `of ${props.shifts.length} set up`, needsTimeOff: true },
])

const shown = computed(() => cards.value.find((c) => c.label === open.value && c.list) ?? null)
/** By shift, in the page's order, then anyone without one. */
const groups = computed(() => {
  const list = shown.value?.list ?? []
  return [...props.shifts.map((s) => ({ name: s.name, people: list.filter((p) => p.shiftId === s.id) })), { name: 'No shift', people: list.filter((p) => !p.shiftId) }].filter((g) => g.people.length)
})
</script>
