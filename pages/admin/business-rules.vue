<!--
  Staffing Targets and Required Assignments became tabs of Create Schedule in Dec 2026
  (components/create-schedule/). This keeps the old address working for bookmarks.
-->
<script setup lang="ts">
definePageMeta({
  redirect: (to) => ({ path: '/schedule/tomorrow', query: { tab: to.query.open === 'required' ? 'required' : 'targets' } }),
})
</script>

<template>
  <div />
</template>
