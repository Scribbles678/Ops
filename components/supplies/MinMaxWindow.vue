<!-- Change one supply's min, max or daily usage from its own page. Only what was changed is sent. -->
<template>
  <UiModal :title="`Change ${supply.name}`" size="sm" :busy="busy" @close="emit('close')">
    <form id="min-max-form" class="space-y-3" @submit.prevent="save">
      <div v-for="f in FIELDS" :key="f.key">
        <label :for="`change-${f.key}`" class="field-label">{{ f.label }}</label>
        <div class="flex items-center gap-2">
          <input :id="`change-${f.key}`" v-model="form[f.key]" type="number" min="0" step="any" inputmode="decimal" class="field" :data-autofocus="f.key === first || undefined" />
          <span class="shrink-0 text-sm text-gray-700">{{ supply.uom }}</span>
        </div>
        <p v-if="numOrNull(form[f.key]) !== supply[f.key]" class="mt-1 text-[13px] text-gray-600">Now {{ supply[f.key] == null ? 'not set' : qtyText(supply[f.key]!) }}</p>
      </div>
    </form>
    <template #footer>
      <p v-if="error" role="alert" class="form-error w-full">{{ error }}</p>
      <button type="button" class="btn-line" :disabled="busy" @click="emit('close')">Cancel</button>
      <button type="submit" form="min-max-form" class="btn-main" :disabled="busy">{{ busy ? 'Saving…' : 'Save' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { Supply } from '~/composables/useSupplyData'
import { errorText, numOrNull } from '~/utils/supplyFormat'
import { qtyText } from '~/utils/supplyStatus'

type Field = 'min_qty' | 'max_qty' | 'daily_usage'
type Limits = Pick<Supply, 'id' | 'name' | 'uom' | Field>
/** suggested: a value the page offered, already typed in. */
const props = withDefaults(defineProps<{ supply: Limits; suggested?: Partial<Record<Field, number>> }>(), { suggested: () => ({}) })
const emit = defineEmits<{ close: []; saved: [] }>()
const toast = useToast()

const FIELDS: { key: Field; label: string }[] = [
  { key: 'min_qty', label: 'Min (when to order)' }, { key: 'max_qty', label: 'Max' }, { key: 'daily_usage', label: 'Used a working day' },
]
const first = (Object.keys(props.suggested)[0] ?? 'min_qty') as Field
const start = { ...props.supply, ...props.suggested }
const form = reactive<Record<Field, number | string>>({ min_qty: start.min_qty, max_qty: start.max_qty, daily_usage: start.daily_usage ?? '' })

const busy = ref(false)
const error = ref('')
const save = async () => {
  const body = Object.fromEntries(FIELDS.map((f) => [f.key, numOrNull(form[f.key])] as const).filter(([k, v]) => v !== props.supply[k]))
  if (!Object.keys(body).length) return emit('close')
  busy.value = true
  error.value = ''
  try {
    await $fetch(`/api/supplies/${props.supply.id}`, { method: 'PUT', body })
    toast.success(`Saved ${props.supply.name}.`)
    emit('saved')
  } catch (err: any) {
    error.value = errorText(err, 'Nothing was saved.')
  } finally {
    busy.value = false
  }
}
</script>
