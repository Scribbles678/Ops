<!-- A page's sections: one underlined row, six at most, so it fits a phone. `short` is a tab's name there, when its whole name is too long. docs/UI-STANDARD.md. -->
<template>
  <nav class="mb-4 flex gap-1.5 border-b border-gray-300 min-[360px]:gap-3 min-[390px]:gap-4 lg:gap-7" :aria-label="label">
    <button
      v-for="t in tabs"
      :key="t.key"
      type="button"
      :aria-current="modelValue === t.key ? 'page' : undefined"
      class="-mb-px min-h-[44px] border-b-2 text-sm font-medium"
      :class="modelValue === t.key ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-600 hover:border-gray-400 hover:text-gray-900'"
      @click="emit('update:modelValue', t.key)"
    ><template v-if="t.short"><span class="sm:hidden">{{ t.short }}</span><span class="max-sm:hidden">{{ t.label }}</span></template><template v-else>{{ t.label }}</template></button>
  </nav>
</template>

<script setup lang="ts">
defineProps<{ tabs: { key: string; label: string; short?: string }[]; modelValue: string; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [key: string] }>()
</script>
