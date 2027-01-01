<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <!-- A Supplies Coordinator, or a View only account with just this page, has no home page
           (utils/roles.ts homePath), so they get their account and sign-out here instead. -->
      <UiPageHeader
        title="Supplies"
        :subtitle="site?.name"
        :badge="viewOnly ? 'View only' : ''"
        :back="livesHere ? null : { to: '/', label: 'Home' }"
        :actions="actions"
      />
      <UiLoadState :state="state" :message="loadError" @retry="loadSite" />

      <template v-if="state === 'ready'">
        <UiTabs v-model="activeTab" :tabs="TABS" label="Supplies sections" />
        <!-- Each tab mounts the first time it's opened and then stays (v-show), so
             switching never drops a half-typed form; coming back to one reloads it. -->
        <template v-for="t in TABS" :key="t.key">
          <component :is="t.is" v-if="visited[t.key]" v-show="activeTab === t.key" :ref="(el: any) => (tabRefs[t.key] = el)" :site-name="site?.name" />
        </template>
      </template>

      <SuppliesRequestFormWindow v-if="requestOpen" @close="requestOpen = false" @sent="requestsVersion++" />
      <SuppliesSettingsWindow v-if="settingsOpen" @close="settingsOpen = false" />
      <UiConfirmDialog v-if="loggingOut" title="Log out?" confirm-label="Log out" @confirm="logout()" @cancel="loggingOut = false" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { canLead, homePath } from '~/utils/roles'
import { useSupplyData } from '~/composables/useSupplyData'
import { errorText } from '~/utils/supplyFormat'
import { SuppliesOverviewTab, SuppliesCountTab, SuppliesOrdersTab, SuppliesStockTab, SuppliesReportsTab } from '#components'
import type { PageAction } from '~/components/ui/PageHeader.vue'

/**
 * Supplies Management (docs/SUPPLIES.md) — one site's supplies, shared by every team at
 * the site. Open to the Supplies Coordinator and Super Admins
 * (requireSupplies); middleware/auth.global.ts keeps the coordinator here and sends other
 * leads to /purchase-requests. A View only
 * account given this page sees all five tabs with nothing to press or type in (viewOnly).
 * Five tabs, ?tab=overview (the default) | count | orders | supplies | reports; a tab's
 * own views are ?view= (Orders: to-order | on-the-way | requests | history; Supplies:
 * stock | setup | vendors; Reports: reports | log). Until Dec 2026 there were eight.
 */
useHead({ title: 'Supplies' })

const { user, viewOnly, logout } = useAuth()
const livesHere = computed(() => homePath(user.value) === '/supplies')
const requestOpen = ref(false)
const settingsOpen = ref(false)
const loggingOut = ref(false)
const { requestsVersion } = useSupplyData()

const actions = computed<PageAction[]>(() => [
  ...(state.value === 'ready' && !viewOnly.value ? [{ label: 'Settings', run: () => { settingsOpen.value = true } }] : []),
  // A Super Admin asks the coordinator for things too; the coordinator doesn't ask themself.
  ...(state.value === 'ready' && canLead(user.value) ? [{ label: 'Request a purchase', run: () => { requestOpen.value = true } }] : []),
  ...(livesHere.value ? [{ label: 'My account', to: '/settings' }, { label: 'Log out', run: () => { loggingOut.value = true } }] : []),
])

// Leaving mid-save waits for it; leaving with a failed save asks first.
useLeaveGuard()

const TABS = [
  { key: 'overview', label: 'Overview', is: SuppliesOverviewTab },
  { key: 'count', label: 'Count', is: SuppliesCountTab },
  { key: 'orders', label: 'Orders', is: SuppliesOrdersTab },
  { key: 'supplies', label: 'Supplies', is: SuppliesStockTab },
  { key: 'reports', label: 'Reports', is: SuppliesReportsTab },
]
/** Links from before the eight tabs became five. */
const MOVED: Record<string, { tab: string; view?: string }> = {
  calendar: { tab: 'overview' },
  vendors: { tab: 'supplies', view: 'vendors' },
  requests: { tab: 'orders', view: 'requests' },
  log: { tab: 'reports', view: 'log' },
}
const route = useRoute()
const router = useRouter()
const asked = String(route.query.tab ?? '')
if (MOVED[asked]) router.replace({ query: { ...route.query, ...MOVED[asked] } })
const tabFromQuery = () => {
  const t = String(route.query.tab ?? '')
  return MOVED[t]?.tab ?? (TABS.some((x) => x.key === t) ? t : 'overview')
}
const visited = reactive<Record<string, boolean>>({ [tabFromQuery()]: true })
// Counts typed on this device and never sent (the Wi-Fi went, the tab was closed): the Count
// tab sends them, so have it at work whichever tab is showing.
onMounted(() => { if (localStorage.getItem(`kept:supply-count:${user.value?.id}`)) visited.count = true })
const tabRefs: Record<string, { load?: () => unknown } | null> = {}
// The address holds the tab, so Back goes to the tab before, not out of Supplies.
const activeTab = computed({
  get: tabFromQuery,
  set: (tab: string) => { if (tab !== tabFromQuery()) router.push({ query: viewOf[tab] ? { tab, view: viewOf[tab] } : { tab } }) },
})
/** The view each tab was left on, so coming back to it doesn't start over. */
const viewOf: Record<string, string> = {}
watch(() => route.query, (q) => { if (typeof q.view === 'string') viewOf[tabFromQuery()] = q.view }, { immediate: true })
watch(activeTab, (tab) => {
  if (visited[tab]) tabRefs[tab]?.load?.()
  visited[tab] = true
})
// A tablet left open overnight: catch up when someone looks at it again.
const onVisible = () => { if (document.visibilityState === 'visible') tabRefs[activeTab.value]?.load?.() }
onMounted(() => document.addEventListener('visibilitychange', onVisible))
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible))

const site = ref<{ id: string; name: string; teams: string[] } | null>(null)
const state = ref<'loading' | 'ready' | 'error'>('loading')
const loadError = ref('')
const loadSite = async () => {
  state.value = 'loading'
  try {
    site.value = await $fetch('/api/supplies/site')
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    loadError.value = errorText(err, "Couldn't load this site's supplies.")
    state.value = 'error'
  }
}
onMounted(loadSite)
</script>
