<!--
  The small ⓘ beside a number or a card title: opens a window saying how that number
  is worked out, then the sums with the numbers on screen. Site Metrics
  (components/site-metrics/HelpButton.vue) and the Employee Overview use it; the
  wording lives in utils/siteMetricsHelp.ts.
-->
<template>
  <span class="inline-flex">
    <button
      type="button"
      :aria-label="title"
      :title="title"
      class="inline-flex h-6 w-6 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      @click="open = true"
    >
      <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    </button>
    <UiModal v-if="open" :title="title" size="lg" close-on-backdrop @close="open = false">
      <div class="space-y-2 text-sm text-gray-700">
        <template v-for="(line, i) in how" :key="i">
          <p v-if="typeof line === 'string'">{{ line }}</p>
          <div v-else>
            <p class="font-semibold text-gray-900">{{ line.lead }}</p>
            <ul class="mt-1 list-disc space-y-0.5 pl-5">
              <li v-for="(item, j) in line.items" :key="j">{{ item }}</li>
            </ul>
          </div>
        </template>
      </div>
      <div v-if="numbers?.length" class="mt-4 rounded-md bg-gray-50 px-3 py-2.5">
        <p class="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-600">{{ numbersTitle }}</p>
        <ul class="space-y-1 text-sm tabular-nums text-gray-900">
          <li v-for="(line, i) in numbers" :key="i">{{ line }}</li>
        </ul>
      </div>
      <template #footer>
        <button
          type="button"
          data-autofocus
          class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          @click="open = false"
        >Close</button>
      </template>
    </UiModal>
  </span>
</template>

<script setup lang="ts">
import type { HelpLine } from '~/utils/siteMetricsHelp'

withDefaults(defineProps<{ title: string; how: HelpLine[]; numbers?: string[]; numbersTitle?: string }>(), {
  numbers: () => [],
  numbersTitle: 'This period',
})
const open = ref(false)
</script>
