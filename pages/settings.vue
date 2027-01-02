<!--
  Settings was split in Jan 2027: My account is its own page, Request rules is a tab of Team
  Setup, and Users and Teams are the Users page. This keeps old links and bookmarks working.
-->
<script setup lang="ts">
definePageMeta({
  redirect: (to) => {
    const tab = to.hash === '#user-management' ? 'users' : to.query.tab
    if (tab === 'rules') return { path: '/details', query: { tab: 'request-rules' }, hash: '' }
    if (tab === 'users' || tab === 'teams') return { path: '/users', query: tab === 'teams' ? { tab } : {}, hash: '' }
    return { path: '/account', query: {}, hash: '' }
  },
})
</script>

<template>
  <div />
</template>
