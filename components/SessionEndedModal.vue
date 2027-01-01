<template>
  <!-- No way out of it but signing in: Escape and the backdrop do nothing. -->
  <UiModal v-if="sessionEnded" :title="onDisplay ? 'This display needs to sign in' : 'Your session ended'" size="sm" layer="front" :busy="busy">
    <form id="session-form" class="space-y-3" @submit.prevent="signIn">
      <p class="text-sm text-gray-700">
        {{ onDisplay
          ? "Sign in with this site's kiosk account."
          : "Sign in again to carry on. This page stays as it is, so anything you haven't saved is still here." }}
      </p>
      <div>
        <label for="session-email" class="field-label">Email</label>
        <input id="session-email" v-model="email" type="email" required autocomplete="username" class="field" />
      </div>
      <div>
        <label for="session-password" class="field-label">Password</label>
        <input id="session-password" v-model="password" type="password" required autocomplete="current-password" class="field" :data-autofocus="email ? '' : undefined" />
      </div>
      <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    </form>
    <template #footer>
      <a href="/login" class="link mr-auto text-sm">Go to the sign-in page</a>
      <button type="submit" form="session-form" :disabled="busy" class="btn-main">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
// Raised by plugins/session.client.ts when an API call returns 401. Signing back in
// here as the same person keeps the page exactly as it was, unsaved edits included
// (the schedule editor guards in-app navigation, not reloads). Anyone else, or the
// same person now on another team, gets a fresh page so no one works on — or saves
// into — a screen that belonged to someone else.
const { user, sessionEnded, login } = useAuth()
const route = useRoute()
const onDisplay = computed(() => route.path === '/display')

const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

watch(sessionEnded, (ended) => {
  if (!ended) return
  email.value = user.value?.email ?? ''
  password.value = ''
  error.value = ''
}, { immediate: true })

const signIn = async () => {
  busy.value = true
  error.value = ''
  const before = user.value
  try {
    const now = await login(email.value.trim().toLowerCase(), password.value, {
      // The wall display runs as its kiosk account. Whoever was already signed in
      // there (a supervisor viewing Display Mode on their own PC) may sign back in.
      kioskOnly: onDisplay.value && !(before && email.value.trim().toLowerCase() === before.email),
      // Carry on in the team this page shows, if this account works in it — an
      // account with several teams would otherwise sign back in to its home team and
      // lose the page (migration 027).
      teamId: before?.team_id ?? null,
    })
    if (!before || now.id !== before.id || now.team_id !== before.team_id) {
      window.location.reload()
      return
    }
    password.value = ''
  } catch (e: any) {
    error.value = e?.data?.message ?? e?.message ?? 'Sign-in failed'
  } finally {
    busy.value = false
  }
}
</script>
