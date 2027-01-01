<!-- The day as it would be saved: the schedule, one line on what's short, and Save. docs/SCHEDULE-BUILDER.md, "The preview". -->
<template>
  <div>
    <button type="button" class="link text-sm" @click="emit('cancel')">← Change the day</button>
    <h1 ref="title" tabindex="-1" class="text-xl font-bold text-gray-900 focus:outline-none sm:text-2xl">{{ outlookDate(day.date) }} <UiBadge tone="act" class="align-middle">Not saved yet</UiBadge></h1>
    <p class="text-sm text-gray-600">
      {{ day.people.length }} working<template v-if="day.offAllDay">, {{ day.offAllDay }} off</template><span v-if="day.noWork" class="font-medium text-orange-800">, {{ day.noWork }} with nothing to do</span>
    </p>
    <label v-if="day.kind === 'copy'" class="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-700">
      Copied from
      <input type="date" class="field w-auto" :value="from" @change="emit('copyFrom', ($event.target as HTMLInputElement).value)" />
    </label>

    <ul v-if="day.fixes.length" class="mt-3 divide-y divide-orange-200 rounded-lg border border-orange-300 bg-orange-50">
      <li v-for="f in day.fixes" :key="f.message" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 text-sm text-gray-900">
        <span class="min-w-0 flex-1 basis-56"><strong>To fix:</strong> {{ f.message }}</span>
        <CreateScheduleFixLink :fix="f" @open="emit('fix', f)" />
      </li>
    </ul>

    <div v-if="line" class="panel mt-2 px-4 py-2.5 text-sm text-gray-900">
      <div class="flex flex-wrap items-center justify-between gap-x-4">
        <span>{{ line }}</span>
        <button type="button" class="link text-sm" :aria-expanded="open" @click="open = !open">{{ open ? 'Hide the jobs' : 'Which jobs?' }}</button>
      </div>
      <div v-if="open" class="mt-2">
        <ul class="divide-y divide-gray-200 border-t border-gray-200">
          <li v-for="t in day.times" :key="t.from" class="flex flex-wrap gap-x-3 py-1.5">
            <strong class="w-36 font-semibold">{{ clockRange(t.from, t.to) }}</strong>
            <span class="w-16 font-medium text-orange-800">{{ t.people }} short</span>
            <span class="min-w-0 flex-1 basis-56">{{ t.jobs.map((j) => (j.people > 1 ? `${j.name} ${j.people}` : j.name)).join(', ') }}</span>
          </li>
        </ul>
        <p v-for="r in day.reasons" :key="r" class="text-[13px] text-gray-600">{{ r }}</p>
      </div>
    </div>
    <p v-else-if="day.hasTargets" class="mt-2 text-sm font-medium text-green-800">Every target is covered.</p>
    <p v-for="n in day.notes" :key="n" class="mt-2 text-[13px] text-gray-600">{{ n }}</p>

    <CreateScheduleDayBars :day="day" class="mt-3 pb-4" :class="busy ? 'opacity-60' : ''" />

    <div class="sticky bottom-0 z-20 -mx-4 border-t border-gray-300 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      <p v-if="error" role="alert" class="form-error mb-2">{{ error }}</p>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn-main" :disabled="busy" @click="emit('save')">{{ saving ? 'Saving…' : replaces ? 'Replace schedule' : 'Save schedule' }}</button>
        <!-- Not disabled while it shuffles: that would take the keyboard off it between presses. -->
        <button v-if="day.kind === 'build'" type="button" class="btn-line" :disabled="busy && !shuffling" @click="emit('shuffle')">{{ shuffling ? 'Shuffling…' : 'Shuffle' }}</button>
        <button type="button" class="btn-line" :disabled="busy" @click="emit('cancel')">Don't save</button>
        <button v-if="shuffles" type="button" class="link text-sm" :disabled="busy" @click="emit('unshuffle')">Undo shuffle</button>
        <span class="sr-only" role="status">{{ shuffles && !shuffling ? `Shuffled ${shuffles === 1 ? 'once' : `${shuffles} times`}` : '' }}</span>
        <span v-if="replaces" class="min-w-0 text-[13px] text-gray-600">Replaces the saved schedule and any changes made to it.</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { DayPreview } from '~/composables/useScheduleBuilderV2'
import type { EngineAction } from '~/utils/scheduleEngineV2/types'
import { outlookDate } from '~/utils/staffingOutlookDisplay'
import { clockRange } from '~/utils/clockText'
import { shortLine } from '~/utils/shortTimes'

const props = defineProps<{ day: DayPreview; /** The day in the Copied from box. */ from: string; busy: boolean; saving: boolean; shuffling: boolean; /** How many shuffles can be undone. */ shuffles: number; error: string }>()
const emit = defineEmits<{ save: []; shuffle: []; unshuffle: []; cancel: []; fix: [action: EngineAction]; copyFrom: [date: string] }>()

const open = ref(false)
const line = computed(() => shortLine(props.day.times))
const replaces = computed(() => props.day.seenIds.length > 0)
/** The page's top changed: a screen reader and the Tab key start from here. */
const title = ref<HTMLElement | null>(null)
onMounted(() => { window.scrollTo(0, 0); title.value?.focus({ preventScroll: true }) })
</script>
