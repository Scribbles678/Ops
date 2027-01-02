<!--
  The iPad on the operations floor: today's schedule, a line per person under their shift, scrolled up and
  down with a finger. Abbott blue on top, navy below (Michael, Jan 2027). Read from a distance and
  left open for weeks, so it has to look after itself: see docs/PTO-AND-REQUESTS.md.
-->
<template>
  <div class="min-h-screen bg-[#00004F] pb-4 text-white">
    <div class="sticky top-0 z-30">
      <header class="flex min-h-[76px] flex-wrap items-center gap-x-5 gap-y-2 bg-abbott px-4 py-3 sm:px-5">
        <img src="/abbott_logo.svg" alt="Abbott" class="h-5 w-auto brightness-0 invert sm:h-6 lg:h-7" />
        <h1 class="text-lg text-[#E3E7FE] max-sm:order-3 lg:text-xl">{{ dateText }}</h1>
        <time class="ml-auto whitespace-nowrap text-3xl font-bold tabular-nums tracking-tight lg:text-[38px]">{{ formatTimeOfDay(nowMin) }}</time>
        <div class="flex gap-2 max-sm:order-4 max-sm:w-full">
          <NuxtLink v-if="user && !user.is_display_user" to="/" class="btn-line">Home</NuxtLink>
          <button type="button" class="btn-line !min-h-[48px] !border-white !text-base !font-semibold !text-abbott-dark max-sm:flex-1 max-sm:!whitespace-normal max-sm:leading-tight" @click="asking = true">Time off or schedule change</button>
        </div>
      </header>
      <p v-if="snap && old" role="alert" class="bg-[#FFD24D] px-4 py-2 text-center text-lg font-semibold text-[#3A2500]">
        Can't reach the schedule. This is how it was at {{ formatTimeOfDay(siteMinutes(snap.at, zone)) }}.
      </p>
    </div>

    <main v-if="snap && snap.assignments.length" class="mx-auto max-w-[1700px] space-y-3 px-3 pt-3 sm:px-4">
      <section v-for="s in shifts" :key="s.id" class="overflow-hidden rounded-xl border border-[#2B2B94] bg-[#0B0B6E]">
        <div class="flex items-baseline justify-between gap-4 bg-[#1B1B86] px-4 py-1.5">
          <h2 class="text-xl font-bold">{{ s.name }}</h2>
          <span class="whitespace-nowrap text-base text-[#D6DBFC]">{{ s.people.length }} {{ s.people.length === 1 ? 'person' : 'people' }}</span>
        </div>
        <ul v-if="s.people.length" class="divide-y divide-[#2B2B94]">
          <li v-for="p in s.people" :key="p.id" class="gap-3 px-4 py-1.5 sm:flex sm:items-center lg:gap-4" data-person>
            <h3 class="text-lg font-semibold leading-tight max-sm:mb-1.5 sm:w-32 sm:shrink-0 lg:w-48 lg:text-xl lg:leading-tight">{{ p.name }}</h3>
            <div class="grid flex-1 grid-cols-2 gap-1.5 sm:grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] lg:grid-cols-[repeat(auto-fill,minmax(8.75rem,1fr))]">
              <div
                v-for="b in p.boxes"
                :key="b.key"
                class="min-w-0 rounded-md px-2.5 py-1 leading-tight lg:px-3"
                :class="[b.color ? '' : 'border-2 border-dashed border-[#96A3F5] !py-0.5', boxWhen(b, nowMin) === 'now' ? 'outline outline-[3px] outline-offset-1 outline-white' : '']"
                :style="paint(b)"
                :data-when="boxWhen(b, nowMin)"
              >
                <div class="break-words font-bold leading-tight lg:text-lg lg:leading-tight">{{ b.name }}</div>
                <div class="whitespace-nowrap text-[15px] font-semibold">{{ b.time }}</div>
              </div>
            </div>
          </li>
        </ul>
        <p v-if="s.waiting.length" class="border-t border-[#2B2B94] px-4 py-2.5 text-base text-[#D6DBFC]">
          <b class="font-semibold text-white">Not on a job yet:</b> {{ s.waiting.join('; ') }}
        </p>
      </section>
    </main>

    <main v-else class="grid min-h-[calc(100vh-180px)] place-content-center px-6 text-center">
      <img src="/abbott_logo.svg" alt="" class="mx-auto mb-9 w-[min(520px,75vw)] opacity-[.16] brightness-0 invert" />
      <p class="text-3xl font-semibold" role="status">{{ snap ? 'No schedule for today yet' : failed ? "Can't reach the schedule" : 'Loading…' }}</p>
      <p v-if="snap || failed" class="mt-2 text-xl text-[#D6DBFC]">{{ snap ? 'It shows here as soon as it is made.' : 'Trying again every 30 seconds.' }}</p>
    </main>

    <ScheduleRequestsRequestFormModal v-if="asking" @close="asking = false" @submitted="due = true" />
  </div>
</template>

<script setup lang="ts">
import { siteMinutes } from '~/utils/attendance'
import { boardShifts, boxWhen, type BoardBox, type BoardDay } from '~/utils/board'
import { getTZISODate } from '~/utils/localDate'
import { formatTimeOfDay } from '~/utils/ptoDisplay'
import { textColorOn } from '~/utils/textColor'

// The page behind it is navy too: an iPad shows it when a finger pulls past the top or the end.
useHead({ title: 'Display board', htmlAttrs: { style: 'background:#00004F' } })

/** How often it asks again, and after a try that failed; when what it shows counts as old. */
const EVERY = 120_000, RETRY = 30_000, OLD = 180_000
/** No answer after this long is a failed try: dead Wi-Fi often says nothing at all. */
const GIVE_UP = 20_000
/** A form nobody touches closes: it may show one person's own requests. */
const LEFT_ALONE = 120_000

const { user, sessionEnded, fetchCurrentUser } = useAuth()
// The team's own time zone; until the account has loaded, the device's.
const zone = computed(() => user.value?.team_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone)
const now = ref(Date.now())
const nowMin = computed(() => siteMinutes(now.value, zone.value))
const today = computed(() => getTZISODate(zone.value, new Date(now.value)))
const dateText = computed(() => new Date(`${today.value}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }))

/** Everything on the board, from one moment: replaced whole or not at all. */
const loaded = shallowRef<(BoardDay & { date: string; at: number }) | null>(null)
/** Never another day's schedule under today's date. */
const snap = computed(() => (loaded.value?.date === today.value ? loaded.value : null))
const shifts = computed(() => (snap.value ? boardShifts(snap.value) : []))
const failed = ref(false)
/** Both: an iPad just woken up has an old board for the second it takes to ask again. */
const old = computed(() => failed.value && !!snap.value && now.value - snap.value.at > OLD)

/** Ask at the next tick instead of waiting for the next turn. */
const due = ref(true)
let next = 0, askedFor = '', loading = false, newVersion = false

const load = async () => {
  loading = true
  due.value = false
  // A public page, so the account may not have loaded. Not waited for: its time zone moves the date when it comes.
  if (!user.value) fetchCurrentUser()
  const date = (askedFor = today.value)
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), GIVE_UP)
  const get = (url: string) => $fetch<any[]>(url, { signal: stop.signal })
  try {
    // Keeps the session alive for as long as the page is open.
    await $fetch('/api/auth/refresh', { method: 'POST', signal: stop.signal }).catch(() => {})
    const [shifts, employees, assignments, pto, swaps] = await Promise.all([get('/api/shifts'), get(`/api/employees?on=${date}`), get(`/api/schedule/${date}`), get(`/api/pto/${date}`), get(`/api/shift-swaps/${date}`)])
    loaded.value = { shifts: shifts!, employees: employees!, assignments: assignments!, pto: pto!, swaps: swaps!, date, at: Date.now() }
    failed.value = false
    // A new version of the app is out, and the network is there to fetch it.
    if (newVersion && !asking.value) window.location.reload()
  } catch {
    failed.value = true
  } finally {
    clearTimeout(timer)
    loading = false
    next = Date.now() + (failed.value ? RETRY : EVERY)
  }
}

/** A finished job is a third as bright, in the board's own light text, so it can still be read. */
const paint = (b: BoardBox) => {
  const done = boxWhen(b, nowMin.value) === 'past'
  if (!b.color) return done ? { opacity: 0.7 } : undefined
  return done ? { background: `${b.color}59`, color: '#D6DBFC' } : { background: b.color, color: textColorOn(b.color) }
}

const asking = ref(false)
let touched = 0
const touch = () => { touched = Date.now() }
watch(asking, touch)

const tick = () => {
  now.value = Date.now()
  if (!loading && !sessionEnded.value && (due.value || now.value >= next || askedFor !== today.value)) load()
  // A lead filling it in on their own computer keeps what they typed.
  if (asking.value && user.value?.is_display_user !== false && now.value - touched > LEFT_ALONE) asking.value = false
}

/** Keeps the iPad's screen on, where it can (https, iPadOS 16.4 and up). It lets go whenever the page is hidden. */
const stayOn = () => (navigator as any).wakeLock?.request('screen').catch(() => {})
const back = () => {
  if (document.visibilityState !== 'visible') return
  due.value = true
  stayOn()
}
const online = () => { due.value = true }
watch(sessionEnded, (ended) => { if (!ended) due.value = true })
useNuxtApp().hook('app:manifest:update', () => { newVersion = true })

const TOUCHES = ['pointerdown', 'keydown', 'input', 'scroll'] as const
let ticking: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  for (const t of TOUCHES) window.addEventListener(t, touch, { capture: true, passive: true })
  document.addEventListener('visibilitychange', back)
  window.addEventListener('online', online)
  stayOn()
  tick()
  ticking = setInterval(tick, 1000)
})
onUnmounted(() => {
  clearInterval(ticking)
  for (const t of TOUCHES) window.removeEventListener(t, touch, { capture: true })
  document.removeEventListener('visibilitychange', back)
  window.removeEventListener('online', online)
})
</script>
