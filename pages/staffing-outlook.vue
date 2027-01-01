<!--
  Staffing Outlook (docs/STAFFING-OUTLOOK.md): the next five weeks, the days when the people
  in can't meet the Staffing Targets, and who is off. Team Leads and above, and View only
  accounts given it, for the team they're working in. Every number comes from
  GET /api/staffing-outlook; ?from= (a week) and ?day= keep the view in the address.
-->
<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <NuxtLink v-if="homeLink(user)" to="/" class="link text-sm">← Home</NuxtLink>
      <div class="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div class="min-w-0">
          <h1 class="flex flex-wrap items-center gap-x-2 text-xl font-bold text-gray-900 sm:text-2xl">
            Staffing Outlook <UiHelpButton title="How this is worked out" :how="OUTLOOK_HELP" /> <UiBadge v-if="viewOnly">View only</UiBadge>
          </h1>
          <p v-if="o && !o.problems.length" class="text-sm text-gray-700">
            <template v-if="!workDays.length">No working days in these weeks.</template>
            <template v-else-if="shortDays">Short on <strong class="text-gray-900">{{ shortDays }} of {{ workDays.length }}</strong> working days</template>
            <template v-else>The staffing targets are met on all {{ workDays.length }} working days</template>
          </p>
        </div>
        <div v-if="o" class="flex items-center gap-2">
          <button type="button" class="btn-line w-11 px-0 sm:w-9" aria-label="Earlier weeks" :disabled="!o.earlier || loading" @click="go(o.earlier)">←</button>
          <span class="text-center text-sm font-medium text-gray-900" aria-live="polite">{{ outlookMonthDay(o.from) }} to {{ outlookMonthDay(lastShown) }}</span>
          <button type="button" class="btn-line w-11 px-0 sm:w-9" aria-label="Later weeks" :disabled="!o.later || loading" @click="go(o.later)">→</button>
        </div>
      </div>

      <p v-if="!allowed" class="panel px-4 py-3 text-sm text-gray-700">The Staffing Outlook is for Team Leads and above.</p>
      <UiLoadState v-else-if="!o || loadError" :state="loadError ? 'error' : 'loading'" :message="loadError" @retry="load" />
      <div v-else-if="o.problems.length" class="panel space-y-1 px-4 py-3 text-sm text-gray-700">
        <p v-for="p in o.problems" :key="p">{{ p }}</p>
      </div>

      <div v-else class="space-y-4" :class="loading ? 'opacity-60' : ''" :aria-busy="loading || undefined">
        <section v-if="o.always.length" class="panel px-4 py-3">
          <div class="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 class="text-base font-semibold text-gray-900">Short every day, even with everyone in</h2>
            <NuxtLink v-if="!viewOnly" to="/schedule/tomorrow?tab=targets" class="link text-sm">Staffing Targets</NuxtLink>
          </div>
          <ul class="mt-1 space-y-1 text-sm text-gray-700">
            <li v-for="g in o.always" :key="g.from">
              <strong class="text-gray-900">{{ g.from }} to {{ g.to }}, {{ g.short }} short.</strong> At {{ g.at }}, {{ g.need }} needed and {{ g.in }} on shift. {{ g.why }}
            </li>
          </ul>
        </section>

        <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] lg:gap-5">
          <StaffingOutlookCalendar :outlook="o" :model-value="day?.date ?? ''" @update:model-value="pick" />
          <div class="space-y-4">
            <div ref="panel" class="scroll-mt-4"><StaffingOutlookDayPanel v-if="day" :day="day" /></div>
            <section v-if="o.noSpare.length" class="panel p-4">
              <div class="flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 class="text-base font-semibold text-gray-900">Jobs with nobody to spare</h2>
                <NuxtLink v-if="!viewOnly" to="/details?tab=training-matrix" class="link text-sm">Training Matrix</NuxtLink>
              </div>
              <p class="text-sm text-gray-600">One trained person off and there aren't enough.</p>
              <ul class="mt-2 space-y-1.5 text-sm text-gray-700">
                <li v-for="j in spareShown" :key="j.name"><strong class="text-gray-900">{{ j.name }}:</strong> {{ j.text }}</li>
              </ul>
              <button v-if="o.noSpare.length > SPARE_SHOWN" type="button" class="link mt-1 text-sm" @click="allSpare = !allSpare">{{ allSpare ? 'Show fewer' : `Show all ${o.noSpare.length}` }}</button>
            </section>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { canSeeOutlook, homeLink } from '~/utils/roles'
import { OUTLOOK_HELP, outlookMonthDay } from '~/utils/staffingOutlookDisplay'
import type { StaffingOutlook } from '~/utils/staffingOutlookTypes'

useHead({ title: 'Staffing Outlook' })
const { user, viewOnly } = useAuth()
const allowed = computed(() => canSeeOutlook(user.value))

// ---- The weeks and the day, kept in the address -------------------------------------------
const route = useRoute()
const router = useRouter()
const asked = (key: 'from' | 'day') => { const v = route.query[key]; return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined }
const go = (from: string | null) => { if (from) router.push({ query: { from } }) }
const pick = (date: string) => {
  router.replace({ query: { ...route.query, day: date } })
  // On a phone the day opens under the calendar, off the screen.
  nextTick(() => {
    const top = panel.value?.getBoundingClientRect().top ?? 0
    if (top > window.innerHeight - 120) panel.value?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  })
}
const panel = ref<HTMLElement | null>(null)

// ---- Loading ------------------------------------------------------------------------------
const o = ref<StaffingOutlook | null>(null)
const loading = ref(false)
const loadError = ref('')
let seq = 0
const load = async () => {
  if (!allowed.value) return
  const mine = ++seq
  loading.value = true
  loadError.value = ''
  try {
    const data = await $fetch<StaffingOutlook>('/api/staffing-outlook', { params: { from: asked('from') } })
    if (mine === seq) o.value = data
  } catch (e: any) {
    if (mine === seq) loadError.value = e?.data?.message || "The outlook didn't load."
  } finally {
    if (mine === seq) loading.value = false
  }
}
onMounted(load)
watch(() => route.query.from, load)

// ---- What's shown ---------------------------------------------------------------------------
const workDays = computed(() => (o.value?.days ?? []).filter((d) => !d.closed))
const shortDays = computed(() => workDays.value.filter((d) => d.short).length)
/** The last working weekday of the last week: "Jan 29", not the Sunday after it. */
const lastShown = computed(() => {
  const end = new Date(`${o.value!.to}T12:00:00Z`)
  end.setUTCDate(end.getUTCDate() - 7 + Math.max(...o.value!.weekdays))
  return end.toISOString().slice(0, 10)
})
/** The day in the address; else the first one that's orange, the first that's short, or the first. */
const day = computed(() => {
  const days = o.value?.days ?? []
  return days.find((d) => d.date === asked('day')) ?? days.find((d) => d.worse) ?? days.find((d) => d.short) ?? days[0]
})
const SPARE_SHOWN = 5
const allSpare = ref(false)
const spareShown = computed(() => (allSpare.value ? o.value!.noSpare : o.value!.noSpare.slice(0, SPARE_SHOWN)))
</script>
