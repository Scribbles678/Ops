<!-- Users: who can sign in, and as what. Supervisors and up. A Super Admin has the teams and sites here too, on a second tab. -->
<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <UiPageHeader title="Users" />
      <UiTabs v-if="isSuperAdmin" v-model="activeTab" :tabs="TABS" label="Users" />

      <!-- v-show: a tab stays as it was left, its search and filter included. -->
      <UsersTab v-show="activeTab === 'users'" :users="users" :teams="teams" :state="usersState" :load-error="usersError" @changed="loadUsers" @retry="loadUsers" />
      <UsersTeamsTab v-if="isSuperAdmin" v-show="activeTab === 'teams'" :teams="teams" :users="users" @changed="reload" />
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * The accounts, and for a Super Admin the teams and sites (?tab=teams). Until Jan 2027 these were
 * two of Settings' four tabs; the other two are My account (pages/account.vue) and Team Setup's
 * Request rules. middleware/auth.global.ts keeps everyone below a Supervisor out.
 */
useHead({ title: 'Users' })

const TABS = [
  { key: 'users', label: 'Users' },
  { key: 'teams', label: 'Teams' },
]
const route = useRoute()
const router = useRouter()
const { user, sessionEnded } = useAuth()
const toast = useToast()
const isSuperAdmin = computed(() => !!user.value?.is_super_admin)

const tabFromRoute = () => (isSuperAdmin.value && route.query.tab === 'teams' ? 'teams' : 'users')
const activeTab = ref(tabFromRoute())
watch(activeTab, (tab) => { if (tabFromRoute() !== tab) router.replace({ query: { ...route.query, tab } }) })
watch(() => route.query.tab, () => { activeTab.value = tabFromRoute() })

/** One list of each, shared by both tabs: Teams counts the accounts in a team. */
const teams = ref<any[]>([])
const loadTeams = async () => {
  try {
    teams.value = await $fetch<any[]>('/api/teams')
  } catch (err: any) {
    if (err?.statusCode !== 401) toast.error(`Couldn't load the teams: ${err.data?.message || err.message}`)
  }
}

const users = ref<any[]>([])
const usersState = ref<'loading' | 'ready' | 'error'>('loading')
const usersError = ref('')
const loadUsers = async () => {
  try {
    users.value = await $fetch<any[]>('/api/admin/users')
    usersState.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    // After the first load, keep the list on screen and say so instead.
    if (usersState.value === 'ready') toast.error(`Couldn't refresh the user list: ${err.data?.message || err.message}`)
    else {
      usersError.value = err.data?.message || err.message || 'unknown error'
      usersState.value = 'error'
    }
  }
}
const reload = () => Promise.all([loadTeams(), loadUsers()])

onMounted(reload)
// Signed back in over this page (a password reset signs people out mid-work): what
// failed to load while signed out loads now.
watch(sessionEnded, (ended, was) => { if (was && !ended) reload() })
</script>
