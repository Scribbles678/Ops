<!-- Work and errors: the error rate by job beside the team's, the errors themselves, and the jobs on the schedule. -->
<template>
  <div class="grid items-start gap-4 lg:grid-cols-2">
    <section class="panel p-4">
      <div class="mb-2 flex items-center justify-between gap-3">
        <h3 class="text-base font-semibold text-gray-900">Errors</h3>
        <button type="button" class="link text-sm" @click="emit('log')">Log an error</button>
      </div>
      <EmployeeErrorRate :rate="data.performance.rate" />
      <h4 class="mt-4 border-t border-gray-200 pt-3 text-sm font-semibold text-gray-900">Latest errors</h4>
      <p v-if="!errors.length" class="mt-1 text-sm text-gray-600">No errors logged in this period.</p>
      <ul v-else class="divide-y divide-gray-200">
        <li v-for="e in all ? errors : errors.slice(0, FIRST_ERRORS)" :key="e.id" class="flex items-start justify-between gap-3 py-2 text-sm text-gray-900">
          <p class="min-w-0 break-words"><b>{{ dayName(e.error_date) }}</b> {{ nameOf(e) }}<span class="block text-gray-600">{{ [e.error_type, e.notes, e.delivery_number && `Delivery ${e.delivery_number}`].filter(Boolean).join(' · ') }}</span></p>
          <button type="button" class="link flex-none" :aria-label="`Remove the error from ${dayName(e.error_date)}`" @click="emit('remove', removeError(e))">Remove</button>
        </li>
      </ul>
      <button v-if="errors.length > FIRST_ERRORS" type="button" class="link text-sm" @click="all = !all">{{ all ? 'Show fewer' : `Show all ${errors.length}` }}</button>
    </section>
    <EmployeeJobsWorked :data="data" />
  </div>
</template>

<script setup lang="ts">
import { dayName, type LoggedError, type OverviewData, type Removal } from '~/utils/employeeOverview'

const FIRST_ERRORS = 3
const props = defineProps<{ data: OverviewData }>()
const emit = defineEmits<{ log: []; remove: [what: Removal] }>()
const errors = computed(() => props.data.performance.errors)
const all = ref(false)
watch(() => props.data.employee.id, () => { all.value = false })

const nameOf = (e: LoggedError) => `${e.job_function_name || e.log_operation || 'No job'}${e.error_count > 1 ? ` ×${e.error_count}` : ''}`
const removeError = (e: LoggedError): Removal => ({
  title: 'Remove this error?', message: 'It comes off the list and out of the rate. This cannot be undone.',
  detail: [dayName(e.error_date), nameOf(e), e.error_type].filter(Boolean).join(', '), sub: e.notes || (e.logged_by ? `Logged by ${e.logged_by}` : undefined), url: `/api/performance/errors/${e.id}`,
})
</script>
