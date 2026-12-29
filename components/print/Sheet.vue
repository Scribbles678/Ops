<!--
  A printed page: whatever is in the slot, alone on letter paper, landscape. Mount it with
  v-if to print; it opens the browser's print window by itself (which also saves as PDF) and
  emits `done` afterwards. `title` is the name a saved PDF gets. The rules that hide the app
  around it are in assets/css/main.css (.print-sheet).
-->
<template>
  <Teleport to="body">
    <div ref="sheet" class="print-sheet"><slot /></div>
  </Teleport>
</template>

<script setup lang="ts">
/** `onePage`: shrink to one page when it nearly fits. Past MIN_ZOOM it would be too small to read, and takes two. */
const props = defineProps<{ title: string; onePage?: boolean }>()
const PAGE = { width: 979, height: 730 } // letter landscape minus the margins, in CSS px
const MIN_ZOOM = 0.72
const emit = defineEmits<{ done: [] }>()

let was = ''
const sheet = ref<HTMLElement | null>(null)
/** Lay it out off screen at the paper's width and shrink until it fits. */
const fit = () => {
  const el = sheet.value!
  el.style.cssText = `display: block; position: absolute; left: -99999px; top: 0; width: ${PAGE.width}px`
  let zoom = 1
  while (zoom > MIN_ZOOM && el.scrollHeight * zoom > PAGE.height) { zoom = Math.round((zoom - 0.02) * 100) / 100; el.style.width = `${PAGE.width / zoom}px` }
  const fits = el.scrollHeight * zoom <= PAGE.height
  el.style.cssText = fits && zoom < 1 ? `zoom: ${zoom}` : ''
}
const page = import.meta.client ? document.createElement('style') : null
const finished = () => emit('done')
onMounted(async () => {
  was = document.title
  document.title = props.title
  page!.textContent = '@page { size: letter landscape; margin: 0.4in; @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 11px "Segoe UI", system-ui, sans-serif } }'
  document.head.append(page!)
  document.body.classList.add('printing')
  window.addEventListener('afterprint', finished)
  await nextTick()
  if (props.onePage) fit()
  window.print()
})
onBeforeUnmount(() => {
  window.removeEventListener('afterprint', finished)
  document.body.classList.remove('printing')
  document.title = was
  page!.remove()
})
</script>
