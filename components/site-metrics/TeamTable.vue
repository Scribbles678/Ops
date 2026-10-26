<!--
  Site Metrics → Teams at <site>: the six tile numbers, one row per team, and the whole
  site's. Amber where a team is past the site's goal. A team's name asks the page to show
  just that team (emits `pick`). Replaced the By team table with its weekly lines and
  detail panel, and the People by team chart (Michael, Oct 25 2026).
-->
<template>
  <section class="rounded-lg border border-gray-200 bg-white shadow-sm">
    <div class="px-4 pt-4">
      <h2 class="flex items-center gap-1 text-base font-bold text-gray-900">Teams at {{ siteName }}<slot name="help" /></h2>
      <p class="mt-1 text-sm text-gray-600">The same six numbers as above, team by team. Pick a team to see this page for just that team.</p>
    </div>
    <!-- relative: the sr-only "(past the goal)" labels are absolutely positioned; without
         it they escape this scroller and widen the whole page on a phone. -->
    <div class="relative mt-2 overflow-x-auto">
      <table class="w-full min-w-[760px] border-collapse text-sm">
        <thead>
          <tr class="text-left text-xs uppercase tracking-wide text-gray-600">
            <th scope="col" class="border-b border-gray-200 px-4 py-2 font-semibold">Team</th>
            <th scope="col" class="border-b border-gray-200 px-3 py-2 font-semibold">People</th>
            <th scope="col" class="border-b border-gray-200 px-3 py-2 font-semibold">Contractors</th>
            <th scope="col" class="border-b border-gray-200 px-3 py-2 font-semibold">Planned</th>
            <th scope="col" class="border-b border-gray-200 px-3 py-2 font-semibold">Unplanned</th>
            <th scope="col" class="border-b border-gray-200 px-3 py-2 font-semibold">Left · yearly</th>
            <th scope="col" class="border-b border-gray-200 px-3 py-2 font-semibold">On leave</th>
          </tr>
        </thead>
        <tbody class="tabular-nums">
          <tr v-for="t in teams" :key="t.id">
            <th scope="row" class="border-b border-gray-100 px-4 py-1 text-left">
              <button
                type="button"
                class="min-h-[44px] font-bold text-blue-700 underline hover:text-blue-900"
                @click="emit('pick', t.id)"
              >{{ t.name }}</button>
            </th>
            <td class="border-b border-gray-100 px-3 py-2"><strong>{{ t.people }}</strong><span v-if="t.target !== null" class="text-gray-600"> of {{ t.target }}</span></td>
            <td class="border-b border-gray-100 px-3 py-2">{{ fmtPct(t.contractorPct, 0) }}</td>
            <td class="border-b border-gray-100 px-3 py-2">{{ fmtPct(t.plannedPct) }}</td>
            <td class="border-b border-gray-100 px-3 py-2">
              <span :class="pastUnplanned(t) ? AMBER_CHIP : ''">
                <svg v-if="pastUnplanned(t)" class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /></svg>
                {{ fmtPct(t.unplannedPct) }}<span v-if="pastUnplanned(t)" class="sr-only"> (past the goal)</span>
              </span>
            </td>
            <td class="border-b border-gray-100 px-3 py-2">
              <span :class="pastAttrition(t) ? AMBER_CHIP : ''">
                <svg v-if="pastAttrition(t)" class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" /></svg>
                {{ t.leftCounted }} · {{ fmtPct(t.attritionYearlyPct, 0) }}<span v-if="pastAttrition(t)" class="sr-only"> (past the goal)</span>
              </span>
            </td>
            <td class="border-b border-gray-100 px-3 py-2">{{ t.onLeave }}</td>
          </tr>
          <tr class="bg-gray-50 font-bold">
            <th scope="row" class="px-4 py-3 text-left">Whole site</th>
            <td class="px-3 py-3">{{ total.people }}<span v-if="total.target !== null" class="font-normal text-gray-600"> of {{ total.target }}</span></td>
            <td class="px-3 py-3">{{ fmtPct(total.contractorPct, 0) }}</td>
            <td class="px-3 py-3">{{ fmtPct(total.plannedPct) }}</td>
            <td class="px-3 py-3">{{ fmtPct(total.unplannedPct) }}</td>
            <td class="px-3 py-3">{{ total.leftCounted }} · {{ fmtPct(total.attritionYearlyPct, 0) }}</td>
            <td class="px-3 py-3">{{ total.onLeave }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="goalText" class="px-4 py-3 text-xs font-semibold text-amber-800">Amber: past the site's goals ({{ goalText }})</p>
  </section>
</template>

<script setup lang="ts">
import type { GroupStats, TeamMetrics } from '~/utils/siteMetricsTypes'
import { fmtPct } from '~/utils/siteMetricsDisplay'

const props = defineProps<{
  siteName: string
  teams: TeamMetrics[]
  total: GroupStats
  goalUnplannedPct: number | null
  goalAttritionPct: number | null
}>()
const emit = defineEmits<{ pick: [teamId: string] }>()

const AMBER_CHIP = 'inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-bold text-amber-800'

const pastUnplanned = (t: TeamMetrics) =>
  props.goalUnplannedPct !== null && t.unplannedPct !== null && t.unplannedPct > props.goalUnplannedPct
const pastAttrition = (t: TeamMetrics) =>
  props.goalAttritionPct !== null && t.attritionYearlyPct !== null && t.attritionYearlyPct > props.goalAttritionPct
const goalText = computed(() =>
  [
    props.goalUnplannedPct !== null ? `unplanned under ${props.goalUnplannedPct}%` : '',
    props.goalAttritionPct !== null ? `attrition under ${props.goalAttritionPct}% a year` : '',
  ].filter(Boolean).join(', ')
)
</script>
