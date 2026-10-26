<template>
  <div class="min-h-screen bg-gray-50 py-8">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <!-- Header. A Supplies Coordinator can't reach the home page (utils/roles.ts
           homePath), so they get their account and sign-out here instead. -->
      <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <NuxtLink v-if="!isCoordinator" to="/" class="btn-secondary inline-block mb-3">← Back to Home</NuxtLink>
          <h1 class="text-2xl font-bold text-gray-900">Supplies Management</h1>
          <p v-if="site" class="mt-1 text-sm text-gray-600">
            {{ site.name }} · shared by {{ site.teams.length === 1 ? 'the team' : `all ${site.teams.length} teams` }} at this site: {{ site.teams.join(', ') }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <!-- Supervisors ask the coordinator for things too (phase 6); the coordinator doesn't ask themself -->
          <button
            v-if="canRequest && state === 'ready'"
            type="button"
            class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            @click="requestOpen = true"
          >Request a purchase</button>
          <template v-if="isCoordinator">
          <NuxtLink to="/settings" class="btn-secondary">My account</NuxtLink>
          <button
            type="button"
            class="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
            @click="handleLogout"
          >Logout</button>
          </template>
        </div>
      </div>

      <div v-if="state === 'loading'" class="py-12 text-center text-gray-500">Loading…</div>

      <!-- No site yet (getSiteFilter's 403 says what to do), or any other failure. -->
      <div v-else-if="state === 'error'" role="alert" class="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        {{ loadError }}
      </div>

      <template v-else>
        <div class="mb-5 border-b border-gray-200">
          <nav class="-mb-px flex flex-wrap gap-2 md:gap-4" aria-label="Supplies sections">
            <button
              v-for="t in TABS"
              :key="t.key"
              type="button"
              :aria-current="activeTab === t.key ? 'page' : undefined"
              :class="[
                'py-2 md:py-3 px-1 border-b-2 font-medium text-sm transition',
                activeTab === t.key
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              ]"
              @click="activeTab = t.key"
            >{{ t.label }}</button>
          </nav>
        </div>

        <!-- Each tab mounts the first time it's opened and then stays (v-show), so
             switching tabs never drops a half-typed form. -->
        <SuppliesCalendarTab v-if="visited.calendar" v-show="activeTab === 'calendar'" :ref="(el: any) => (tabRefs.calendar = el)" />
        <SuppliesListTab v-if="visited.supplies" v-show="activeTab === 'supplies'" :site-name="site?.name" />
        <SuppliesCountTab v-if="visited.count" v-show="activeTab === 'count'" />
        <SuppliesOrdersTab v-if="visited.orders" v-show="activeTab === 'orders'" />
        <SuppliesVendorsTab v-if="visited.vendors" v-show="activeTab === 'vendors'" />
        <SuppliesRequestsTab v-if="visited.requests" v-show="activeTab === 'requests'" :ref="(el: any) => (tabRefs.requests = el)" />
        <SuppliesReportsTab v-if="visited.reports" v-show="activeTab === 'reports'" :ref="(el: any) => (tabRefs.reports = el)" />
        <SuppliesLogTab v-if="visited.log" v-show="activeTab === 'log'" :ref="(el: any) => (tabRefs.log = el)" />
      </template>
      <SuppliesRequestFormWindow v-if="requestOpen" @close="requestOpen = false" @sent="requestsVersion++" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { roleOf, canManageTeam, canLead } from '~/utils/roles'
import { useSupplyData } from '~/composables/useSupplyData'

/**
 * Supplies Management (docs/SUPPLIES.md) — one site's supplies, shared by every
 * team at the site. Open to the Supplies Coordinator, Supervisors and Super Admins
 * (requireSupplies); the coordinator is kept here by middleware/auth.global.ts.
 * Tabs are addressed as ?tab=calendar (the default) | supplies | count | orders | vendors
 * | requests | reports | log; the Change log is for Supervisors and Super Admins only.
 */
useHead({ title: 'Supplies Management' })

const { user, logout } = useAuth()
const isCoordinator = computed(() => roleOf(user.value) === 'supplies_coordinator')
const canRequest = computed(() => canLead(user.value))
const requestOpen = ref(false)
const { requestsVersion } = useSupplyData()

// Leaving mid-save waits for it; leaving with a failed save asks first.
useLeaveGuard()

type SuppliesTab = 'calendar' | 'supplies' | 'count' | 'orders' | 'vendors' | 'requests' | 'reports' | 'log'
const TABS = computed(() => {
  const tabs: { key: SuppliesTab; label: string }[] = [
    { key: 'calendar', label: 'Calendar' },
    { key: 'supplies', label: 'Supplies' },
    { key: 'count', label: 'Weekly count' },
    { key: 'orders', label: 'Orders' },
    { key: 'vendors', label: 'Vendors' },
    { key: 'requests', label: 'Purchase requests' },
    { key: 'reports', label: 'Reports' },
  ]
  // The change log is the supervisors' view of the coordinator's work (GET /api/supply-log refuses anyone else).
  if (canManageTeam(user.value)) tabs.push({ key: 'log', label: 'Change log' })
  return tabs
})
const route = useRoute()
const router = useRouter()
const tabFromQuery = (): SuppliesTab => TABS.value.find((t) => t.key === route.query.tab)?.key ?? 'calendar'
const activeTab = ref<SuppliesTab>(tabFromQuery())
const visited = reactive<Record<SuppliesTab, boolean>>({
  calendar: false, supplies: false, count: false, orders: false, vendors: false, requests: false, reports: false, log: false,
})
visited[activeTab.value] = true
// These tabs stay mounted between visits and show what other tabs changed, so coming
// back to one reloads it.
const tabRefs: Partial<Record<SuppliesTab, { load: () => Promise<void> } | null>> = {}
watch(activeTab, (tab) => {
  if (visited[tab]) tabRefs[tab]?.load()
  visited[tab] = true
  if (route.query.tab !== tab) router.replace({ query: { ...route.query, tab } })
})
watch(() => route.query.tab, () => { activeTab.value = tabFromQuery() })

const site = ref<{ id: string; name: string; teams: string[] } | null>(null)
const state = ref<'loading' | 'ready' | 'error'>('loading')
const loadError = ref('')

const loadSite = async () => {
  try {
    site.value = await $fetch('/api/supplies/site')
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    loadError.value = err?.data?.message || err?.message || "Couldn't load this site's supplies."
    state.value = 'error'
  }
}

const handleLogout = async () => {
  if (confirm('Are you sure you want to logout?')) await logout()
}

onMounted(loadSite)
</script>
