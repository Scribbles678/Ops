<!-- One headline number: what it is, the number, one line about it. With @click the whole tile is a button that opens what it counts. -->
<template>
  <component
    :is="action ? 'button' : 'div'"
    :type="action ? 'button' : undefined"
    class="panel flex min-w-0 flex-col items-start p-3 text-left sm:p-4"
    :class="action ? 'hover:border-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600' : ''"
    @click="action?.()"
  >
    <span class="text-sm text-gray-600">{{ label }}</span>
    <span class="text-xl font-bold text-gray-900 sm:text-2xl">{{ value }}</span>
    <span v-if="sub" class="text-[13px] font-medium" :class="tone === 'bad' ? 'text-red-800' : tone === 'act' ? 'text-orange-800' : 'text-gray-600'">{{ sub }}</span>
  </component>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ label: string; value: string | number; sub?: string; tone?: 'bad' | 'act' | 'none'; action?: () => void }>(), { sub: '', tone: 'none', action: undefined })
</script>
