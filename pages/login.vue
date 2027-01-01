<template>
  <SignInCard title="Sign in">
    <form class="space-y-4" @submit.prevent="handleLogin">
      <div>
        <label for="email" class="field-label">Email</label>
        <input id="email" v-model="email" type="email" required autocomplete="email" class="field" :disabled="loading" />
      </div>
      <div>
        <label for="password" class="field-label">Password</label>
        <div class="flex gap-2">
          <input id="password" v-model="password" :type="showPassword ? 'text' : 'password'" required autocomplete="current-password" class="field" :disabled="loading" />
          <button type="button" class="btn-line" :aria-label="showPassword ? 'Hide the password' : 'Show the password'" @click="showPassword = !showPassword">{{ showPassword ? 'Hide' : 'Show' }}</button>
        </div>
      </div>
      <p v-if="error" role="alert" class="form-error">{{ error }}</p>
      <button type="submit" :disabled="loading || !email || !password" class="btn-main w-full">{{ loading ? 'Signing in…' : 'Sign in' }}</button>
    </form>
    <p class="mt-4 text-center"><NuxtLink to="/reset-password" class="link text-sm">Forgot your password?</NuxtLink></p>
    <p class="mt-4 text-center text-[13px] text-gray-600">Need an account? Ask your supervisor. Authorized personnel only: all access is logged.</p>
  </SignInCard>
</template>

<script setup lang="ts">
import { homePath } from '~/utils/roles'

// Prevent this page from being indexed
useHead({
  title: 'Sign in',
  meta: [
    { name: 'robots', content: 'noindex, nofollow' }
  ]
})

// Redirect if already authenticated (a kiosk goes straight to the display board, a
// Supplies Coordinator to Supplies Management — utils/roles.ts homePath)
const { user, login } = useAuth()
if (user.value) {
  await navigateTo(homePath(user.value))
}

// State
const email = ref('')
const password = ref('')
const showPassword = ref(false)
const loading = ref(false)
const error = ref('')

// Handle login (uses custom JWT auth via /api/auth/login)
async function handleLogin() {
  error.value = ''

  if (!email.value || !password.value) {
    error.value = 'Please enter your email and password'
    return
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(email.value)) {
    error.value = 'Please enter a valid email address'
    return
  }

  loading.value = true

  try {
    const loggedIn = await login(email.value.trim().toLowerCase(), password.value)
    await navigateTo(homePath(loggedIn))
  } catch (err: any) {
    const msg = err?.data?.message ?? err?.message ?? 'An unexpected error occurred.'
    if (msg.includes('Invalid') || msg.includes('credentials')) {
      error.value = 'Invalid email or password'
    } else if (msg.includes('inactive')) {
      error.value = 'Account is inactive. Please contact your administrator.'
    } else {
      error.value = msg
    }
  } finally {
    loading.value = false
  }
}
</script>
