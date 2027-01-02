<!--
  Home: a greeting on a background each person picks for themselves. No cards and no numbers
  (Michael, Jan 2027): the side menu has every page. The choice is kept on this device, for
  this account. Standing still is the start for anyone whose computer asks for less motion.
-->
<template>
  <div class="relative h-[calc(100dvh-56px)] min-h-[440px] overflow-hidden sm:h-dvh">
    <HomeScene :scene="look.scene" :color="look.color" :paused="look.paused" />

    <div class="absolute inset-x-0 top-[10%] px-5 text-center" :class="look.color === 'blue' ? 'text-white' : 'text-[#1B2559]'">
      <h1 class="text-[27px] font-semibold leading-tight tracking-tight sm:text-4xl">{{ greeting }}</h1>
      <p class="mt-2 text-base" :class="look.color === 'blue' ? '' : 'text-gray-600'">{{ today }}</p>
    </div>

    <div ref="corner" class="absolute bottom-4 right-4 flex max-h-[calc(100%-2rem)] flex-col items-end gap-2" @keydown.esc="close">
      <section v-if="choosing" id="home-background" aria-label="Background" class="panel min-h-0 w-[340px] max-w-[calc(100vw-2rem)] overflow-y-auto p-4 shadow-xl">
        <h2 class="text-base font-semibold text-gray-900">Background</h2>
        <div role="radiogroup" aria-label="Background" class="mt-1 grid grid-cols-2 gap-x-4">
          <UiCheck v-for="s in HOME_SCENES" :key="s.key" v-model="look.scene" type="radio" name="home-scene" :value="s.key">
            {{ s.label }}
            <span class="relative mt-1.5 block h-16 w-[88px] min-[400px]:w-[114px] overflow-hidden rounded border border-gray-300"><HomeScene :scene="s.key" :color="look.color" paused /></span>
          </UiCheck>
        </div>
        <h3 class="mb-2 mt-2 text-sm font-medium text-gray-700">Color</h3>
        <UiSegments v-model="look.color" label="Color" :options="HOME_COLORS" />
      </section>
      <div class="flex gap-2">
        <button v-if="look.scene !== 'logo'" type="button" class="btn-line" @click="look.paused = !look.paused">{{ look.paused ? 'Play' : 'Pause' }}</button>
        <button ref="opener" type="button" class="btn-line" :aria-expanded="choosing" aria-controls="home-background" @click="choosing = !choosing">{{ choosing ? 'Done' : 'Change background' }}</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import HomeScene from '~/components/home/HomeScene.vue'
import { HOME_COLORS, HOME_SCENES, type HomeColor, type SceneKey } from '~/utils/homeScenes'

useHead({ title: 'Home' })
const { user } = useAuth()

// What this person chose on this device. Anything not on offer any more falls back to the first.
const kept = `home-look:${user.value?.id}`
const look = reactive({ scene: HOME_SCENES[0]!.key as SceneKey, color: HOME_COLORS[0]!.key as HomeColor, paused: window.matchMedia('(prefers-reduced-motion: reduce)').matches })
try {
  const was = JSON.parse(localStorage.getItem(kept) ?? '{}')
  if (HOME_SCENES.some((s) => s.key === was.scene)) look.scene = was.scene
  if (HOME_COLORS.some((c) => c.key === was.color)) look.color = was.color
  if (typeof was.paused === 'boolean') look.paused = was.paused
} catch { /* nothing remembered */ }
watch(look, () => { try { localStorage.setItem(kept, JSON.stringify(look)) } catch { /* not remembered, still works */ } })

// A tab stays open overnight: the time is looked up again every minute.
const now = ref(new Date())
const clock = setInterval(() => { now.value = new Date() }, 60_000)
const greeting = computed(() => {
  const hour = now.value.getHours(), first = user.value?.full_name?.trim().split(/\s+/)[0]
  return `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}${first ? `, ${first}` : ''}`
})
const today = computed(() => now.value.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }))

// Open beside the page, not over it, so a choice is seen at once. Shut by Done, Escape or a press elsewhere.
const choosing = ref(false)
const corner = ref<HTMLElement | null>(null)
const opener = ref<HTMLElement | null>(null)
const close = () => { if (choosing.value) { choosing.value = false; opener.value?.focus() } }
const elsewhere = (e: PointerEvent) => { if (!corner.value?.contains(e.target as Node)) choosing.value = false }
onMounted(() => document.addEventListener('pointerdown', elsewhere))
onBeforeUnmount(() => { document.removeEventListener('pointerdown', elsewhere); clearInterval(clock) })
</script>
