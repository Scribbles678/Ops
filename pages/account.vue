<!-- My account: who you are, and your password. Everyone; opened from your name at the bottom of the side menu. -->
<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <UiPageHeader title="My account" />
      <div class="grid items-start gap-4 md:grid-cols-2">
        <section class="panel p-4 sm:p-5" aria-labelledby="account-info-title">
          <h2 id="account-info-title" class="mb-3 text-base font-semibold text-gray-900">Your account</h2>
          <dl class="space-y-3 text-sm text-gray-900">
            <div>
              <dt class="text-[13px] text-gray-600">Name</dt>
              <dd>{{ user?.full_name || '—' }}</dd>
              <!-- Not yours to change on purpose: the change log records this name next to
                   everything a person approves or deletes. -->
              <dd class="text-[13px] text-gray-600"><template v-if="canManageTeam(user)">Change it in <NuxtLink to="/users" class="link">Users</NuxtLink>.</template><template v-else>Your supervisor can change it.</template></dd>
            </div>
            <div>
              <dt class="text-[13px] text-gray-600">Email you sign in with</dt>
              <dd class="break-words">{{ user?.email }}</dd>
            </div>
            <div>
              <dt class="text-[13px] text-gray-600">Team</dt>
              <dd>{{ teamName || teamError || (user?.team_id ? '…' : 'No team') }}</dd>
              <!-- More than one team (or a Super Admin): the side menu changes it, in this
                   browser only; the home team is where sign-in starts. -->
              <dd v-if="myTeams.length > 1" class="text-[13px] text-gray-600">Change it in the menu on the left. You sign in to {{ homeTeamName || '—' }}.</dd>
            </div>
            <div>
              <dt class="text-[13px] text-gray-600">Role</dt>
              <dd class="flex items-center gap-1">
                {{ roleLabel(role) }}
                <AccountRoleHelp v-if="role" :role="role" :access="role === 'viewer' ? myTeams.map((t) => ({ ...t, pages: t.pages ?? [] })) : null" />
              </dd>
              <dd v-if="!role" class="mt-2 rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-orange-900">
                This account has no role yet, so it can't open anything. Ask your supervisor to give it one.
              </dd>
            </div>
          </dl>
        </section>

        <section class="panel p-4 sm:p-5" aria-labelledby="password-title">
          <h2 id="password-title" class="text-base font-semibold text-gray-900">Change password</h2>
          <p class="mb-3 text-[13px] text-gray-600">Your other devices are signed out.</p>
          <form class="space-y-3" @submit.prevent="changeOwnPassword">
            <div>
              <label for="current-password" class="field-label">Current password</label>
              <input id="current-password" v-model="current" type="password" autocomplete="current-password" :disabled="changing" class="field" />
            </div>
            <div>
              <label for="new-password" class="field-label">New password</label>
              <input id="new-password" v-model="next" type="password" autocomplete="new-password" :disabled="changing" aria-describedby="new-password-hint" class="field" />
              <p id="new-password-hint" class="mt-1 text-[13px]" :class="next && next.length < MIN_PASSWORD_LENGTH ? 'text-orange-800' : 'text-gray-600'">
                At least {{ MIN_PASSWORD_LENGTH }} characters{{ next && next.length < MIN_PASSWORD_LENGTH ? `: ${MIN_PASSWORD_LENGTH - next.length} more` : '' }}
              </p>
            </div>
            <div>
              <label for="confirm-password" class="field-label">New password again</label>
              <input id="confirm-password" v-model="confirm" type="password" autocomplete="new-password" :disabled="changing" class="field" />
            </div>
            <p v-if="passwordError" role="alert" class="form-error">{{ passwordError }}</p>
            <div class="flex flex-wrap items-center gap-3">
              <button type="submit" :disabled="changing || !!passwordBlocker" class="btn-main">{{ changing ? 'Changing…' : 'Change password' }}</button>
              <span v-if="confirm && passwordBlocker" class="text-[13px] text-orange-800">{{ passwordBlocker }}</span>
            </div>
          </form>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { canManageTeam, roleOf, roleLabel } from '~/utils/roles'

useHead({ title: 'My account' })

/** Same minimum as the server (auth/change-password, admin reset, create user). */
const MIN_PASSWORD_LENGTH = 8

const { user, myTeams, changePassword, sessionEnded } = useAuth()
/** The team worked in now; null for an account with none. */
const teamName = ref<string | null>(null)
const homeTeamName = computed(() => myTeams.value.find((t) => t.home)?.name ?? null)
const toast = useToast()

const loadTeam = async () => {
  try {
    teamName.value = (await $fetch<any[]>('/api/teams')).find((t) => t.id === user.value?.team_id)?.name ?? null
    teamError.value = ''
  } catch (err: any) {
    if (err?.statusCode !== 401) teamError.value = "Couldn't load it"
  }
}
const teamError = ref('')
onMounted(loadTeam)
// Signed back in over this page: what failed to load while signed out loads now.
watch(sessionEnded, (ended, was) => { if (was && !ended) loadTeam() })

const role = computed(() => roleOf(user.value))

// ---- Password ------------------------------------------------------------------
const current = ref('')
const next = ref('')
const confirm = ref('')
const changing = ref(false)
const passwordError = ref('')

/** Why the button is off, said beside it once all three boxes are filled; null when it can be pressed. */
const passwordBlocker = computed(() => {
  if (!current.value || !next.value || !confirm.value) return 'Fill in all three boxes'
  if (next.value.length < MIN_PASSWORD_LENGTH) return `The new password needs at least ${MIN_PASSWORD_LENGTH} characters`
  if (next.value !== confirm.value) return "The two new passwords don't match"
  if (next.value === current.value) return 'The new password must be different from the current one'
  return null
})

const changeOwnPassword = async () => {
  if (passwordBlocker.value) return
  passwordError.value = ''
  changing.value = true
  try {
    await changePassword(current.value, next.value)
    current.value = next.value = confirm.value = ''
    toast.success('Password changed. Your other devices were signed out.')
  } catch (err: any) {
    // The server's own words ("Current password is incorrect"), not the raw request text.
    passwordError.value = err.data?.message || err.message || 'The password could not be changed.'
  } finally {
    changing.value = false
  }
}
</script>
