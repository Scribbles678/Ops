<!--
  A status in a word. The tone never says anything the word doesn't:
  good = done or fine, act = someone should do something, bad = overdue or out,
  info = under way, none = just a fact. docs/UI-STANDARD.md.
-->
<template>
  <span class="inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium" :class="TONES[tone]"><slot /></span>
</template>

<script setup lang="ts">
export type BadgeTone = 'good' | 'act' | 'bad' | 'info' | 'none'
withDefaults(defineProps<{ tone?: BadgeTone }>(), { tone: 'none' })
const TONES: Record<BadgeTone, string> = {
  good: 'bg-green-100 text-green-900',
  act: 'bg-orange-100 text-orange-900',
  bad: 'bg-red-100 text-red-900',
  info: 'bg-blue-100 text-blue-900',
  none: 'bg-gray-100 text-gray-800',
}
</script>
