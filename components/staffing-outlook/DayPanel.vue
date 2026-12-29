<!-- Staffing Outlook: the picked day. When it's short and by how much, then who is off or on another shift. -->
<template>
  <section class="panel p-4" aria-live="polite" :aria-label="outlookDate(day.date)">
    <h2 class="text-lg font-bold text-gray-900">{{ outlookDate(day.date) }}</h2>

    <template v-if="day.closed">
      <UiHolidayBadge :name="day.closed" class="mt-2 w-fit" />
      <p class="mt-2 text-sm text-gray-700">The site is closed, so this day isn't counted.</p>
    </template>

    <template v-else>
      <p v-if="!day.gaps.length" class="mt-1 text-sm text-gray-700">The staffing targets are met all day.</p>
      <ul v-else class="mt-2 space-y-3">
        <li v-for="g in day.gaps" :key="g.from" class="text-sm">
          <p class="flex flex-wrap items-center gap-x-2 gap-y-1"><strong class="text-[15px] text-gray-900">{{ g.from }} to {{ g.to }}</strong><UiBadge tone="act">{{ g.short }} short</UiBadge></p>
          <p class="mt-0.5 text-gray-700">
            At {{ g.at }}, {{ g.need }} needed and <strong class="text-gray-900">{{ g.in }} in</strong>.<template v-if="g.everyone !== g.in"> With everyone in, {{ g.everyone }}.</template>
          </p>
          <p v-for="t in g.trained" :key="t" class="text-gray-700">{{ t }}</p>
        </li>
      </ul>

      <div v-for="group in groups" :key="group.title" class="mt-4">
        <h3 class="text-sm font-semibold text-gray-900">{{ group.title }}</h3>
        <ul class="mt-1">
          <li v-for="p in group.people" :key="p.name" class="flex justify-between gap-3 border-t border-gray-100 py-1.5 text-sm">
            <span class="min-w-0 break-words text-gray-900">{{ p.name }}</span><span class="text-right text-gray-600">{{ p.what }}</span>
          </li>
        </ul>
      </div>
      <p v-if="!day.offCount" class="mt-4 text-sm text-gray-700">Nobody is off.</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import type { OutlookDay } from '~/utils/staffingOutlookTypes'
import { outlookDate, outlookPeople } from '~/utils/staffingOutlookDisplay'

const props = defineProps<{ day: OutlookDay }>()
const groups = computed(() => [
  { title: `${outlookPeople(props.day.moved.length)} on another shift`, people: props.day.moved },
  { title: `${props.day.offCount} off`, people: [...props.day.off.allDay, ...props.day.off.partDay, ...props.day.off.leave] },
].filter((g) => g.people.length))
</script>
