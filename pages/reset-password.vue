<template>
  <!-- Step 1: ask for the link. Step 2: the link was opened (token in the address). -->
  <SignInCard v-if="!hasToken" title="Forgot your password?">
    <!-- Without email on this site no link can be sent; this page used to promise
         one anyway, and nothing ever arrived. -->
    <div v-if="emailLinks === false" class="space-y-4">
      <p class="text-sm text-gray-700">
        This site can't send email. Ask your supervisor to set a new password for you
        (on the Users page), then sign in with it.
      </p>
      <NuxtLink to="/login" class="btn-main w-full">Back to sign in</NuxtLink>
    </div>
    <form v-else class="space-y-4" @submit.prevent="requestReset">
      <p class="text-sm text-gray-700">We'll email you a link to set a new one.</p>
      <div>
        <label for="email" class="field-label">Email</label>
        <input id="email" v-model="email" type="email" required autocomplete="email" class="field" />
      </div>
      <p v-if="requestMessage && requestSuccess" role="status" class="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">{{ requestMessage }}</p>
      <p v-else-if="requestMessage" role="alert" class="form-error">{{ requestMessage }}</p>
      <button type="submit" :disabled="requesting || !email" class="btn-main w-full">{{ requesting ? 'Sending…' : 'Send the link' }}</button>
      <p class="text-center"><NuxtLink to="/login" class="link text-sm">Back to sign in</NuxtLink></p>
    </form>
  </SignInCard>

  <SignInCard v-else title="Set a new password">
    <form class="space-y-4" @submit.prevent="submitNewPassword">
      <template v-if="!resetSuccess">
        <div>
          <label for="new-password" class="field-label">New password (8 characters or more)</label>
          <div class="flex gap-2">
            <input id="new-password" v-model="newPassword" :type="showPassword ? 'text' : 'password'" required minlength="8" autocomplete="new-password" class="field" />
            <button type="button" class="btn-line" :aria-label="showPassword ? 'Hide the passwords' : 'Show the passwords'" @click="showPassword = !showPassword">{{ showPassword ? 'Hide' : 'Show' }}</button>
          </div>
        </div>
        <div>
          <label for="confirm-password" class="field-label">Type it again</label>
          <input id="confirm-password" v-model="confirmPassword" :type="showPassword ? 'text' : 'password'" required autocomplete="new-password" class="field" />
          <p v-if="confirmPassword && confirmPassword !== newPassword" class="mt-1 text-[13px] text-orange-900">Not the same yet.</p>
        </div>
      </template>
      <p v-if="resetMessage && resetSuccess" role="status" class="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">{{ resetMessage }}</p>
      <p v-else-if="resetMessage" role="alert" class="form-error">{{ resetMessage }}</p>
      <NuxtLink v-if="resetSuccess" to="/login" class="btn-main w-full">Sign in</NuxtLink>
      <template v-else>
        <button
          type="submit"
          :disabled="resetting || newPassword !== confirmPassword || newPassword.length < 8"
          class="btn-main w-full"
        >{{ resetting ? 'Saving…' : 'Save' }}</button>
        <p class="text-center"><NuxtLink to="/reset-password" class="link text-sm">Get a new link</NuxtLink></p>
      </template>
    </form>
  </SignInCard>
</template>

<script setup lang="ts">
useHead({
  title: 'Reset your password',
  meta: [{ name: 'robots', content: 'noindex, nofollow' }]
})

const route = useRoute()

const hasToken = computed(() => !!route.query.token)

const email = ref('')
const requesting = ref(false)
const requestMessage = ref('')
const requestSuccess = ref(false)

const newPassword = ref('')
const confirmPassword = ref('')
const showPassword = ref(false)
const resetting = ref(false)
const resetMessage = ref('')
const resetSuccess = ref(false)

const token = computed(() => (route.query.token as string) || '')

// Can this site email a reset link? null until asked; a failed check shows the form.
const emailLinks = ref<boolean | null>(null)
onMounted(async () => {
  try {
    emailLinks.value = (await $fetch<{ emailLinks: boolean }>('/api/auth/reset-options')).emailLinks
  } catch {
    emailLinks.value = null
  }
})

async function requestReset() {
  requesting.value = true
  requestMessage.value = ''
  try {
    const res = await $fetch<{ emailLinks?: boolean }>('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: email.value.trim().toLowerCase() }
    })
    if (res.emailLinks === false) {
      emailLinks.value = false
      return
    }
    requestSuccess.value = true
    requestMessage.value = "If that email is registered, you'll receive a reset link shortly. Check your inbox and spam folder."
  } catch (err: any) {
    requestSuccess.value = false
    requestMessage.value = err.data?.message || err.message || 'Something went wrong. Try again later.'
  } finally {
    requesting.value = false
  }
}

async function submitNewPassword() {
  if (newPassword.value !== confirmPassword.value) {
    resetMessage.value = 'Passwords do not match'
    return
  }
  if (newPassword.value.length < 8) {
    resetMessage.value = 'Password must be at least 8 characters'
    return
  }

  resetting.value = true
  resetMessage.value = ''
  try {
    await $fetch('/api/auth/reset-password', {
      method: 'POST',
      body: { token: token.value, new_password: newPassword.value }
    })
    resetSuccess.value = true
    resetMessage.value = 'Password has been reset. You can sign in with it now.'
  } catch (err: any) {
    resetSuccess.value = false
    resetMessage.value = err.data?.message || err.message || 'Invalid or expired link. Please request a new reset.'
  } finally {
    resetting.value = false
  }
}
</script>
