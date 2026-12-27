<!--
  Site Metrics → Teams: the six tile numbers, one row per team, and the whole site's. A
  team's name asks the page to show just that team (emits `pick`).
-->
<template>
  <section aria-labelledby="sm-teams">
    <h2 id="sm-teams" class="mb-2 flex items-center gap-1 text-base font-semibold text-gray-900">Teams<slot name="help" /></h2>
    <div class="panel overflow-hidden">
      <table class="table-std">
        <thead>
          <tr>
            <th scope="col" class="w-[23%]">Team</th><th scope="col" class="num w-[12%]">People</th><th scope="col" class="num w-[15%]">Contractors</th><th scope="col" class="num w-[11%]">Planned</th>
            <th scope="col" class="num w-[14%]">Unplanned</th><th scope="col" class="num w-[16%]">Left</th><th scope="col" class="num w-[9%]">On leave</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id" class="max-md:!items-start" :class="r.id ? '' : 'bg-gray-50 font-semibold'">
            <th scope="row" class="fold-main">
              <button v-if="r.id" type="button" class="link text-left font-semibold" @click="emit('pick', r.id)">{{ r.name }}</button>
              <template v-else>{{ r.name }}</template>
            </th>
            <td class="num" :class="CELL" data-label="People">{{ fmtNum(r.people) }}<span v-if="r.target !== null" class="font-normal text-gray-600"> of {{ fmtNum(r.target) }}</span></td>
            <td class="num" :class="CELL" data-label="Contractors">{{ fmtPct(r.contractorPct, 0) }}</td>
            <td class="num" :class="CELL" data-label="Planned">{{ fmtPct(r.plannedPct) }}</td>
            <td class="num" :class="CELL" data-label="Unplanned">
              <span :class="pastUnplanned(r, settings) ? PAST : ''">{{ fmtPct(r.unplannedPct) }}<span v-if="pastUnplanned(r, settings)" class="text-[13px] font-medium md:block"><span class="md:hidden">, </span>past goal</span></span>
            </td>
            <td class="num" :class="CELL" data-label="Left">
              <span :class="pastAttrition(r, settings) ? PAST : ''">{{ fmtNum(r.leftCounted) }}<span v-if="r.leftCounted && r.attritionYearlyPct !== null" class="text-[13px] md:block" :class="pastAttrition(r, settings) ? 'font-medium' : 'font-normal text-gray-600'"> <span class="md:hidden">, </span>{{ fmtPct(r.attritionYearlyPct) }} a year<span v-if="pastAttrition(r, settings)" class="md:block"><span class="md:hidden">, </span>past goal</span></span></span>
            </td>
            <td class="num" :class="CELL" data-label="On leave">{{ fmtNum(r.onLeave) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { SiteMetrics } from '~/utils/siteMetricsTypes'
import { fmtNum, fmtPct, pastAttrition, pastUnplanned } from '~/utils/siteMetricsDisplay'

const props = defineProps<{ teams: SiteMetrics['teams']; total: SiteMetrics['total']; settings: SiteMetrics['settings'] }>()
const emit = defineEmits<{ pick: [teamId: string] }>()

const PAST = 'font-semibold text-orange-800'
/** On a phone the numbers sit two to a line, under the team's name. */
const CELL = 'max-md:basis-[calc(50%-6px)] max-md:!text-left'
/** Every team, then the site; the site's row has no id, so it isn't a link. */
const rows = computed(() => [...props.teams, { ...props.total, id: '', name: 'Whole site' }])
</script>
