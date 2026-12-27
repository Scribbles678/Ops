<!--
  A number that saves on its own (useBoxSave). Saving and Saved show as a mark inside the
  box, so nothing moves — a button below used to slip away from the finger pressing it; a
  failure says why under it, with Retry / Undo. What's being typed is kept apart from
  what's saved, so a neighbour's save can't wipe it. Enter saves and tells the parent
  (@enter), which can move to the next box; it stays if the number was refused or a
  question came up first.
-->
<template>
  <div :class="wide ? 'w-full' : 'w-24'">
    <div class="relative">
    <input
      :id="id"
      ref="input"
      type="number"
      min="0"
      step="any"
      inputmode="decimal"
      :value="typing ?? text"
      :aria-label="label"
      :aria-invalid="boxes.stateOf(boxKey) === 'error' || undefined"
      :aria-describedby="boxes.stateOf(boxKey) === 'error' ? `${id}-status` : undefined"
      :disabled="disabled"
      class="field scroll-mt-36 text-right tabular-nums"
      @input="typing = ($event.target as HTMLInputElement).value"
      @change="commit"
      @blur="onBlur"
      @keydown.enter.prevent="onEnter"
    />
    <span class="pointer-events-none absolute inset-y-0 left-2 flex items-center" aria-live="polite">
      <template v-if="boxes.stateOf(boxKey) === 'saving'"><span class="h-3 w-3 animate-spin rounded-full border-2 border-gray-400 border-t-transparent" aria-hidden="true"></span><span class="sr-only">{{ label }}: saving</span></template>
      <template v-else-if="boxes.stateOf(boxKey) === 'saved'"><span class="text-sm font-bold text-green-700" aria-hidden="true">✓</span><span class="sr-only">{{ label }}: saved</span></template>
    </span>
    </div>
    <UiSaveStatus
      v-if="boxes.stateOf(boxKey) === 'error'"
      :id="`${id}-status`"
      class="mt-0.5"
      :state="boxes.stateOf(boxKey)"
      :message="boxes.messageOf(boxKey)"
      :label="label"
      :retryable="boxes.retryableOf(boxKey)"
      undoable
      @retry="boxes.retry(boxKey)"
      @undo="undo"
    />
  </div>
</template>

<script setup lang="ts">
import type { useBoxSave } from '~/composables/useBoxSave'

const props = withDefaults(defineProps<{
  id: string
  boxes: ReturnType<typeof useBoxSave<number | null>>
  boxKey: string
  label: string
  /** Why this value can't be saved, or null. Below 0 and more than 2 decimals are refused already. */
  check?: (value: number | null) => string | null
  /** Called instead of saving, when saving needs a question first. It commits or undoes. */
  before?: (value: number | null) => boolean
  wide?: boolean
  disabled?: boolean
}>(), { check: undefined, before: undefined, wide: false, disabled: false })
const emit = defineEmits<{ enter: [] }>()

const input = ref<HTMLInputElement | null>(null)
const typing = ref<string | null>(null)
const text = computed(() => { const v = props.boxes.draftOf(props.boxKey); return v == null ? '' : String(v) })

/** Save what's in the box. False when it can't go yet: refused, or a question first. */
const commit = (): boolean => {
  const el = input.value!
  const raw = el.value.trim()
  const bad = el.validity.badInput
  const value = raw === '' || bad ? null : Number(raw)
  typing.value = null
  // Leaving the box after Enter: it's on its way already.
  if (!bad && value === props.boxes.draftOf(props.boxKey) && ['saving', 'saved'].includes(props.boxes.stateOf(props.boxKey))) return true
  props.boxes.setDraft(props.boxKey, value)
  const why = bad ? 'Enter a number'
    : value != null && value < 0 ? "Can't be below 0"
    : value != null && Math.abs(value * 100 - Math.round(value * 100)) > 1e-6 ? 'At most 2 decimal places'
    : props.check?.(value) ?? null
  if (why) { props.boxes.invalid(props.boxKey, why); return false }
  if (props.before?.(value)) return false
  props.boxes.commit(props.boxKey)
  return true
}
// The browser reports no change when the same number is typed again ("enter yours again if
// it is right"), so a box showing an error sends it on the way out.
const onBlur = () => {
  if (typing.value !== null && props.boxes.stateOf(props.boxKey) === 'error') commit()
  typing.value = null
}
const undo = () => {
  props.boxes.undo(props.boxKey)
  typing.value = null
  if (input.value) input.value.value = text.value
}
const onEnter = () => { if (commit()) emit('enter') }
defineExpose({ focus: () => input.value?.focus() })
</script>
