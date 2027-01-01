<!-- Who's in and off on the day picked, and whether it already has a schedule. -->
<template>
  <UiLoadState v-if="state !== 'ready'" :state="state" message="Couldn't load who's off and what's scheduled. You can still build: it checks everything again." @retry="load" />
  <div v-else class="space-y-1 text-sm text-gray-900">
    <p>{{ working }} working<template v-if="off.length">, {{ off.length }} off: {{ off.join(', ') }}</template></p>
    <p v-if="swaps.length">{{ swaps.length === 1 ? 'Shift swap' : 'Shift swaps' }}: {{ swaps.join(', ') }}</p>
    <p class="flex flex-wrap items-center gap-x-2 pt-1">
      <template v-if="scheduled"><UiBadge tone="info">Already scheduled</UiBadge> <NuxtLink :to="`/schedule/${date}`" class="link text-sm">Open it</NuxtLink></template>
      <UiBadge v-else>No schedule yet</UiBadge>
    </p>
  </div>
</template>

<script setup lang="ts">
import { dayHeadcount } from '~/utils/dayHeadcount'

const props = defineProps<{ date: string }>()
const emit = defineEmits<{ scheduled: [yes: boolean] }>()

const state = ref<'loading' | 'error' | 'ready'>('loading')
const working = ref(0)
const off = ref<string[]>([])
const swaps = ref<string[]>([])
const scheduled = ref(false)

let team: Promise<[any[], any[]]> | null = null
let latest = 0
const load = async () => {
  const mine = ++latest
  const { date } = props
  state.value = 'loading'
  emit('scheduled', false)
  try {
    // The team doesn't change with the day: asked once.
    team ??= Promise.all([$fetch<any[]>('/api/employees'), $fetch<any[]>('/api/shifts')])
    const [[employees, shifts], pto, swapRows, saved] = await Promise.all([
      team, $fetch<any[]>(`/api/pto/${date}`), $fetch<any[]>(`/api/shift-swaps/${date}`), $fetch<any[]>(`/api/schedule/${date}`),
    ])
    if (mine !== latest) return
    const shiftById = new Map(shifts.map((s) => [s.id, s]))
    const swapTo = new Map(swapRows.map((s) => [s.employee_id, s.swapped_shift_id]))
    const people = employees.filter((e) => e.is_active !== false && !(e.start_date && e.start_date > date))
    const name = new Map(people.map((e) => [e.id, `${e.first_name} ${e.last_name}`]))
    const timeOff: Record<string, any[]> = {}
    for (const p of pto) (timeOff[p.employee_id] ??= []).push(p)
    const day = dayHeadcount({
      employees: people, timeOff, open: true, hasAssignment: () => false,
      shiftOf: (id) => shiftById.get(swapTo.get(id) ?? people.find((e) => e.id === id)?.shift_id) ?? null,
    })
    working.value = day.here.length
    off.value = [...day.offToday, ...day.onLeave].map((p) => name.get(p.id)!)
    swaps.value = [...swapTo].filter(([id]) => name.has(id)).map(([id, shift]) => `${name.get(id)} works ${shiftById.get(shift)?.name ?? 'another shift'}`)
    scheduled.value = saved.length > 0
    emit('scheduled', scheduled.value)
    state.value = 'ready'
  } catch {
    team = null
    if (mine === latest) state.value = 'error'
  }
}
watch(() => props.date, load, { immediate: true })
</script>
