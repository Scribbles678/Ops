<!--
  Staffing Outlook: the weeks as a calendar, the same one at every width. Each day says how
  many are off and how many short; orange ones are short in a way they wouldn't be with
  everyone in. Picking a day opens it beside the calendar (DayPanel).
-->
<template>
  <div>
    <div class="mb-1 grid gap-0.5 text-[13px] font-semibold text-gray-600 min-[360px]:gap-1 sm:gap-2" :style="columns" aria-hidden="true">
      <span v-for="d in outlook.weekdays" :key="d">{{ NAMES[d - 1] }}</span>
    </div>
    <ol class="grid gap-0.5 min-[360px]:gap-1 sm:gap-2" :style="columns" aria-label="Working days">
      <li v-for="c in cells" :key="c.date" class="min-w-0">
        <button
          v-if="c.day"
          type="button"
          class="flex h-full min-h-[84px] w-full flex-col items-start gap-0.5 rounded-lg border px-0.5 py-1.5 text-left min-[360px]:px-1.5 hover:border-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:min-h-[92px] sm:px-3 sm:py-2"
          :class="[
            c.day.closed ? 'bg-gray-100' : c.day.worse ? 'bg-orange-50' : 'bg-white',
            c.date === modelValue ? 'border-blue-600 ring-1 ring-blue-600' : c.day.worse && !c.day.closed ? 'border-orange-300' : 'border-gray-200',
          ]"
          :aria-pressed="c.date === modelValue"
          @click="emit('update:modelValue', c.date)"
        >
          <span class="text-sm font-bold text-gray-900 sm:text-[15px]"><span class="sr-only">{{ outlookDate(c.date) }}</span><span aria-hidden="true">{{ c.label }}</span><span v-if="c.date === outlook.today" class="ml-1 text-[13px] font-semibold text-blue-700 max-sm:sr-only">Today</span></span>
          <UiHolidayBadge v-if="c.day.closed" :name="c.day.closed" short />
          <template v-else>
            <span class="text-[13px] text-gray-700 sm:text-sm">{{ c.day.offCount }} off</span>
            <span v-if="c.day.short" class="text-xs font-semibold text-orange-900 min-[360px]:text-[13px] sm:text-sm">{{ c.day.short }} short<span class="max-sm:hidden">, {{ c.day.at }}</span></span>
          </template>
        </button>
        <!-- A day of this week that's already gone. -->
        <div v-else class="h-full min-h-[84px] rounded-lg border border-dashed border-gray-200 px-0.5 py-1.5 min-[360px]:px-1.5 text-sm font-bold text-gray-500 sm:min-h-[92px] sm:px-3 sm:py-2 sm:text-[15px]">{{ c.label }}</div>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import type { OutlookDay, StaffingOutlook } from '~/utils/staffingOutlookTypes'
import { outlookDate, outlookMonthDay } from '~/utils/staffingOutlookDisplay'

const props = defineProps<{ outlook: StaffingOutlook; modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [date: string] }>()

const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const columns = computed(() => ({ gridTemplateColumns: `repeat(${props.outlook.weekdays.length}, minmax(0, 1fr))` }))

/** Every working weekday of the weeks shown, in order; the month is named where it starts. */
const cells = computed(() => {
  const days = new Map(props.outlook.days.map((d) => [d.date, d]))
  const out: { date: string; label: string; day: OutlookDay | undefined }[] = []
  let month = ''
  for (let t = Date.parse(`${props.outlook.from}T12:00:00Z`); t <= Date.parse(`${props.outlook.to}T12:00:00Z`); t += 86_400_000) {
    const d = new Date(t)
    if (!props.outlook.weekdays.includes(d.getUTCDay() || 7)) continue
    const date = d.toISOString().slice(0, 10)
    out.push({ date, label: date.slice(0, 7) === month ? String(d.getUTCDate()) : outlookMonthDay(date), day: days.get(date) })
    month = date.slice(0, 7)
  }
  return out
})
</script>
