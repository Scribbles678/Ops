<!--
  Create Schedule: pick a day, build or copy it, look at it, save it. Targets and required
  assignments, which a build reads, are tabs of the same page. docs/SCHEDULE-BUILDER.md.
  In the address: ?date= the day, ?tab= targets | required, ?view=preview while one is up, so
  the browser's Back button goes from the preview to the day.
-->
<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8" :class="showing ? '' : 'pb-6'">
      <CreateScheduleDayPreview
        v-if="showing && preview"
        :day="preview" :from="copySource" :busy="working || saving || copySoon" :saving="saving" :shuffling="shuffling" :shuffles="earlier.length" :error="saveError"
        @save="save()" @shuffle="shuffle" @unshuffle="unshuffle" @cancel="discard" @fix="fix" @copy-from="copyTyped"
      />
      <template v-else>
        <UiPageHeader title="Create Schedule" :back="{ to: '/', label: 'Home' }" />
        <UiTabs :tabs="TABS" :model-value="tab" label="Create Schedule" @update:model-value="setTab" />
        <button v-if="preview && tab !== 'schedule'" type="button" class="btn-line mb-3" @click="backToPreview">← Back to the preview of {{ outlookDate(preview.date) }}</button>

        <CreateScheduleTargetsTab v-if="tab === 'targets'" />
        <CreateScheduleRequiredTab v-else-if="tab === 'required'" :key="fixPerson" :person="fixPerson" @saved="afterRequired" />
        <div v-else>
          <section class="panel px-4 py-3">
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" class="btn-line w-11 px-0 sm:w-9" aria-label="The day before" :disabled="!date || date <= today" @click="step(-1)">←</button>
              <h2 class="min-w-[7.5rem] text-center text-lg font-semibold text-gray-900" aria-live="polite">{{ date ? outlookDate(date) : 'No day picked' }}</h2>
              <button type="button" class="btn-line w-11 px-0 sm:w-9" aria-label="The day after" :disabled="!date" @click="step(1)">→</button>
              <label class="flex items-center sm:ml-1 gap-2 text-sm text-gray-700">
                <span class="sr-only">Pick a day</span>
                <input id="schedule-date" type="date" class="field w-auto" :value="date" :min="today" @change="pick(($event.target as HTMLInputElement).value)" />
              </label>
              <UiHolidayBadge v-if="holiday" :name="`Closed: ${holiday}`" />
              <UiBadge v-else-if="weekendClosed" tone="act">Not a working day</UiBadge>
            </div>
            <p v-if="dateProblem" role="alert" class="mt-2 text-sm font-medium text-red-700">{{ dateProblem }}</p>
            <CreateScheduleDayFacts v-else-if="date" :date="date" class="mt-3" @scheduled="scheduled = $event" />
          </section>

          <div v-if="problems.length" role="alert" class="form-error mt-3 space-y-2">
            <p class="font-semibold">Nothing was built or saved.</p>
            <div v-for="p in problems" :key="p.message" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <span class="min-w-0 flex-1 basis-56">{{ p.message }}</span>
              <CreateScheduleFixLink :fix="p" @open="fix(p)" />
            </div>
            <label v-if="copying" class="flex flex-wrap items-center gap-2">Copy from <input type="date" class="field w-auto" :value="copySource" @change="copyTyped(($event.target as HTMLInputElement).value)" /></label>
          </div>

          <div class="mt-3 flex flex-wrap gap-2">
            <button type="button" class="btn-main" :disabled="working || !!dateProblem" @click="build">{{ working && !copying ? 'Building…' : 'Build schedule' }}</button>
            <button type="button" class="btn-line" :disabled="working || !!dateProblem" @click="copyFrom(copyDefault)">{{ working && copying ? 'Copying…' : 'Copy another day' }}</button>
            <NuxtLink v-if="!scheduled && !dateProblem" :to="`/schedule/${date}`" class="btn-line">Start empty</NuxtLink>
          </div>
          <p class="mt-2 text-[13px] text-gray-600">You see it first. Nothing is saved until you press Save.</p>
        </div>
      </template>
    </div>

    <UiConfirmDialog
      v-if="conflict"
      :title="`${conflict.who} saved this day first`"
      :message="`${conflict.who} saved it${conflict.when ? ` at ${conflict.when}` : ''}, while you were looking at yours. Saving yours replaces theirs.`"
      confirm-label="Replace theirs" busy-label="Saving…" danger
      secondary-label="Open theirs"
      :busy="saving" :error="saveError"
      @confirm="save(true)" @secondary="navigateTo(`/schedule/${preview?.date}`)" @cancel="conflict = null"
    />
  </div>
</template>

<script setup lang="ts">
import { isPreview, type DayPreview } from '~/composables/useScheduleBuilderV2'
import type { EngineAction } from '~/utils/scheduleEngineV2/types'
import { addDays, isCalendarDate, toLocalISO } from '~/utils/localDate'
import { isWorkingDay, type WeekendKey } from '~/utils/requestRuleSettings'
import { outlookDate } from '~/utils/staffingOutlookDisplay'

useHead({ title: 'Create Schedule' })

const TABS = [
  { key: 'schedule', label: 'Schedule' },
  { key: 'targets', label: 'Targets' },
  { key: 'required', label: 'Required assignments' },
]
const route = useRoute()
const router = useRouter()
const toast = useToast()
const registry = useLeaveGuard("Some targets haven't saved yet. Leave anyway?")
const { buildPreview, copyPreview, savePreview } = useScheduleBuilderV2()
const { version: inputsVersion } = useBuildInputs()

const plus = (iso: string, n: number) => {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number)
  return toLocalISO(addDays(new Date(y, m - 1, d), n))
}

// ---- the day. The server knows the team's own today and which days it works; until it
// answers, and if it can't, the browser's calendar stands in.
const calendar = ref<{ today: string; next: string; closed_days: { day: string; name: string }[]; open_weekend: WeekendKey[] } | null>(null)
const today = computed(() => calendar.value?.today ?? toLocalISO(new Date()))
const date = ref(isCalendarDate(route.query.date) ? route.query.date : '')
const dated = ref(!!date.value)
const holiday = computed(() => calendar.value?.closed_days.find((c) => c.day === date.value)?.name ?? '')
const weekendClosed = computed(() => !!calendar.value && !!date.value && !isWorkingDay(date.value, calendar.value.open_weekend))
/** `min` only greys days out in the calendar: a typed date or a cleared box gets past it. */
const dateProblem = computed(() => {
  if (!dated.value) return ''
  if (!date.value) return 'Pick a day first.'
  return date.value < today.value ? 'That day has passed. Pick today or a later day.' : ''
})
onMounted(async () => {
  calendar.value = await $fetch<any>('/api/schedule/calendar').catch(() => null)
  if (!dated.value) date.value = calendar.value?.next ?? plus(today.value, 1)
  dated.value = true
})

const scheduled = ref(false)
const problems = ref<EngineAction[]>([])
const pick = (day: string) => {
  date.value = isCalendarDate(day) ? day : ''
  problems.value = []
  router.replace({ query: { ...route.query, date: date.value || undefined } })
}
const step = (n: number) => pick(plus(date.value, n))

// ---- where on the page
const tab = computed(() => (TABS.some((t) => t.key === route.query.tab) ? String(route.query.tab) : 'schedule'))
const go = (query: Record<string, string | undefined>) => router.push({ query: { date: route.query.date as string | undefined, ...query } })
const setTab = (key: string) => {
  fixPerson.value = undefined
  if (key === 'schedule' && preview.value) return backToPreview()
  return go({ tab: key === 'schedule' ? undefined : key })
}

// ---- the preview
const preview = ref<DayPreview | null>(null)
const showing = computed(() => route.query.view === 'preview' && !!preview.value)
const madeWith = ref(0)
const working = ref(false)
const copying = ref(false)
const copySource = ref('')
/** Today, or the day before when it's today being made. */
const copyDefault = computed(() => (date.value === today.value ? plus(today.value, -1) : today.value))

const make = async (how: () => ReturnType<typeof buildPreview>) => {
  if (working.value || dateProblem.value || !date.value) return
  working.value = true
  problems.value = []
  saveError.value = ''
  // A target typed a moment ago is part of the build.
  await registry.whenIdle()
  const version = inputsVersion.value
  const made = await how()
  earlier.value = []
  working.value = false
  if (isPreview(made)) {
    preview.value = made
    madeWith.value = version
    if (!showing.value) go({ view: 'preview' })
  } else {
    preview.value = null
    problems.value = made.problems
    if (route.query.view || route.query.tab) go({})
  }
}
/** A shuffled day that has to be built again (a target changed) is shuffled the same way. */
const build = () => {
  copying.value = false
  const same = preview.value?.shuffle
  return make(() => buildPreview(date.value, same))
}
const copyFrom = (from: string) => {
  if (!isCalendarDate(from)) return
  copying.value = true
  copySource.value = from
  return make(() => copyPreview(from, date.value))
}
/**
 * From a date box. Typed on a keyboard it changes at every digit ("0002" on the way to 2026),
 * so this waits for the typing to stop. Save waits with it: the box and the day must agree.
 */
const copySoon = ref(false)
let typing: ReturnType<typeof setTimeout> | undefined
const copyTyped = (from: string) => {
  clearTimeout(typing)
  copySoon.value = isCalendarDate(from) && from >= '2000'
  if (!copySoon.value) return
  copySource.value = from
  typing = setTimeout(() => {
    if (working.value) return copyTyped(from)
    copySoon.value = false
    void copyFrom(from)
  }, 600)
}
const stopTyping = () => { clearTimeout(typing); copySoon.value = false }
onBeforeUnmount(stopTyping)
// Back on a preview whose targets or required assignments have changed: it builds itself
// again. There is no "Build again" button, as the same data always builds the same day.
watch(showing, (now) => { if (now && madeWith.value !== inputsVersion.value) copying.value ? copyFrom(copySource.value) : build() })
/** The days shuffled away from, so the one they liked can be had back. */
const earlier = ref<DayPreview[]>([])
const shuffling = ref(false)
const shuffle = async () => {
  const shown = preview.value
  if (!shown || working.value || saving.value || copySoon.value) return
  working.value = shuffling.value = true
  saveError.value = ''
  const version = inputsVersion.value
  const made = await buildPreview(shown.date, Math.floor(Math.random() * 2 ** 31), shown)
  working.value = shuffling.value = false
  if (preview.value !== shown) return // they left meanwhile
  // Whatever went wrong, the day on screen is still good.
  if (!isPreview(made)) { saveError.value = made.problems.map((p) => p.message).join(' '); return }
  earlier.value.push(shown)
  preview.value = made
  madeWith.value = version
}
const unshuffle = () => {
  saveError.value = ''
  preview.value = earlier.value.pop() ?? preview.value
}
watch(preview, (p) => { if (!p) earlier.value = [] })
// Left for the day itself (Back, or the address): the preview is over.
watch(() => [route.query.view, route.query.tab], ([view, t]) => { if (!view && !t) { stopTyping(); preview.value = null } })
// An address that says preview, with none made: a reload, or a link somebody kept.
if (route.query.view === 'preview') router.replace({ query: { date: route.query.date } })

const backToPreview = () => go({ view: 'preview' })
const discard = () => { stopTyping(); preview.value = null; go({}) }

// ---- fixing something the builder reported, and back
const fixPerson = ref<string>()
const fixing = ref(false)
const fix = (action: EngineAction) => {
  fixPerson.value = action.employeeId
  fixing.value = action.fix === 'required-assignments' && !!preview.value
  go({ tab: action.fix === 'required-assignments' ? 'required' : 'targets' })
}
const afterRequired = () => {
  if (!fixing.value || !preview.value) return
  fixing.value = false
  fixPerson.value = undefined
  backToPreview()
}

// ---- saving exactly what was shown
const saving = ref(false)
const saveError = ref('')
const conflict = ref<{ who: string; when: string } | null>(null)
const save = async (anyway = false) => {
  if (!preview.value || saving.value) return
  saving.value = true
  saveError.value = ''
  const day = preview.value.date
  const result = await savePreview(preview.value, anyway)
  saving.value = false
  if (result.ok) {
    toast.success(`Schedule saved for ${outlookDate(day)}`)
    await navigateTo(`/schedule/${day}`)
  } else if ('conflict' in result) conflict.value = result.conflict
  else saveError.value = `It wasn't saved. ${result.error}`
}
</script>
