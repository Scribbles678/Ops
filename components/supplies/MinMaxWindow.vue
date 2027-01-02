<!--
  Edit one supply from its own page: min, max, daily usage, and its vendor's lead time, which
  every supply from that vendor shares. Only what was changed is sent.
-->
<template>
  <UiModal :title="`Edit ${supply.name}`" size="sm" :busy="busy" @close="close">
    <form id="min-max-form" class="space-y-3" @submit.prevent="save">
      <template v-for="f in FIELDS" :key="f.key">
        <div>
          <label :for="`change-${f.key}`" class="field-label">{{ f.label }}</label>
          <div class="flex items-center gap-2">
            <input :id="`change-${f.key}`" v-model="form[f.key]" type="number" min="0" step="any" inputmode="decimal" class="field" :data-autofocus="f.key === first || undefined" />
            <span class="shrink-0 text-sm text-gray-700">{{ supply.uom }}</span>
          </div>
          <p v-if="numOrNull(form[f.key]) !== supply[f.key]" class="mt-1 text-[13px] text-gray-600">Now {{ supply[f.key] == null ? 'not set' : qtyText(supply[f.key]!) }}</p>
        </div>
        <SuppliesSuggestedMinMax
          v-if="f.key === 'max_qty'"
          v-model:own="own"
          :min="numOrNull(form.min_qty)"
          :max="numOrNull(form.max_qty)"
          :daily-usage="numOrNull(form.daily_usage)"
          :lead-days="leadTimeFrom(supply.lead_time.recent, numOrNull(leadTime)).days"
          :minimum-order="minimumOrderQty(supply)"
          :days-per-week="daysPerWeek"
          @use="(s) => Object.assign(form, s)"
        />
      </template>
      <div>
        <label for="change-lead" class="field-label">From ordering to delivery</label>
        <div class="flex items-center gap-2">
          <input id="change-lead" v-model="leadTime" type="number" min="0" max="365" step="1" inputmode="numeric" class="field" aria-describedby="change-lead-note" />
          <span class="shrink-0 text-sm text-gray-700">working days</span>
        </div>
        <p id="change-lead-note" class="mt-1 text-[13px] text-gray-600">Count the approvals too. For everything from {{ supply.vendor_name }}. {{ leadNote }}</p>
      </div>
    </form>
    <template #footer>
      <p v-if="error" role="alert" class="form-error w-full">{{ error }}</p>
      <button type="button" class="btn-line" :disabled="busy" @click="close">Cancel</button>
      <button type="submit" form="min-max-form" class="btn-main" :disabled="busy">{{ busy ? 'Saving…' : 'Save' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { Supply, SupplyOutlook } from '~/composables/useSupplyData'
import { leadTimeFrom, minimumOrderQty } from '~/utils/supplyMath'
import { errorText, numOrNull } from '~/utils/supplyFormat'
import { lastDeliveriesText, qtyText } from '~/utils/supplyStatus'

type Field = 'min_qty' | 'max_qty' | 'daily_usage'
type Limits = Pick<Supply, 'id' | 'name' | 'uom' | Field> & Pick<SupplyOutlook, 'vendor_id' | 'vendor_name' | 'lead_time' | 'own_min_max' | 'moq' | 'order_unit' | 'order_unit_size'>
/** suggested: a value the page offered, already typed in. */
const props = withDefaults(defineProps<{ supply: Limits; /** The days the site works in a week. */ daysPerWeek: number; suggested?: Partial<Record<Field, number>> }>(), { suggested: () => ({}) })
const emit = defineEmits<{ close: []; saved: [] }>()
const toast = useToast()

const FIELDS: { key: Field; label: string }[] = [
  { key: 'min_qty', label: 'Min (when to order)' }, { key: 'max_qty', label: 'Max' }, { key: 'daily_usage', label: 'Used a working day' },
]
const first = (Object.keys(props.suggested)[0] ?? 'min_qty') as Field
const start = { ...props.supply, ...props.suggested }
const form = reactive<Record<Field, number | string>>({ min_qty: start.min_qty, max_qty: start.max_qty, daily_usage: start.daily_usage ?? '' })

const own = ref(props.supply.own_min_max)

/** The number someone typed for the vendor; null while it's worked out from the deliveries. */
const typedLead = props.supply.lead_time.basis === 'vendor' ? props.supply.lead_time.days : null
const leadTime = ref<number | string>(typedLead ?? '')
const leadNote = computed(() => {
  const { recent } = props.supply.lead_time
  return recent.length ? `${lastDeliveriesText(recent)}. Empty uses the slowest of those.` : ''
})

const busy = ref(false)
const error = ref('')
/** The supply's own numbers are in, whatever happens to the lead time: the page has to show them. */
let savedSome = false
const close = () => (savedSome ? emit('saved') : emit('close'))
const save = async () => {
  const body: Record<string, unknown> = Object.fromEntries(FIELDS.map((f) => [f.key, numOrNull(form[f.key])] as const).filter(([k, v]) => v !== props.supply[k]))
  if (own.value !== props.supply.own_min_max) body.own_min_max = own.value
  const lead = numOrNull(leadTime.value)
  const newLead = lead !== typedLead
  if (!Object.keys(body).length && !newLead) return close()
  busy.value = true
  error.value = ''
  try {
    // The supply first: it's the one that can be refused (a min above the max). Sent again after
    // a failure, the same numbers change nothing.
    if (Object.keys(body).length) { await $fetch(`/api/supplies/${props.supply.id}`, { method: 'PUT', body }); savedSome = true }
    if (newLead) await $fetch(`/api/supply-vendors/${props.supply.vendor_id}`, { method: 'PUT', body: { lead_time_days: lead } })
    toast.success(`Saved ${props.supply.name}.`)
    emit('saved')
  } catch (err: any) {
    error.value = savedSome ? `The days from ordering to delivery weren't saved: ${errorText(err, 'no connection')}` : errorText(err, 'Nothing was saved.')
  } finally {
    busy.value = false
  }
}
</script>
