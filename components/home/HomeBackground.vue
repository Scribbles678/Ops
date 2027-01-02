<!--
  Choosing Home's background: opened from your name at the bottom of the side menu, beside it, on
  whatever page is open. A choice counts at once; on Home it's seen at once. Shut by Done,
  Escape or a press elsewhere (`close`, with whether the keyboard goes back to the menu).
-->
<template>
  <section ref="panel" aria-label="Background" tabindex="-1" class="panel flex max-h-[calc(100dvh-1rem)] flex-col shadow-xl focus:outline-none" @keydown.esc="emit('close', true)">
    <div class="min-h-0 overflow-y-auto px-4 pt-4">
      <h2 class="text-base font-semibold text-gray-900">Home background</h2>
      <div role="radiogroup" aria-label="Home background" class="mt-1 grid grid-cols-2 gap-x-4">
        <UiCheck v-for="s in HOME_SCENES" :key="s.key" v-model="look.scene" type="radio" name="home-scene" :value="s.key">
          {{ s.label }}
          <span class="relative mt-1.5 block h-16 w-[88px] overflow-hidden rounded border border-gray-300 min-[400px]:w-[114px]"><HomeScene :scene="s.key" :color="look.color" paused /></span>
        </UiCheck>
      </div>
      <h3 class="mb-2 mt-2 text-sm font-medium text-gray-700">Color</h3>
      <UiSegments v-model="look.color" label="Color" :options="HOME_COLORS" />
    </div>
    <div class="flex shrink-0 justify-end gap-2 p-4">
      <button v-if="look.scene !== 'logo'" type="button" class="btn-line" @click="look.paused = !look.paused">{{ look.paused ? 'Play' : 'Pause' }}</button>
      <button type="button" class="btn-line" @click="emit('close', true)">Done</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import HomeScene from '~/components/home/HomeScene.vue'
import { HOME_COLORS, HOME_SCENES } from '~/utils/homeScenes'

const emit = defineEmits<{ close: [back: boolean] }>()
const { look, keep } = useHomeLook()
watch(look, keep, { deep: true })

const panel = ref<HTMLElement | null>(null)
const elsewhere = (e: PointerEvent) => { if (!panel.value?.contains(e.target as Node)) emit('close', false) }
onMounted(() => { panel.value?.focus(); document.addEventListener('pointerdown', elsewhere) })
onBeforeUnmount(() => document.removeEventListener('pointerdown', elsewhere))
</script>
