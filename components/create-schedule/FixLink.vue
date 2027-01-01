<!-- Where a problem is fixed: a tab of this page, or a page of Team Setup. -->
<template>
  <button v-if="fix.fix === 'rules-and-targets' || fix.fix === 'required-assignments'" type="button" class="btn-line" @click="emit('open')">Fix it</button>
  <NuxtLink v-else-if="fix.fix" :to="ELSEWHERE[fix.fix].to" class="link text-sm">{{ ELSEWHERE[fix.fix].label }} →</NuxtLink>
</template>

<script setup lang="ts">
import type { EngineAction, FixPlace } from '~/utils/scheduleEngineV2/types'

defineProps<{ fix: EngineAction }>()
const emit = defineEmits<{ open: [] }>()
const ELSEWHERE: Record<Exclude<FixPlace, 'rules-and-targets' | 'required-assignments'>, { label: string; to: string }> = {
  employees: { label: 'Employees & Training', to: '/details?tab=employees' },
  'job-functions': { label: 'Job Functions', to: '/details?tab=job-functions' },
  shifts: { label: 'Shifts', to: '/details?tab=shifts' },
}
</script>
