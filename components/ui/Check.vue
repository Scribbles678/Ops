<!--
  A tick box, or one choice of several (type="radio"), with its words beside it. The whole
  line can be pressed. `hint` is one short line under it; the slot replaces the label when it
  needs more than words. docs/UI-STANDARD.md.
-->
<template>
  <label class="flex min-h-[44px] items-start gap-2.5 py-2.5 sm:min-h-[36px] sm:py-1.5" :class="disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'">
    <input
      v-bind="$attrs"
      :type="type"
      :checked="type === 'radio' ? modelValue === value : !!modelValue"
      :disabled="disabled"
      class="h-5 w-5 shrink-0 cursor-[inherit] accent-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
      @change="emit('update:modelValue', type === 'radio' ? value : ($event.target as HTMLInputElement).checked)"
    />
    <span class="min-w-0 text-sm text-gray-900"><slot>{{ label }}</slot><span v-if="hint" class="block text-[13px] text-gray-600">{{ hint }}</span></span>
  </label>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false })
withDefaults(defineProps<{
  modelValue?: unknown
  label?: string
  hint?: string
  type?: 'checkbox' | 'radio'
  /** What a radio stands for. */
  value?: unknown
  disabled?: boolean
}>(), { modelValue: undefined, label: '', hint: '', type: 'checkbox', value: undefined, disabled: false })
const emit = defineEmits<{ 'update:modelValue': [value: any] }>()
</script>
