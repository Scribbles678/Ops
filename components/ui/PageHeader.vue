<!--
  The top of a page: where Back goes, the title, one line under it, and the page's actions.
  From 640 px the actions are buttons; on a phone they fold into one Menu, so the page's
  own content starts near the top. docs/UI-STANDARD.md.
-->
<template>
  <header class="mb-4">
    <NuxtLink v-if="back" :to="back.to" class="link text-sm">← {{ back.label }}</NuxtLink>
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <h1 class="break-words text-xl font-bold text-gray-900 sm:text-2xl">{{ title }} <UiBadge v-if="badge" class="align-middle">{{ badge }}</UiBadge><slot name="title" /></h1>
        <p v-if="subtitle" class="text-sm text-gray-600">{{ subtitle }}</p>
      </div>
      <slot name="side" />
      <template v-if="actions.length">
        <div class="hidden shrink-0 flex-wrap justify-end gap-2 sm:flex">
          <template v-for="a in actions" :key="a.label">
            <NuxtLink v-if="a.to" :to="a.to" class="btn-line">{{ a.label }}</NuxtLink>
            <button v-else type="button" :class="a.main ? 'btn-main' : 'btn-line'" @click="a.run?.()">{{ a.label }}</button>
          </template>
        </div>
        <div ref="menu" class="relative shrink-0 sm:hidden" @keydown.esc.stop="close">
          <button ref="opener" type="button" class="btn-line" :aria-expanded="open" aria-haspopup="true" @click="open = !open">Menu</button>
          <div v-if="open" class="absolute right-0 z-30 mt-1 w-56 rounded-lg border border-gray-300 bg-white py-1 shadow-lg">
            <template v-for="a in actions" :key="a.label">
              <NuxtLink v-if="a.to" :to="a.to" class="block px-4 py-3 text-base text-gray-900 hover:bg-gray-50">{{ a.label }}</NuxtLink>
              <button v-else type="button" class="block w-full px-4 py-3 text-left text-base text-gray-900 hover:bg-gray-50" @click="open = false; a.run?.()">{{ a.label }}</button>
            </template>
          </div>
        </div>
      </template>
    </div>
  </header>
</template>

<script setup lang="ts">
export interface PageAction { label: string; to?: string; run?: () => void; main?: boolean }
withDefaults(defineProps<{
  title: string
  subtitle?: string
  /** A word beside the title: "View only". */
  badge?: string
  back?: { to: string; label: string } | null
  actions?: PageAction[]
}>(), { subtitle: '', badge: '', back: null, actions: () => [] })

const open = ref(false)
const menu = ref<HTMLElement | null>(null)
const opener = ref<HTMLElement | null>(null)
const close = () => { open.value = false; opener.value?.focus() }
const onOutside = (e: Event) => { if (!menu.value?.contains(e.target as Node)) open.value = false }
onMounted(() => document.addEventListener('pointerdown', onOutside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
</script>
