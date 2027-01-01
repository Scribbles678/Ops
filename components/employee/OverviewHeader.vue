<!--
  The Employee Overview's person header: who they are, employee or contractor, when
  they started and how long ago, and — if they've left — when, why and who recorded
  it. The facts come from Team Setup (employees, employee_separations, migration 036).
-->
<template>
  <div class="flex min-w-0 items-center gap-3.5">
    <div
      aria-hidden="true"
      class="flex h-12 w-12 flex-none items-center justify-center rounded-full text-[17px] font-bold"
      :class="avatarClass"
    >{{ initials }}</div>
    <div class="min-w-0 space-y-1">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="min-w-0 break-words text-lg font-bold sm:text-xl" :class="employee.isActive ? 'text-gray-900' : 'text-gray-600'">{{ employee.name }}</h2>
        <UiBadge :tone="employee.isContractor ? 'info' : 'none'">{{ employee.isContractor ? 'Contractor' : 'Employee' }}</UiBadge>
        <span v-if="!employee.isActive" class="rounded-full bg-gray-700 px-2.5 py-0.5 text-xs font-semibold text-white">
          {{ employee.left ? 'Left the team' : 'Inactive' }}
        </span>
        <span v-if="leaveNow" class="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800">
          {{ leaveBadge(leaveNow, today) }}
        </span>
      </div>
      <p class="text-[13px] text-gray-600">{{ facts }}</p>
      <p v-if="employee.left?.notes || employee.left?.recordedBy" class="text-[13px] text-gray-600 break-words">
        <template v-if="employee.left.notes">“{{ employee.left.notes }}”</template>
        <template v-if="employee.left.recordedBy"> — recorded by {{ employee.left.recordedBy }}</template>
      </p>
      <ul v-if="leaves.length" class="text-[13px] text-violet-900">
        <li v-for="l in leaves" :key="l.id" class="break-words">
          Leave of absence: {{ l.end_date ? `${leaveDay(l.start_date, true)} to ${leaveDay(l.end_date, true)}` : `from ${leaveDay(l.start_date, true)}, return date not set` }}{{ l.notes ? `. ${l.notes}` : '' }}
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { leaveBadge, leaveDay, leaveState } from '~/utils/leaveDisplay'
import type { OverviewData, OverviewEmployee } from '~/utils/employeeOverview'
import { separationReasonLabel, tenureLabel } from '~/utils/separations'

const props = defineProps<{ employee: OverviewEmployee; leaves: OverviewData['leaves']; today: string }>()

const initials = computed(() => `${props.employee.firstName?.[0] ?? ''}${props.employee.lastName?.[0] ?? ''}`.toUpperCase())
const avatarClass = computed(() =>
  !props.employee.isActive
    ? 'bg-gray-100 text-gray-600'
    : props.employee.isContractor ? 'bg-blue-100 text-blue-800' : 'bg-indigo-100 text-indigo-800'
)

/** A leave running today (an upcoming one is in the box below the header). */
const leaveNow = computed(() =>
  props.employee.isActive ? props.leaves.find((l) => leaveState(l, props.today) === 'current') ?? null : null
)

/** "Started Mar 2, 2026 · 7 months · 12pm shift · Default Team", or how they left. */
const facts = computed(() => {
  const e = props.employee
  const day = (ymd: string) => leaveDay(ymd, true)
  const start = e.startDate
  const parts: string[] = []
  if (!start) parts.push('No start date entered')
  else parts.push(`${start > props.today ? 'Starts' : 'Started'} ${day(start)}`)

  if (e.left) {
    const leaving = e.left.lastDay > props.today
    const after = start && start <= e.left.lastDay ? ` after ${tenureLabel(start, e.left.lastDay)}` : ''
    parts.push(`${leaving ? 'Last day' : 'Left'} ${day(e.left.lastDay)}${leaving ? '' : after}`, separationReasonLabel(e.left.reason))
    return parts.join(' · ')
  }
  if (!e.isActive) {
    parts.push('No leaving date on record')
    return parts.join(' · ')
  }
  if (start && start <= props.today) parts.push(tenureLabel(start, props.today))
  if (e.becameEmployeeOn && !e.isContractor) parts.push(`Contractor until ${day(e.becameEmployeeOn)}`)
  if (e.shift) parts.push(`${e.shift} shift`)
  if (e.teamName) parts.push(e.teamName)
  return parts.join(' · ')
})
</script>
