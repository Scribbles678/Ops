<template>
  <section aria-label="Reports">
    <UiSegments v-if="canSeeLog" :model-value="view" class="mb-4" :options="VIEWS" label="Reports views" @update:model-value="setView" />
    <SuppliesYearReports v-if="visited.reports" v-show="view === 'reports'" ref="reports" />
    <SuppliesLogTab v-if="visited.log" v-show="view === 'log'" ref="log" />
  </section>
</template>

<script setup lang="ts">
import { canManageTeam } from '~/utils/roles'

/**
 * Supplies → Reports (docs/SUPPLIES.md): the year's reports, and the change log for
 * Supervisors and up (GET /api/supply-log refuses the coordinator, so they get no
 * segments). ?view=reports (the default) | log.
 */
const { user } = useAuth()
const canSeeLog = computed(() => canManageTeam(user.value))
const VIEWS = [{ key: 'reports', label: 'Reports' }, { key: 'log', label: 'Change log' }]
type View = 'reports' | 'log'

const route = useRoute()
const router = useRouter()
const fromAddress = (): View => (canSeeLog.value && route.query.view === 'log' ? 'log' : 'reports')
const view = ref<View>(fromAddress())
const visited = reactive<Record<View, boolean>>({ reports: view.value === 'reports', log: view.value === 'log' })
const reports = ref<{ load: () => unknown } | null>(null)
const log = ref<{ load: () => unknown } | null>(null)
const load = () => (view.value === 'log' ? log : reports).value?.load()
defineExpose({ load })

const setView = (v: string) => router.replace({ query: { tab: 'reports', view: v } })
// The other tabs keep their own ?view=, so only this one's address counts here.
watch(() => [route.query.tab, route.query.view], () => {
  if (route.query.tab !== 'reports' || view.value === fromAddress()) return
  view.value = fromAddress()
  if (visited[view.value]) load()
  visited[view.value] = true
})
</script>
