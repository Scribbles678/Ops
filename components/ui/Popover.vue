<!--
  A menu that opens under its button: the site menu and the account menu in the bar. On a
  phone it comes up from the bottom of the screen (`sheet`). Escape, a press outside and
  picking something close it, and focus goes back to the button. Arrow keys move between
  its lines. docs/UI-STANDARD.md.
-->
<template>
  <div ref="box" class="relative" :class="boxClass" @keydown.esc.stop="close()">
    <button ref="opener" type="button" v-bind="$attrs" :aria-expanded="open" aria-haspopup="true" @click="open ? close() : show()"><slot name="button" /></button>
    <template v-if="open">
      <div v-if="sheet" class="fixed inset-0 z-40 bg-black/40 sm:hidden" @click="close()"></div>
      <div
        ref="panel"
        role="group"
        :aria-label="label"
        class="absolute z-50 mt-1 rounded-lg border border-gray-300 bg-white shadow-lg"
        :class="[side === 'right' ? 'right-0' : 'left-0', sheet ? 'max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-b-none max-sm:rounded-t-xl' : '', width]"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
      >
        <slot :close="close" />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false })
withDefaults(defineProps<{ label: string; side?: 'left' | 'right'; sheet?: boolean; /** The panel's width classes. */ width?: string; /** Classes for what holds the button: where it sits in its row. */ boxClass?: string }>(), { side: 'left', sheet: false, width: 'w-64', boxClass: '' })
const emit = defineEmits<{ open: [] }>()

const open = ref(false)
const box = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const opener = ref<HTMLElement | null>(null)

const lines = () => [...(panel.value?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input') ?? [])]
const show = async () => {
  open.value = true
  emit('open')
  await nextTick()
  // With a finger, a focused box brings up the keyboard over the list.
  const finger = window.matchMedia('(pointer: coarse)').matches
  const box = lines().find((e) => e.matches('input'))
  const first = (!finger && box) || panel.value?.querySelector<HTMLElement>('[aria-current="true"]') || lines().find((e) => !e.matches('input'))
  first?.focus()
}
const close = (back = true) => {
  if (!open.value) return
  open.value = false
  if (back) opener.value?.focus()
}
const move = (by: number) => {
  const all = lines(), at = all.indexOf(document.activeElement as HTMLElement)
  all[Math.min(all.length - 1, Math.max(0, at + by))]?.focus()
}
const onOutside = (e: Event) => { if (!box.value?.contains(e.target as Node)) close(false) }
onMounted(() => document.addEventListener('pointerdown', onOutside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
defineExpose({ close })
</script>
