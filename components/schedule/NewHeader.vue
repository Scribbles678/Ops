<!--
  The top of the new Schedule page: title, what's saved and Save; then the day, the two views
  and the colors. What happened to a save is said here, beside the button, not in a window.
-->
<template>
  <div>
    <UiPageHeader title="Schedule" :back="{ to: '/', label: 'Back to Home' }" :actions="actions" class="!mb-3">
      <template #title><UiHelpButton class="ml-1 align-middle" title="What these numbers mean" :how="help" /></template>
      <template #side>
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
      <div class="flex flex-wrap gap-2 max-sm:w-full">
        <button type="button" class="btn-line !px-3" aria-label="The day before" @click="emit('go', move(-1))">←</button>
        <!-- The date opens the browser's own calendar: the box is over the words, unseen. -->
        <label class="btn-line relative min-w-0 cursor-pointer !text-base !font-semibold focus-within:ring-2 focus-within:ring-blue-600 max-sm:flex-1">
          <span class="sr-only">Pick a day: </span>{{ dayText }}
          <input ref="picker" type="date" :value="date" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" @click="openPicker" @change="pick" />
        </label>
        <button type="button" class="btn-line !px-3" aria-label="The day after" @click="emit('go', move(1))">→</button>
        <button type="button" class="btn-line" :disabled="isToday" @click="emit('go', toLocalISO(new Date()))">Today</button>
        <button v-if="canTakeAttendance" type="button" class="btn-line max-sm:w-full" @click="emit('attendance')">Take attendance</button>
      </div>
      <div class="flex flex-wrap items-center gap-x-6 gap-y-2">
        <UiSegments label="View" :options="[{ key: 'people', label: 'People' }, { key: 'jobs', label: 'By job' }]" :model-value="view" @update:model-value="emit('view', $event)" />
        <div v-if="view === 'people'" class="flex items-center gap-2">
          <span class="text-sm text-gray-600 max-sm:hidden">Colors</span>
          <UiSegments label="Colors" :options="[{ key: 'bright', label: 'Bright' }, { key: 'soft', label: 'Soft' }]" :model-value="colors" @update:model-value="emit('colors', $event as 'bright' | 'soft')" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { addDays, toLocalISO } from '~/utils/localDate'
import type { PageAction } from '~/components/ui/PageHeader.vue'

const props = defineProps<{
  date: string
  isToday: boolean
  saveState: { text: string; kind: 'quiet' | 'act' | 'good' | 'bad' | 'busy' }
  help: string[]
  actions: PageAction[]
  view: 'people' | 'jobs'
  colors: 'bright' | 'soft'
  /** Today only, Team Lead and up. */
  canTakeAttendance: boolean
}>()
const emit = defineEmits<{ go: [date: string]; save: []; attendance: []; view: [key: string]; colors: [key: 'bright' | 'soft'] }>()

const TONES = { quiet: 'text-gray-600', busy: 'text-gray-600', act: 'text-orange-900', good: 'text-green-800', bad: 'font-semibold text-red-800' }
const unsaved = computed(() => props.saveState.kind === 'act' || props.saveState.kind === 'bad')

const local = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y!, m! - 1, d!) }
const move = (days: number) => toLocalISO(addDays(local(props.date), days))
const dayText = computed(() => {
  if (!props.date) return ''
  const day = local(props.date)
  return day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(day.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })
})

const picker = ref<HTMLInputElement | null>(null)
const openPicker = () => { try { picker.value?.showPicker() } catch { /* the browser opens it in its own way */ } }
const pick = (e: Event) => {
  const box = e.target as HTMLInputElement, to = box.value
  // Typing a year digit by digit passes through dates like 0002-09-24.
  if (/^(19|20)\d{2}-\d{2}-\d{2}$/.test(to)) emit('go', to)
  box.value = props.date
}
</script>
