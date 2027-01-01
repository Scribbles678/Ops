<!--
  The top of the new Schedule page: title, what's saved and Save; then the day and the two
  views. What happened to a save is said here, beside the button, not in a window.
-->
<template>
  <div>
    <UiPageHeader title="Schedule" :badge="viewOnly ? 'View only' : ''" :back="homeLink(user)" :actions="actions" class="!mb-3">
      <template #title><UiHelpButton class="ml-1 align-middle" title="What these numbers mean" :how="help" /></template>
      <template v-if="!viewOnly" #side>
        <div class="ml-auto flex shrink-0 items-center gap-3">
          <span class="text-right text-sm max-sm:hidden" :class="TONES[saveState.kind]" role="status">{{ saveState.kind === 'bad' ? 'Not saved' : saveState.text }}</span>
          <button type="button" :class="unsaved ? 'btn-main' : 'btn-line'" :disabled="saveState.kind === 'busy'" @click="emit('save')">{{ saveState.kind === 'bad' ? 'Try again' : 'Save' }}</button>
        </div>
      </template>
    </UiPageHeader>
    <!-- On a phone the title needs that room, so it's a line of its own, and only when there is something to say. -->
    <p v-if="saveState.kind !== 'quiet' && saveState.kind !== 'bad'" class="-mt-1 mb-2 text-sm sm:hidden" :class="TONES[saveState.kind]" role="status">{{ saveState.text }}</p>
    <p v-if="saveState.kind === 'bad'" role="alert" class="form-error mb-3">{{ saveState.text }} Your changes are still here.</p>

    <div class="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <UiDateNav :text="dayText" :date="date" unit="day" :is-now="isToday" @move="(by) => emit('go', move(by))" @today="emit('go', toLocalISO(new Date()))" @go="(to) => emit('go', to)">
        <button v-if="canTakeAttendance" type="button" class="btn-line max-sm:w-full" @click="emit('attendance')">Take attendance</button>
      </UiDateNav>
      <UiSegments label="View" :options="[{ key: 'people', label: 'People' }, { key: 'jobs', label: 'By job' }]" :model-value="view" @update:model-value="emit('view', $event)" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { addDays, toLocalISO } from '~/utils/localDate'
import { homeLink } from '~/utils/roles'
import type { PageAction } from '~/components/ui/PageHeader.vue'

const props = defineProps<{
  date: string
  isToday: boolean
  saveState: { text: string; kind: 'quiet' | 'act' | 'good' | 'bad' | 'busy' }
  help: string[]
  actions: PageAction[]
  view: 'people' | 'jobs'
  /** Today only, Team Lead and up. */
  canTakeAttendance: boolean
}>()
const emit = defineEmits<{ go: [date: string]; save: []; attendance: []; view: [key: string] }>()

const { user, viewOnly } = useAuth()

const TONES = { quiet: 'text-gray-600', busy: 'text-gray-600', act: 'text-orange-900', good: 'text-green-800', bad: 'font-semibold text-red-800' }
const unsaved = computed(() => props.saveState.kind === 'act' || props.saveState.kind === 'bad')

const local = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y!, m! - 1, d!) }
const move = (days: number) => toLocalISO(addDays(local(props.date), days))
const dayText = computed(() => {
  if (!props.date) return ''
  const day = local(props.date)
  return day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(day.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
})
</script>
