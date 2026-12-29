<!--
  The printed PTO calendar, a week or a month. Beside each name: what they asked for (off,
  leaves early, arrives late, shift swap…) and its times. A call-in, protected sick time and
  a leave of absence read plain "Off": it hangs on a wall.
-->
<template>
  <PrintSheet :title="`Time off ${title}`" one-page @done="emit('done')">
    <header class="mb-3 flex items-end justify-between">
      <div><h1 class="text-[28px] font-bold leading-tight">{{ title }}</h1><p class="text-[15px]">{{ team ? `${team}: time off` : 'Time off' }}</p></div>
      <div class="max-w-[60%] text-right text-sm"><p v-if="away.length">Off {{ month === null ? 'all week' : 'all month' }}: {{ away.join('; ') }}</p><p class="text-xs">Printed {{ printed }}</p></div>
    </header>
    <table class="w-full table-fixed border-collapse border border-gray-900">
      <thead><tr class="bg-gray-900 text-white"><th v-for="i in columns" :key="i" class="px-2 py-1 text-left text-sm font-semibold">{{ DAYS[i] }}</th></tr></thead>
      <tbody>
        <tr v-for="(week, w) in weeks" :key="w">
          <td v-for="d in week" :key="d.date" class="border border-gray-400 px-1.5 pb-1.5 pt-1 align-top" :class="[d.shown ? '' : 'bg-gray-100', month === null ? 'h-[480px]' : 'h-[88px]']">
            <div class="text-[15px] font-bold" :class="d.shown ? '' : 'text-gray-600'">{{ d.label }}</div>
            <UiHolidayBadge v-if="d.holiday" :name="d.holiday" class="mb-0.5" />
            <div v-for="e in d.entries" :key="e.id" class="flex flex-wrap justify-between gap-x-1.5 leading-[1.25]" :class="month === null ? 'mt-1.5 text-sm' : 'text-xs'">
              <span class="font-semibold">{{ short.get(e.employeeId) }}</span><span>{{ e.what }}</span>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </PrintSheet>
</template>

<script setup lang="ts">
import { isWorkingDay, type WeekendKey } from '~/utils/requestRuleSettings'

export interface PrintedTimeOff { id: string; date: string; employeeId: string; name: string; what: string; allDay: boolean }

const props = defineProps<{
  title: string
  team: string
  /** Whole weeks, Monday first, YYYY-MM-DD. */
  days: string[]
  /** "2026-12" for a month: days outside it stay empty. Null for a week. */
  month: string | null
  entries: PrintedTimeOff[]
  /** The site's closed days (closed_days in GET /api/pto-calendar). */
  holidays: { day: string; name: string }[]
  /** Saturday and Sunday print only if the site works them or somebody is on them. */
  openWeekend: WeekendKey[]
}>()
const emit = defineEmits<{ done: [] }>()

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const printed = new Date().toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const shown = (date: string) => props.month === null || date.startsWith(props.month)
const inside = computed(() => props.entries.filter((e) => shown(e.date)))
const columns = computed(() => [0, 1, 2, 3, 4, 5, 6].filter((i) =>
  i < 5 || isWorkingDay(props.days[i]!, props.openWeekend) || inside.value.some((e) => props.days.indexOf(e.date) % 7 === i)))

/** Off on every working day shown: once at the top instead of in every box. */
const awayIds = computed(() => {
  const working = props.days.filter((d) => shown(d) && isWorkingDay(d, props.openWeekend))
  const days = new Map<string, Set<string>>()
  for (const e of inside.value) if (e.allDay) (days.get(e.employeeId) ?? days.set(e.employeeId, new Set()).get(e.employeeId)!).add(e.date)
  return new Set([...days].filter(([, d]) => working.every((x) => d.has(x))).map(([id]) => id))
})
/** "Boyd, D.", or the whole first name where two people would read the same. */
const short = computed(() => {
  const cut = (n: string) => n.replace(/, (\S).*$/, ', $1.')
  const names = new Map(inside.value.map((e) => [e.employeeId, e.name]))
  const seen = [...names.values()].map(cut)
  return new Map([...names].map(([id, n]) => [id, props.month === null || seen.filter((s) => s === cut(n)).length > 1 ? n : cut(n)]))
})
const away = computed(() => [...new Set(inside.value.filter((e) => awayIds.value.has(e.employeeId)).map((e) => e.name))].sort())

const weeks = computed(() => {
  const out = []
  for (let i = 0; i < props.days.length; i += 7) {
    const week = props.days.slice(i, i + 7)
    if (!week.some(shown)) continue
    out.push(columns.value.map((c) => {
      const date = week[c]!
      return {
        date, shown: shown(date), holiday: (shown(date) && props.holidays.find((h) => h.day === date)?.name) || '', label: String(Number(date.slice(8))),
        entries: shown(date) ? inside.value.filter((e) => e.date === date && !awayIds.value.has(e.employeeId)).sort((a, b) => a.name.localeCompare(b.name)) : [],
      }
    }))
  }
  return out
})
</script>
