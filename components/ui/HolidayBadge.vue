<!--
  A holiday, on any calendar: a dark strip with its name, so nobody takes the day for an
  empty working day. The days are the site's closed days (server/utils/closedDays.ts).
  `short` is for cells too narrow for a name: they say "Holiday" on a phone.
-->
<template>
  <span class="block rounded bg-gray-700 px-0.5 py-0.5 min-[360px]:px-1.5 text-xs font-semibold leading-snug text-white">
    <template v-if="short"><span class="sr-only">{{ name }}</span><span class="sm:hidden" aria-hidden="true">Holiday</span><span class="hidden break-words sm:inline" aria-hidden="true">{{ name }}</span></template>
    <template v-else>{{ name }}</template>
  </span>
</template>

<script setup lang="ts">
defineProps<{ name: string; short?: boolean }>()
</script>
