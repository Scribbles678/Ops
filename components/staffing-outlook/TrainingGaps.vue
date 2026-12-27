<!--
  Staffing Outlook → Training gaps: the jobs that go short in the period because of who's
  trained (and what would help), the jobs below their Training Matrix target, and every job
  × every day. A day opens its detail (emits `pick`).
-->
<template>
  <div class="space-y-5">
    <section class="rounded-lg border border-gray-200 bg-white shadow-sm">
      <div class="px-4 pt-4">
        <h2 class="text-base font-bold text-gray-900">Where more training would help</h2>
        <p class="mt-1 text-sm text-gray-600">
          Jobs that go short because the people trained on them are off, on another shift, or needed on another job at
          the same time — some every day, some only when time off takes trained people out.
        </p>
      </div>
      <p v-if="!outlook.trainingNeeds.length" class="px-4 py-4 text-sm text-gray-700">
        No job goes short because of training in this period.
      </p>
      <template v-for="g in groups" :key="g.kind">
        <h3 class="mt-3 border-t border-gray-100 px-4 pt-3 text-xs font-bold uppercase tracking-wide text-gray-600">{{ g.title }}</h3>
        <div v-for="n in g.needs" :key="`${g.kind}-${n.id}`" class="flex flex-wrap gap-x-6 gap-y-3 px-4 py-3">
          <div class="flex w-44 flex-col gap-1">
            <span class="text-lg font-bold text-gray-900"><span class="mr-2 inline-block h-2.5 w-2.5 rounded-sm" :style="{ backgroundColor: n.color }" aria-hidden="true"></span>{{ n.name }}</span>
            <span class="self-start rounded border px-1.5 text-xs font-bold" :class="CAUSE_STYLE.training.chip">
              {{ n.kind === 'every-day' ? 'Every day' : `Short on ${n.days.length} ${n.days.length === 1 ? 'day' : 'days'}` }}
            </span>
          </div>
          <div class="min-w-0 flex-[1_1_220px] text-sm text-gray-700">
            <h4 class="text-xs font-bold uppercase tracking-wide text-gray-600">Trained now</h4>
            <p class="mt-1">{{ n.trained }}</p>
          </div>
          <div class="min-w-0 flex-[2_1_320px] text-sm text-gray-700">
            <h4 class="text-xs font-bold uppercase tracking-wide text-gray-600">Why it goes short</h4>
            <p v-if="n.kind === 'every-day'" class="mt-1">{{ n.why }}</p>
            <ul v-else class="mt-1 space-y-0.5">
              <li v-for="d in n.days.slice(0, SHOW_DAYS)" :key="d.date">
                <button type="button" class="font-semibold text-blue-700 underline hover:text-blue-900" @click="emit('pick', d.date)">{{ dayShort(d.date) }}</button>
                (+{{ d.short }}): {{ d.why }}
              </li>
              <li v-if="n.days.length > SHOW_DAYS" class="text-gray-600">…and {{ n.days.length - SHOW_DAYS }} more {{ n.days.length - SHOW_DAYS === 1 ? 'day' : 'days' }} (in the grid below)</li>
            </ul>
            <p class="mt-1.5 font-bold text-gray-900">{{ n.help }}</p>
          </div>
        </div>
      </template>
      <p v-if="outlook.thinJobs.length" class="rounded-b-lg border-t border-gray-100 bg-gray-50 px-4 py-3 text-sm text-gray-700">
        From the <template v-if="viewOnly">Training Matrix</template><NuxtLink v-else to="/details?tab=training-matrix" class="font-semibold text-blue-700 underline">Training Matrix</NuxtLink>:
        <template v-for="(t, i) in outlook.thinJobs" :key="t.name">
          <strong>{{ t.name }}</strong> ({{ t.trained }} of {{ t.target }} trained on shift at {{ hourLabel(t.hour) }}){{ i < outlook.thinJobs.length - 1 ? ', ' : '' }}
        </template>
        {{ outlook.thinJobs.length === 1 ? 'is' : 'are' }} below {{ outlook.thinJobs.length === 1 ? 'its training target' : 'their training targets' }}, from everyone's regular shift.
      </p>
    </section>

    <section class="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h2 class="text-base font-bold text-gray-900">Every job, every day</h2>
        <p class="text-sm text-gray-600">People short beyond a normal day — what time off adds. Pick a day to see it.</p>
      </div>
      <div class="relative mt-3 overflow-x-auto">
        <table class="border-separate text-xs tabular-nums" style="border-spacing: 2px">
          <thead>
            <tr>
              <th scope="col" class="min-w-[120px]"><span class="sr-only">Job</span></th>
              <th v-for="d in outlook.days" :key="d.date" scope="col" class="min-w-[36px] p-0 font-bold text-gray-600">
                <button type="button" class="w-full rounded px-0.5 py-0.5 leading-tight hover:bg-gray-100" :aria-label="dayShort(d.date)" @click="emit('pick', d.date)">
                  {{ weekdayLetter(d.date) }}<br />{{ Number(d.date.slice(8)) }}
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in outlook.grid" :key="r.id">
              <th scope="row" class="whitespace-nowrap px-2 text-left font-semibold text-gray-900">
                <span class="mr-1.5 inline-block h-2 w-2 rounded-sm" :style="{ backgroundColor: r.color }" aria-hidden="true"></span>{{ r.name }}
              </th>
              <td
                v-for="(c, i) in r.cells"
                :key="i"
                class="rounded py-1.5 text-center font-bold"
                :class="c.cause ? CAUSE_STYLE[c.cause].cell : 'bg-emerald-50'"
                :aria-label="`${r.name}, ${dayShort(outlook.days[i]!.date)}: ${c.short ? `${c.short} more short than a normal day (${CAUSE_STYLE[c.cause!].label})` : 'no worse than a normal day'}`"
              >{{ c.short ? `+${c.short}` : '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-gray-700">
        <span class="flex items-center gap-1.5"><span class="rounded px-1.5 font-bold" :class="CAUSE_STYLE.training.cell">+2</span>Training gap — trained people off, on another shift or busy</span>
        <span class="flex items-center gap-1.5"><span class="rounded px-1.5 font-bold" :class="CAUSE_STYLE.people.cell">+2</span>Not enough people on the floor</span>
        <span class="flex items-center gap-1.5"><span class="rounded px-1.5 font-bold" :class="CAUSE_STYLE.setting.cell">+1</span>A job's most-at-once limit, or under half an hour</span>
        <span class="flex items-center gap-1.5"><span class="h-3.5 w-5 rounded bg-emerald-50"></span>No worse than a normal day</span>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import type { StaffingOutlook, TrainingNeed } from '~/utils/staffingOutlookTypes'
import { CAUSE_STYLE, dayShort, hourLabel } from '~/utils/staffingOutlookDisplay'

const props = defineProps<{ outlook: StaffingOutlook }>()
const { viewOnly } = useAuth()
const emit = defineEmits<{ pick: [date: string] }>()

/** The days listed per job before "…and N more" (a quarter can have dozens). */
const SHOW_DAYS = 5
const groups = computed(() =>
  [
    { kind: 'every-day', title: 'Every day, even with everyone in', needs: [] as TrainingNeed[] },
    { kind: 'time-off', title: 'On days with time off', needs: [] as TrainingNeed[] },
  ]
    .map((g) => ({ ...g, needs: props.outlook.trainingNeeds.filter((n) => n.kind === g.kind) }))
    .filter((g) => g.needs.length)
)
const weekdayLetter = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'narrow', timeZone: 'UTC' })
</script>
