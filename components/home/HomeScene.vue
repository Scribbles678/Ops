<!--
  Home's background, filling whatever it's put in: the Abbott logo, large and very faint, and
  under it the scene, if one was chosen (utils/homeScenes.ts). `paused` stands still; starting
  that way, it shows a moment with something to see. The logo is public/abbott_logo.svg.
-->
<template>
  <div ref="box" class="home-scene" :class="[color, { paused, small: size.w < 200 }]" aria-hidden="true">
    <div class="home-logo" :style="logo" />
    <!-- eslint-disable-next-line vue/no-v-html -- our own drawings, nothing typed by anyone -->
    <div v-if="drawn" :key="scene" ref="stage" class="home-stage" :style="stageAt" v-html="drawn.html" />
  </div>
</template>

<script setup lang="ts">
import { homeScene, type HomeColor, type SceneKey } from '~/utils/homeScenes'

const props = defineProps<{ scene: SceneKey; color: HomeColor; paused: boolean }>()

const box = ref<HTMLElement | null>(null)
const stage = ref<HTMLElement | null>(null)
const size = ref({ w: 0, h: 0 })
const drawn = computed(() => homeScene(props.scene))
/** A phone, or a tablet held upright: part of the scene, large, rather than all of it, tiny. */
const upright = computed(() => size.value.h > size.value.w)

const logo = computed(() => {
  const { w, h } = size.value, wide = w * (upright.value ? 0.86 : 0.56)
  // Never up against the greeting above it (pages/index.vue), however low the window is.
  const top = Math.max(h * (upright.value ? 0.3 : 0.245), h > 300 ? h * 0.1 + 104 : 0)
  return { width: `${wide}px`, left: `${(w - wide) / 2}px`, top: `${top}px` }
})
const stageAt = computed(() => {
  const s = drawn.value, { w, h } = size.value
  if (!s) return {}
  const scale = upright.value ? (h * 0.4) / s.height : Math.max(Math.min(w / 1600, (h * s.share) / s.height), w / 2200)
  return { transform: `translate(${w / 2 - s.middle * scale}px, ${h - s.height * scale}px) scale(${scale})` }
})

const measure = () => { if (box.value) size.value = { w: box.value.clientWidth, h: box.value.clientHeight } }
const watching = new ResizeObserver(measure)
onMounted(() => { measure(); watching.observe(box.value!) })
onBeforeUnmount(() => watching.disconnect())

// Standing still from the start: not at the first moment, where there's little to see.
watch(stage, (el) => {
  if (el && props.paused) for (const a of el.getAnimations({ subtree: true })) a.currentTime = drawn.value!.still * 1000
}, { flush: 'post' })
</script>

<style>
.home-scene { position: absolute; inset: 0; overflow: hidden; contain: strict; background: var(--bg); }
.home-scene.pale { --bg: #F0F2FE; --c1: #FAFBFF; --c2: #DDE2FD; --c3: #C0C9FA; --c4: #9AA7F6; --c5: #7485F2; --ink: #2E4AED; }
.home-scene.white { --bg: #fff; --c1: #F2F4FE; --c2: #E1E6FD; --c3: #C6CEFB; --c4: #A1ADF7; --c5: #7D8DF3; --ink: #2E4AED; }
.home-scene.blue { --bg: #2E4AED; --c1: #3B55EE; --c2: #4A62F0; --c3: #6479F3; --c4: #8E9DF6; --c5: #C3CCFB; --ink: #fff; }
.home-logo { position: absolute; aspect-ratio: 800 / 126; background: var(--ink); opacity: .055; mask: url(/abbott_logo.svg) 0 0 / 100% 100% no-repeat; }
.home-scene.blue .home-logo { opacity: .08; }
.home-stage { position: absolute; left: 0; top: 0; transform-origin: 0 0; opacity: .62; }
.home-stage svg, .home-stage div { position: absolute; display: block; transform-origin: 0 0; }
.home-stage svg { overflow: visible; }
/* Only the symbol: the logo's first 148 of 800, 76 px wide. */
.home-symbol { width: 76px; height: 63px; background: var(--ink); opacity: .55; mask: url(/abbott_logo.svg) 0 0 / 410.8px auto no-repeat; }
/* A preview in the list of choices: faint can't be seen that small. */
.home-scene.small .home-logo { opacity: .3; }
.home-scene.small .home-stage { opacity: 1; }
.home-scene.paused * { animation-play-state: paused !important; }
</style>
