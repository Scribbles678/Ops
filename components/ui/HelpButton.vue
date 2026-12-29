<!--
  The ⓘ: the one way this app explains something (docs/UI-STANDARD.md). It sits beside a
  number, a title or a box and opens a window with a few plain lines, then the sums with
  the numbers on screen. Never a hover tooltip: a tablet has no hover. Site Metrics' and
  the Employee Overview's wording is in utils/siteMetricsHelp.ts, the roles' in
  utils/roleHelp.ts. The slot is for a window that needs more than lines.
  The icon stays small; the area that takes a tap is 44 px on a phone, 36 px from 640 px.
-->
<template>
  <span class="inline-flex">
    <button
      type="button"
      :aria-label="title"
      class="relative inline-flex h-6 w-6 items-center justify-center rounded-full text-gray-600 after:absolute after:-inset-2.5 after:content-[''] hover:bg-gray-100 hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:after:-inset-1.5"
      @click.prevent.stop="show"
    >
      <svg class="h-[18px] w-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    </button>
    <!-- In the page's body, not where the icon sits: a table cell's or a form's styles don't belong in it. -->
    <Teleport to="body">
    <UiModal v-if="open" :title="title" :size="size" layer="top" close-on-backdrop @close="open = false">
      <div class="space-y-2 text-sm text-gray-700">
        <slot>
          <template v-for="(line, i) in how" :key="i">
            <p v-if="typeof line === 'string'">{{ line }}</p>
            <div v-else>
              <p class="font-semibold text-gray-900">{{ line.lead }}</p>
              <ul class="mt-1 list-disc space-y-0.5 pl-5">
                <li v-for="(item, j) in line.items" :key="j">{{ item }}</li>
              </ul>
            </div>
          </template>
        </slot>
      </div>
      <div v-if="numbers?.length" class="mt-4 rounded-md bg-gray-50 px-3 py-2.5">
        <p class="mb-1 text-[13px] font-semibold text-gray-600">{{ numbersTitle }}</p>
        <ul class="space-y-1 text-sm tabular-nums text-gray-900">
          <li v-for="(line, i) in numbers" :key="i">{{ line }}</li>
        </ul>
      </div>
      <template #footer>
        <button type="button" data-autofocus class="btn-line" @click="open = false">Close</button>
      </template>
    </UiModal>
    </Teleport>
  </span>
</template>

<script setup lang="ts">
import type { HelpLine } from '~/utils/siteMetricsHelp'

withDefaults(defineProps<{ title: string; how?: readonly HelpLine[]; numbers?: string[]; numbersTitle?: string; /** xl: for a table. */ size?: 'lg' | 'xl' }>(), {
  how: () => [],
  numbers: () => [],
  numbersTitle: 'This period',
  size: 'lg',
})
const emit = defineEmits<{ opened: [] }>()
const open = ref(false)
const show = () => {
  open.value = true
  emit('opened')
}
</script>
