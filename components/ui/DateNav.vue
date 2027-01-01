<!--
  Moving through days, weeks or months: ←, what's on screen, →, Today. Pressing what's on
  screen opens the browser's own calendar (`date` is where it starts). docs/UI-STANDARD.md.
-->
<template>
  <div class="flex flex-wrap gap-2 max-sm:w-full">
    <button type="button" class="btn-line !px-3" :aria-label="`The ${unit} before`" @click="emit('move', -1)">←</button>
    <!-- The box is over the words, unseen. -->
    <label class="btn-line relative cursor-pointer !text-base !font-semibold focus-within:ring-2 focus-within:ring-blue-600 max-sm:flex-1 max-sm:!px-2">
      <span class="sr-only">Pick a day: </span>{{ text }}
      <input ref="picker" type="date" :value="date" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" @click="openPicker" @change="pick" />
    </label>
    <button type="button" class="btn-line !px-3" :aria-label="`The ${unit} after`" @click="emit('move', 1)">→</button>
    <button type="button" class="btn-line" :disabled="isNow" @click="emit('today')">Today</button>
    <slot />
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ text: string; date: string; unit: 'day' | 'week' | 'month'; /** Today is already on screen. */ isNow: boolean }>()
const emit = defineEmits<{ move: [by: 1 | -1]; today: []; go: [date: string] }>()

const picker = ref<HTMLInputElement | null>(null)
const openPicker = () => { try { picker.value?.showPicker() } catch { /* the browser opens it in its own way */ } }
const pick = (e: Event) => {
  const box = e.target as HTMLInputElement, to = box.value
  // Typing a year digit by digit passes through dates like 0002-09-24.
  if (/^(19|20)\d{2}-\d{2}-\d{2}$/.test(to)) emit('go', to)
  box.value = props.date
}
</script>
