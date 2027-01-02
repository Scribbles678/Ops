<!-- The Employee Overview's first tab: what may need something done, then the latest of everything. -->
<template>
  <div class="space-y-4">
    <section v-if="data.standUps?.toLookAt.length" class="panel p-4">
      <h3 class="text-base font-semibold text-gray-900">To look at</h3>
      <p class="text-[13px] text-gray-600">From the last {{ LOOK_BACK_DAYS }} days</p>
      <ul class="divide-y divide-gray-200">
        <li v-for="s in data.standUps.toLookAt" :key="s.id" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-sm text-gray-900">
          <p class="min-w-0">
            <b>{{ dayLabel(s.date) }}</b> {{ standUpText(s.meaning) }}<template v-if="s.meaning.kind === 'late'">, no point given</template>
            <template v-else>, and nothing recorded for the day <span class="text-gray-600">(so it isn't in the absence rate yet)</span></template>
          </p>
          <button v-if="s.meaning.kind === 'late'" type="button" class="btn-line" :aria-label="`Give a point for ${dayLabel(s.date)}`" @click="emit('point', pointForStandUp(s))">Give a point</button>
          <button v-else type="button" class="btn-line" :aria-label="`Record a call-in for ${dayLabel(s.date)}`" @click="emit('callIn', s.date)">Record a call-in</button>
        </li>
      </ul>
    </section>

    <div class="grid items-start gap-4 lg:grid-cols-2">
      <section class="panel p-4">
        <div class="flex items-baseline justify-between gap-3">
          <h3 class="text-base font-semibold text-gray-900">Performance notes</h3>
          <button type="button" class="link text-sm" @click="emit('write')">Write a note</button>
        </div>
        <EmployeeNoteList :notes="notes.slice(0, FIRST_NOTES)" :hidden="data.performance.hiddenNotes" />
        <button v-if="notes.length > FIRST_NOTES" type="button" class="link text-sm" @click="emit('go', 'notes')">All {{ notes.length }} notes</button>
      </section>
      <div class="space-y-4">
        <EmployeeTimeOffTaken :data="data" @list="emit('requests')" />
        <EmployeeJobsWorked :data="data" :first="FIRST_JOBS" @all="emit('go', 'work')" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { LOOK_BACK_DAYS, standUpText, pointForStandUp, type OverviewData, type OverviewTab, type PointFor } from '~/utils/employeeOverview'
import { dayLabel } from '~/utils/supplyMath'

const FIRST_NOTES = 2
const FIRST_JOBS = 5
const props = defineProps<{ data: OverviewData }>()
const emit = defineEmits<{ go: [tab: OverviewTab]; write: []; requests: []; point: [about: PointFor]; callIn: [date: string] }>()
const notes = computed(() => props.data.performance.notes)
</script>
