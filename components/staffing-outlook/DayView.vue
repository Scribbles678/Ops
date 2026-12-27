<!--
  Staffing Outlook → one day: hour by hour in people (each hour at its worst 15 minutes, with
  a normal day beside it), every job with how short, when and why, and who's off. Nothing
  here is saved: it's the builder's dry run for that day.
-->
<template>
  <div class="space-y-5">
    <div class="space-y-2">
      <button type="button" class="text-sm font-semibold text-blue-700 underline hover:text-blue-900" @click="emit('back')">← Back to {{ backLabel }}</button>
      <div class="flex flex-wrap items-center gap-3">
        <h2 class="text-2xl font-bold text-gray-900">{{ dayLong(day.date) }}</h2>
        <span class="rounded-full border px-3 py-1 text-sm font-bold" :class="[STATUS_STYLE[day.status].chip, STATUS_STYLE[day.status].cell]">
          {{ statusText(day) }}<template v-if="day.extraAt"> than a normal day, around {{ day.extraAt }}</template>
        </span>
      </div>
      <p class="text-sm text-gray-600">
        <template v-if="day.worstShort">In all {{ day.worstShort }} {{ day.worstShort === 1 ? 'person' : 'people' }} short at the worst moment ({{ day.worstAt }}) — the Normal day rows show what's short even with everyone in. </template>
        As if this day's schedule were built today; nothing is saved{{ viewOnly ? '' : ' — build it for real on Create Schedule' }}.
      </p>
    </div>

    <section class="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <h3 class="text-base font-bold text-gray-900">Hour by hour, in people</h3>
      <div class="relative mt-2 overflow-x-auto">
        <table class="border-separate text-sm tabular-nums" style="border-spacing: 3px">
          <thead>
            <tr>
              <th scope="col" class="min-w-[150px]"><span class="sr-only">Row</span></th>
              <th v-for="h in day.hours" :key="h.hour" scope="col" class="min-w-[44px] px-1 text-[11px] font-bold text-gray-600">{{ hourLabel(h.hour) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" class="px-2 text-left font-semibold text-gray-700">Needed</th>
              <td v-for="h in day.hours" :key="`n${h.hour}`" class="rounded bg-gray-100 px-1 py-1.5 text-center">{{ h.needed ?? '—' }}</td>
            </tr>
            <tr>
              <th scope="row" class="px-2 text-left font-semibold text-gray-700">On the floor</th>
              <td v-for="h in day.hours" :key="`f${h.hour}`" class="rounded bg-gray-100 px-1 py-1.5 text-center">{{ h.floor ?? '—' }}</td>
            </tr>
            <tr>
              <th scope="row" class="px-2 text-left font-semibold text-gray-700">Short this day</th>
              <td
                v-for="h in day.hours"
                :key="`s${h.hour}`"
                class="rounded px-1 py-1.5 text-center font-bold"
                :class="shortCell(h.short, h.usual)"
                :aria-label="`${hourLabel(h.hour)}: ${h.short == null ? 'breaks or lunch all hour' : h.short ? `${h.short} short` : 'covered'}`"
              >{{ h.short == null ? '—' : h.short ? `−${h.short}` : '✓' }}</td>
            </tr>
            <tr>
              <th scope="row" class="px-2 text-left font-semibold text-gray-500">Normal day</th>
              <td v-for="h in day.hours" :key="`u${h.hour}`" class="rounded bg-gray-50 px-1 py-1.5 text-center text-gray-600">{{ h.usual == null ? '—' : h.usual ? `−${h.usual}` : '✓' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-xs text-gray-600">
        Each hour at its worst 15 minutes. Needed: the Staffing Targets added up. On the floor: people working then, after
        time off, leave and swaps. Normal day: the same day with everyone in. Breaks and lunch don't count as short (— =
        breaks or lunch the whole hour). Amber or red: worse than a normal day.
      </p>
    </section>

    <div class="flex flex-wrap items-start gap-4">
      <section class="min-w-0 flex-[3_1_560px] rounded-lg border border-gray-200 bg-white shadow-sm">
        <div class="px-4 pt-4">
          <h3 class="text-base font-bold text-gray-900">Job by job</h3>
          <p class="mt-1 text-sm text-gray-600">Every job with a staffing target this day — the ones time off makes worse first.</p>
        </div>
        <div class="relative mt-2 overflow-x-auto">
          <table class="w-full min-w-[620px] border-collapse text-sm">
            <thead>
              <tr class="text-left text-xs uppercase tracking-wide text-gray-600">
                <th scope="col" class="border-b border-gray-200 px-4 py-2 font-semibold">Job</th>
                <th scope="col" class="border-b border-gray-200 px-2 py-2 font-semibold">Needs at most</th>
                <th scope="col" class="border-b border-gray-200 px-2 py-2 font-semibold">Short</th>
                <th scope="col" class="border-b border-gray-200 px-2 py-2 font-semibold">Normal day</th>
                <th scope="col" class="border-b border-gray-200 px-2 py-2 font-semibold">When</th>
                <th scope="col" class="border-b border-gray-200 px-4 py-2 font-semibold">Why</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">
              <tr v-for="j in day.jobs" :key="j.id">
                <th scope="row" class="whitespace-nowrap border-b border-gray-100 px-4 py-2.5 text-left font-semibold">
                  <span class="mr-2 inline-block h-2.5 w-2.5 rounded-sm" :style="{ backgroundColor: j.color }" aria-hidden="true"></span>{{ j.name }}
                </th>
                <td class="border-b border-gray-100 px-2 py-2.5">{{ j.needAtMost }}</td>
                <td class="border-b border-gray-100 px-2 py-2.5 font-bold" :class="j.extra ? 'text-red-800' : j.short ? 'text-gray-700' : 'text-emerald-800'">
                  {{ j.short ? `−${j.short}` : 'Covered' }}<span v-if="j.extra" class="ml-1 text-xs font-semibold">(+{{ j.extra }})</span>
                </td>
                <td class="border-b border-gray-100 px-2 py-2.5 text-gray-600">{{ j.usual ? `−${j.usual}` : '✓' }}</td>
                <td class="border-b border-gray-100 px-2 py-2.5 text-gray-700">{{ j.windows.join(', ') || '—' }}</td>
                <td class="border-b border-gray-100 px-4 py-2.5">
                  <span v-if="j.cause" class="mr-1 whitespace-nowrap rounded border px-1.5 text-xs font-bold" :class="CAUSE_STYLE[j.cause].chip">{{ CAUSE_STYLE[j.cause].label }}</span>
                  <span class="text-gray-700">{{ j.why }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="m-4 rounded-md bg-gray-50 px-3 py-2.5 text-sm text-gray-700">
          <strong class="text-gray-900">{{ verdict.title }}</strong> {{ verdict.text }}
        </p>
      </section>

      <section class="min-w-0 flex-[2_1_300px] space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <div>
          <h3 class="text-base font-bold text-gray-900">Who's off — {{ day.offCount }} {{ day.offCount === 1 ? 'person' : 'people' }}</h3>
          <p class="mt-1 text-sm text-gray-600">{{ day.off.leave.length + day.off.allDay.length }} all day, {{ day.off.partDay.length }} part of the day</p>
        </div>
        <p v-if="!day.offCount" class="text-sm text-gray-600">Nobody has time off this day.</p>
        <div v-for="g in groups" :key="g.title">
          <h4 class="text-xs font-bold uppercase tracking-wide" :class="g.ink">{{ g.title }}</h4>
          <ul>
            <li v-for="p in g.people" :key="p.name" class="flex justify-between gap-2 border-b border-gray-100 py-1.5 text-sm">
              <span class="font-semibold text-gray-900">{{ p.name }}</span><span class="text-right text-gray-600">{{ p.what }}</span>
            </li>
          </ul>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { OutlookDay } from '~/utils/staffingOutlookTypes'
import { CAUSE_STYLE, STATUS_STYLE, dayLong, hourLabel, statusText } from '~/utils/staffingOutlookDisplay'

const props = defineProps<{ day: OutlookDay; backLabel: string }>()
const emit = defineEmits<{ back: [] }>()
const { viewOnly } = useAuth()

/** Red / amber when worse than a normal day; grey when it's the normal day's own gap; green when covered. */
const shortCell = (n: number | null, usual: number | null) => {
  if (n == null) return 'bg-gray-50 text-gray-500'
  const extra = n - (usual ?? 0)
  if (extra >= 3) return 'bg-red-100 text-red-800'
  if (extra > 0) return 'bg-amber-100 text-amber-800'
  return n > 0 ? 'bg-gray-100 text-gray-700' : 'bg-emerald-50 text-emerald-800'
}

const groups = computed(() =>
  [
    { title: 'On leave', ink: 'text-violet-800', people: props.day.off.leave },
    { title: 'Off all day', ink: 'text-gray-700', people: props.day.off.allDay },
    { title: 'Part of the day', ink: 'text-gray-700', people: props.day.off.partDay },
  ].filter((g) => g.people.length)
)

/** One sentence under the jobs: what time off does to this day, and whether training would help. */
const verdict = computed(() => {
  const d = props.day
  if (!d.extraShort) {
    return d.worstShort
      ? { title: 'No worse than a normal day.', text: "What's short here is short even with everyone in — see the gap at the top of the outlook." }
      : { title: 'Covered.', text: 'Every staffing target is met all day.' }
  }
  const training = d.jobs.filter((j) => j.extra && j.cause === 'training')
  if (training.length) {
    return {
      title: 'Training would help.',
      text: `${training.map((j) => j.name).join(', ')} ${training.length === 1 ? 'goes' : 'go'} short because the people trained on ${training.length === 1 ? 'it' : 'them'} are off or busy — see the Training gaps tab.`,
    }
  }
  if (d.jobs.some((j) => j.extra && j.cause === 'people')) {
    return {
      title: 'Not a training problem.',
      text: `Time off leaves about ${d.extraShort} more ${d.extraShort === 1 ? 'person' : 'people'} short around ${d.extraAt}. ${d.offCount} ${d.offCount === 1 ? 'person is' : 'people are'} off — another day off approved for this day makes it worse.`,
    }
  }
  return {
    title: 'Not a people or training problem.',
    text: "What's short is held back by a job's most-at-once limit (Job Functions), or lasts under half an hour.",
  }
})
</script>
