<!-- Every request and every time off entered by hand in the period, newest first. -->
<template>
  <section class="panel overflow-hidden">
    <h3 class="px-4 pb-2 pt-4 text-base font-semibold text-gray-900">Every request and time off</h3>
    <table class="table-std">
      <thead>
        <tr><th class="w-[18%]">Date</th><th class="w-[28%]">What</th><th class="w-[18%]">Time</th><th class="w-[12%]">Status</th><th class="w-[24%]">Note</th></tr>
      </thead>
      <tbody>
        <tr v-for="r in rows.slice(0, count)" :key="r.id">
          <td>{{ leaveDay(r.date, true) }}</td>
          <td>{{ activityType(r) }}<span v-if="r.unplanned || r.sick" class="sub">{{ [r.unplanned && 'Unplanned', r.sick && 'Protected sick time'].filter(Boolean).join(', ') }}</span></td>
          <td>{{ activityTime(r) }}</td>
          <td class="fold-side"><UiBadge :tone="TONES[r.status]">{{ activityStatus(r.status) }}</UiBadge></td>
          <td class="fold-main">{{ r.notes }}</td>
        </tr>
      </tbody>
    </table>
    <button v-if="rows.length > count" type="button" class="link px-4 py-3 text-sm" @click="count += PAGE">Show more ({{ rows.length - count }} left)</button>
  </section>
</template>

<script setup lang="ts">
import type { BadgeTone } from '~/components/ui/Badge.vue'
import { activityStatus, activityTime, activityType, type ActivityRow } from '~/utils/employeeOverview'
import { leaveDay } from '~/utils/leaveDisplay'

defineProps<{ rows: ActivityRow[] }>()
const PAGE = 25
const count = ref(PAGE)
const TONES: Record<string, BadgeTone> = { approved: 'good', pending: 'act', rejected: 'bad' }
</script>
