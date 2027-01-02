<!--
  One how-to guide: a picture of the app that plays like a short silent video, and the steps beside
  it. Pressing a step plays just that one. The pictures are real ones, taken by
  scripts/guide-pictures.mjs, a set for a computer and one for a phone. Without them (or while they
  load) the steps are still there to read. docs/HOW-TO-GUIDES.md.
-->
<template>
  <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
    <div class="min-w-0">
      <UiLoadState v-if="!shots" :state="failed ? 'error' : 'loading'" :message="failed" @retry="load" />
      <template v-else>
        <div ref="stage" class="panel relative scroll-mt-20 overflow-hidden !bg-gray-200" :style="{ aspectRatio: phone ? '390 / 440' : '16 / 10' }" role="img" :aria-label="`A picture of the app for step ${cue!.step + 1}: ${steps[cue!.step]}`">
          <div class="absolute left-0 top-0 origin-top-left" :class="MOVE" :style="{ width: `${shots.width}px`, height: `${shots.height}px`, transform: `scale(${view.k}) translate(${-view.x}px, ${-view.y}px)` }">
            <img v-for="(c, i) in shots.cues" :key="c.pic" :src="`${folder}/${c.pic}`" alt="" class="absolute inset-0 h-full w-full" :class="i === now ? '' : 'opacity-0'" />
            <div v-if="cue!.at" class="absolute rounded-lg border-orange-500" :class="MOVE" :style="{ left: `${cue!.at[0] - RING}px`, top: `${cue!.at[1] - RING}px`, width: `${cue!.at[2] + RING * 2}px`, height: `${cue!.at[3] + RING * 2}px`, borderWidth: `${3 / view.k}px` }" />
          </div>
          <div v-if="cue!.at && cue!.press" class="pointer-events-none absolute left-0 top-0" :class="MOVE" :style="{ transform: `translate(${(cue!.at[0] + cue!.at[2] * 0.6 - view.x) * view.k}px, ${(cue!.at[1] + cue!.at[3] * 0.6 - view.y) * view.k}px)` }">
            <span v-if="pressing" class="absolute -left-4 -top-4 h-9 w-9 rounded-full bg-orange-500/60 motion-safe:animate-ping" />
            <svg class="relative h-8 w-8 drop-shadow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 2l14 11h-7l4 8-3 1.300-4-8-4 5z" fill="#111827" stroke="#fff" stroke-width="1.500" /></svg>
          </div>
        </div>
        <button type="button" class="btn-main mt-3 min-w-[116px]" @click="playing ? stop() : play()">
          <svg class="h-4 w-4 fill-none stroke-current stroke-2" viewBox="0 0 24 24" aria-hidden="true"><path v-if="playing" d="M7 5v14M17 5v14" /><path v-else d="M7 4l13 8-13 8z" fill="currentColor" /></svg>
          {{ playing ? 'Pause' : ended ? 'Play again' : 'Play' }}
        </button>
      </template>
    </div>
    <ol class="panel divide-y divide-gray-200 self-start overflow-hidden">
      <li v-for="(s, i) in steps" :key="i" :aria-current="lit === i ? 'step' : undefined">
        <button type="button" class="flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-left ring-inset ring-blue-600 focus:outline-none focus-visible:ring-2 disabled:cursor-default" :class="lit === i ? 'bg-blue-50 ring-1' : 'enabled:hover:bg-gray-50'" :disabled="!shots" @click="playStep(i)">
          <span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-abbott text-sm font-semibold text-white">{{ i + 1 }}</span>
          <span class="min-w-0 text-[15px] leading-snug text-gray-900">{{ s }}</span>
        </button>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
import { PRESS, camera, cueAt, cueStarts, type HowToPictures } from '~/utils/howToPlayer'

const props = defineProps<{ id: string; steps: string[] }>()

const MOVE = 'motion-safe:transition-all motion-safe:duration-700 motion-safe:ease-in-out'
/** How far the orange frame stands off what it frames. */
const RING = 5
/** A slow frame, or a tab left for a while, moves the clock no more than this, in seconds. */
const MOST_FRAME = 0.1
/** How long to wait for the pictures before playing anyway, in milliseconds. */
const PICTURES_WAIT = 4000

const folder = computed(() => `/how-to-pictures/${props.id}`)
const pictures = ref<HowToPictures | null>(null)
const failed = ref('')
const narrow = window.matchMedia('(max-width: 639px)')
const phone = ref(narrow.matches)
const shots = computed(() => (pictures.value ? (phone.value ? pictures.value.phone : pictures.value.computer) : null))

const t = ref(0)
const starts = computed(() => cueStarts(shots.value?.cues ?? [], props.steps))
const total = computed(() => starts.value.at(-1)!)
const now = computed(() => cueAt(starts.value, t.value))
const cue = computed(() => shots.value?.cues[now.value] ?? null)
const begun = ref(false)
const lit = computed(() => (begun.value ? (cue.value?.step ?? -1) : -1))
const ended = computed(() => begun.value && t.value >= total.value)
const pressing = computed(() => playing.value && !!cue.value?.press && t.value >= starts.value[now.value + 1]! - PRESS)

// The picture's size on screen: the zoom is worked out from it.
const stage = ref<HTMLElement | null>(null)
const size = ref({ w: 800, h: 500 })
const watcher = new ResizeObserver(([e]) => { size.value = { w: e!.contentRect.width, h: e!.contentRect.height } })
watch(stage, (el, was) => { if (was) watcher.unobserve(was); if (el) watcher.observe(el) })
const view = computed(() => camera(shots.value!, cue.value!, size.value.w, size.value.h))

const playing = ref(false)
/** Where to stop: the end, or the end of the one step that was pressed. */
let until = 0
let last = 0
let frame = 0
const tick = (ms: number) => {
  t.value = Math.min(until, t.value + (last ? Math.min(MOST_FRAME, (ms - last) / 1000) : 0))
  last = ms
  if (t.value >= until) { stop(); return }
  frame = requestAnimationFrame(tick)
}
const stop = () => { playing.value = false; cancelAnimationFrame(frame) }
const run = (to: number) => {
  cancelAnimationFrame(frame)
  begun.value = playing.value = true
  until = to
  last = 0
  frame = requestAnimationFrame(tick)
}
const play = () => {
  if (t.value >= total.value) t.value = 0
  run(total.value)
}
/** Stops a moment before the next step's picture, so the one that was asked for stays on screen. */
const playStep = (step: number) => {
  const cues = shots.value!.cues
  const first = cues.findIndex((c) => c.step === step)
  const end = cues.findLastIndex((c) => c.step === step)
  t.value = starts.value[first]!
  // On a phone the steps are under the picture: bring it back into view.
  stage.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  run(end === cues.length - 1 ? total.value : starts.value[end + 1]! - 0.01)
}

const load = async () => {
  failed.value = ''
  try {
    const got = await $fetch<HowToPictures>(`${folder.value}/places.json`)
    // The app answers an address it doesn't know with its own page.
    if (!got?.computer?.cues) throw new Error('not there')
    pictures.value = got
  } catch {
    failed.value = "The pictures didn't load. The steps are still here."
    return
  }
  await nextTick()
  const images = [...(stage.value?.querySelectorAll('img') ?? [])].map((i) => i.decode().catch(() => {}))
  await Promise.race([Promise.all(images), new Promise((r) => setTimeout(r, PICTURES_WAIT))])
  // Plays by itself, except for someone who asked their computer for less motion, or already pressed something.
  if (!gone && !begun.value && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) play()
}
let gone = false
const onNarrow = () => { stop(); phone.value = narrow.matches; t.value = 0; begun.value = false }
onMounted(() => { narrow.addEventListener('change', onNarrow); load() })
onBeforeUnmount(() => { gone = true; stop(); watcher.disconnect(); narrow.removeEventListener('change', onNarrow) })
</script>
