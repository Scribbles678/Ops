<!-- The views inside a tab, or an either/or choice: a row of buttons, the chosen one filled in light blue. Wraps on a phone. -->
<template>
  <div class="flex flex-wrap gap-2" role="group" :aria-label="label">
    <button
      v-for="o in options"
      :key="o.key"
      type="button"
      :aria-pressed="modelValue === o.key"
      class="inline-flex min-h-[44px] items-center rounded-lg border px-3 text-sm font-medium sm:min-h-[36px]"
      :class="modelValue === o.key ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-gray-400 bg-white text-gray-800 hover:bg-gray-50'"
      @click="emit('update:modelValue', o.key)"
    >{{ o.label }}<span v-if="o.count != null" class="ml-1.5 tabular-nums">{{ o.count }}</span></button>
  </div>
</template>

<script setup lang="ts">
defineProps<{ options: { key: string; label: string; count?: number | null }[]; modelValue: string; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [key: string] }>()
</script>
