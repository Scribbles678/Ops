<!--
  Back to Home at the top of a page. A View only account that was given just this page has
  no home page to go back to (homePath in utils/roles.ts), so it gets its account and
  sign-out here instead.
-->
<template>
  <div class="flex flex-wrap gap-2">
    <template v-if="homePath(user).startsWith(path)">
      <NuxtLink to="/settings" class="btn-line">My account</NuxtLink>
      <button type="button" class="btn-line" @click="loggingOut = true">Log out</button>
      <UiConfirmDialog v-if="loggingOut" title="Log out?" confirm-label="Log out" @confirm="logout()" @cancel="loggingOut = false" />
    </template>
    <NuxtLink v-else to="/" class="btn-secondary inline-block" :class="small ? 'text-sm px-3 py-1.5' : ''">← Back to Home</NuxtLink>
  </div>
</template>

<script setup lang="ts">
import { homePath } from '~/utils/roles'

/** path: the page it's on. small: the Schedule page's tighter buttons. */
defineProps<{ path: string; small?: boolean }>()
const { user, logout } = useAuth()
const loggingOut = ref(false)
</script>
