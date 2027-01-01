<template>
  <div class="min-h-screen bg-gray-50">
    <div class="container mx-auto px-4 py-6 md:py-8">
      <!-- Header -->
      <div class="flex items-start justify-between mb-5 gap-4">
        <div>
          <h1 class="text-2xl md:text-3xl font-semibold text-gray-800">Employee Overview</h1>
          <p class="text-sm text-gray-500 mt-1">
            Scheduled work, skills and attendance drawn from schedule history.
          </p>
        </div>
        <div class="flex flex-none flex-col items-stretch gap-2 sm:flex-row-reverse">
          <button v-if="canManageTeam(user)" type="button" class="btn-main" @click="openUpload">Upload errors</button>
          <NuxtLink to="/" class="btn-line">← Back to Home</NuxtLink>
        </div>
      </div>

      <EmployeeOverview ref="overview" v-model:employee-id="employeeId" v-model:period="period" />
      <EmployeeUploadErrors v-if="uploading" :team="teamName" :people="employees" :job-functions="jobFunctions" @changed="overview?.reload()" @close="uploading = false" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { canManageTeam } from '~/utils/roles'
import { OVERVIEW_PERIODS, type OverviewPeriod } from '~/components/employee/Overview.vue'

useHead({ title: 'Employee Overview' })

// The chosen employee and period live in the URL (?employee=…&period=…), so an
// overview can be bookmarked or linked to — the training matrix's per-row
// "Overview" button lands here preselected — and Back/Forward step through
// what was viewed rather than leaving the page.
const route = useRoute()
const { user, myTeams } = useAuth()
const { employees, fetchEmployees } = useEmployees()
const { jobFunctions, fetchJobFunctions } = useJobFunctions()

// The Excel error log (docs/ERROR-LOG.md): the whole team's, so it's the page's button.
const overview = ref<{ reload: () => void } | null>(null)
const uploading = ref(false)
const teamName = computed(() => myTeams.value.find((t) => t.id === user.value?.team_id)?.name ?? 'your team')
const openUpload = async () => {
  await Promise.all([fetchEmployees(false), fetchJobFunctions()])
  uploading.value = true
}
const router = useRouter()

const periodFromQuery = (): OverviewPeriod => {
  const p = String(route.query.period ?? '')
  return OVERVIEW_PERIODS.some((x) => x.key === p) ? (p as OverviewPeriod) : 'all'
}

const employeeId = ref(String(route.query.employee ?? ''))
const period = ref<OverviewPeriod>(periodFromQuery())

watch([employeeId, period], ([emp, per]) => {
  const query: Record<string, string> = {}
  if (emp) query.employee = emp
  if (per !== 'all') query.period = per
  const current = { employee: route.query.employee, period: route.query.period }
  if (current.employee !== (query.employee ?? undefined) || current.period !== (query.period ?? undefined)) {
    router.replace({ query })
  }
})

watch(() => route.query, () => {
  const emp = String(route.query.employee ?? '')
  if (emp !== employeeId.value) employeeId.value = emp
  const per = periodFromQuery()
  if (per !== period.value) period.value = per
})
</script>
