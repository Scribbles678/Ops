<!-- What happened to a request, and which of the team's rules it passed. -->
<template>
  <div>
    <p class="text-base font-semibold" :class="status === 'approved' ? 'text-green-800' : 'text-red-800'">{{ status === 'approved' ? 'Approved' : 'Not approved' }}</p>
    <p v-if="rejectionReason" class="mt-1 text-sm text-gray-900">{{ rejectionReason }}</p>
    <ul v-if="ruleResults && Object.keys(ruleResults).length > 0" class="panel mt-3 divide-y divide-gray-200 text-sm">
      <li v-for="(passed, rule) in ruleResults" :key="rule" class="flex items-center justify-between gap-3 px-3 py-2">
        <span class="text-gray-900">{{ ruleLabel(String(rule)) }}</span>
        <UiBadge :tone="passed ? 'good' : 'bad'">{{ passed ? 'OK' : 'No' }}</UiBadge>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  status: 'approved' | 'rejected'
  ruleResults: Record<string, boolean> | null
  rejectionReason?: string | null
}>()

const ruleLabels: Record<string, string> = {
  'advance_notice': 'Asked for early enough',
  '24h_advance': 'Asked for a day ahead',
  'max_shift_change_per_week': 'Shift changes in a week',
  'max_leave_on_time_per_week': 'Leave on time in a week',
  'max_pto_hours_per_day': "The team's time off hours that day",
  'max_shift_swaps_per_day': 'Shift changes that day',
  'date_not_blocked': 'The date is open for requests',
}

const ruleLabel = (key: string) => ruleLabels[key] || key
</script>
