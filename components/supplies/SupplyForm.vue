<!--
  Add or edit a supply (Supplies → Setup): the everyday fields, then packaging and
  ordering, then its history and Delete. An edit sends only what was changed here, so it
  can't put back an old value over someone else's newer one.
-->
<template>
  <UiModal :title="supply ? `Edit ${supply.name}` : 'Add a supply'" size="lg" :busy="busy" @close="emit('close')">
    <form id="supply-form" class="grid gap-3 sm:grid-cols-2" @submit.prevent="submit">
      <div class="sm:col-span-2">
        <label for="supply-name" class="field-label">Name</label>
        <input id="supply-name" v-model="form.name" type="text" maxlength="120" class="field" />
      </div>
      <div>
        <label for="supply-vendor" class="field-label">Vendor</label>
        <select id="supply-vendor" v-model="form.vendor_id" class="field">
          <option value="" disabled>Pick a vendor</option>
          <option v-for="v in vendorChoices" :key="v.id" :value="v.id">{{ v.name }}{{ v.is_active ? '' : ' (inactive)' }}</option>
        </select>
      </div>
      <div>
        <label for="supply-category" class="field-label">Category <span class="font-normal text-gray-600">(optional)</span></label>
        <select id="supply-category" v-model="form.category" class="field">
          <option value="">None</option>
          <option v-for="c in categoryChoices" :key="c" :value="c">{{ c }}</option>
        </select>
      </div>
      <div>
        <label for="supply-uom" class="field-label">Counted in</label>
        <select id="supply-uom" v-model="form.uom" class="field">
          <option value="" disabled>Pick a unit</option>
          <option v-for="u in uomChoices" :key="u" :value="u">{{ u }}</option>
        </select>
      </div>
      <div>
        <label for="supply-usage" class="field-label">Used a working day <span class="font-normal text-gray-600">(if known)</span></label>
        <input id="supply-usage" v-model="form.daily_usage" type="number" min="0" step="any" inputmode="decimal" class="field" />
      </div>
      <div>
        <label for="supply-min" class="field-label">Min <span class="font-normal text-gray-600">(when to order)</span></label>
        <input id="supply-min" v-model="form.min_qty" type="number" min="0" step="any" inputmode="decimal" class="field" />
      </div>
      <div>
        <label for="supply-max" class="field-label">Max</label>
        <input id="supply-max" v-model="form.max_qty" type="number" min="0" step="any" inputmode="decimal" class="field" />
      </div>
      <SuppliesSuggestedMinMax
        v-model:own="form.own_min_max"
        class="sm:col-span-2"
        :min="numOrNull(form.min_qty)"
        :max="numOrNull(form.max_qty)"
        :daily-usage="numOrNull(form.daily_usage)"
        :lead-days="leadDays"
        :minimum-order="minimumOrderQty({ moq: numOrNull(form.moq), order_unit: form.order_unit, order_unit_size: numOrNull(form.order_unit_size) })"
        :days-per-week="workDays.length"
        @use="(s) => Object.assign(form, s)"
      />
      <div>
        <label for="supply-price" class="field-label">Price per {{ form.uom || 'unit' }} <span class="font-normal text-gray-600">(optional)</span></label>
        <div class="flex items-center gap-2"><span class="text-gray-700">$</span><input id="supply-price" v-model="form.price" type="number" min="0" step="any" inputmode="decimal" class="field" /></div>
      </div>
      <p v-if="yearly != null" class="self-end pb-2 text-sm text-gray-700">About {{ money(yearly) }} a year</p>
      <div class="sm:col-span-2">
        <label for="supply-description" class="field-label">Description <span class="font-normal text-gray-600">(optional)</span></label>
        <textarea id="supply-description" v-model="form.description" rows="2" maxlength="500" class="field" />
      </div>

      <!-- The supply is always counted in its own unit; a case and a pallet say how many of it
           they hold (counting in cases uses them), and the vendor may sell it by any unit on
           the site's list. The minimum order is in what it's sold by. Migration 042. -->
      <h4 class="mt-2 border-t border-gray-200 pt-4 text-base font-semibold text-gray-900 sm:col-span-2">Packaging and ordering <span class="text-sm font-normal text-gray-600">(optional)</span></h4>
      <div>
        <label for="supply-vendor-part" class="field-label">Vendor part #</label>
        <input id="supply-vendor-part" v-model="form.vendor_part_number" type="text" maxlength="80" class="field" />
      </div>
      <div>
        <label for="supply-sap-part" class="field-label">SAP part #</label>
        <input id="supply-sap-part" v-model="form.sap_part_number" type="text" maxlength="80" class="field" />
      </div>
      <div>
        <label for="supply-case-pack" class="field-label">1 case holds</label>
        <div class="flex items-center gap-2"><input id="supply-case-pack" v-model="form.case_pack" type="number" min="0" step="any" inputmode="decimal" class="field" /><span class="text-sm text-gray-700">{{ form.uom || 'units' }}</span></div>
      </div>
      <div>
        <label for="supply-pallet-cases" class="field-label">1 pallet holds</label>
        <div class="flex items-center gap-2"><input id="supply-pallet-cases" v-model="form.pallet_cases" type="number" min="1" step="1" inputmode="numeric" class="field" /><span class="text-sm text-gray-700">cases</span></div>
        <p v-if="palletSize" class="mt-1 text-[13px] text-gray-600">= {{ qtyText(palletSize) }} {{ form.uom }}</p>
      </div>
      <div>
        <label for="supply-order-unit" class="field-label">Vendor sells it by</label>
        <select id="supply-order-unit" v-model="form.order_unit" class="field" @change="sellUnitChanged">
          <option value="uom">{{ form.uom || 'What it is counted in' }}</option>
          <option v-for="u in sellUnitChoices" :key="u" :value="u">{{ u }}</option>
        </select>
      </div>
      <div v-if="form.order_unit !== 'uom'">
        <label for="supply-order-unit-size" class="field-label">1 {{ form.order_unit }} holds</label>
        <div class="flex items-center gap-2"><input id="supply-order-unit-size" v-model="form.order_unit_size" type="number" min="0" step="any" inputmode="decimal" class="field" /><span class="text-sm text-gray-700">{{ form.uom || 'units' }}</span></div>
      </div>
      <div>
        <label for="supply-moq" class="field-label">Minimum order</label>
        <div class="flex items-center gap-2"><input id="supply-moq" v-model="form.moq" type="number" min="0" step="any" inputmode="decimal" class="field" /><span class="text-sm text-gray-700">{{ sellUnitName }}</span></div>
      </div>
    </form>

    <div v-if="supply" class="mt-4 border-t border-gray-200 pt-2">
      <!-- Who changed min, max, daily usage, price or active, and when (supply_changes) -->
      <button type="button" class="link !my-0" :aria-expanded="historyOpen" @click="toggleHistory">{{ historyOpen ? 'Hide history' : 'History' }}</button>
      <template v-if="historyOpen">
        <p v-if="!history" class="text-sm text-gray-600" role="status">{{ historyError || 'Loading…' }}</p>
        <p v-else-if="!history.length" class="text-sm text-gray-600">No changes to min, max, daily usage or price yet.</p>
        <ul v-else class="divide-y divide-gray-200 text-sm text-gray-900">
          <li v-for="c in history" :key="c.id" class="py-1.5">{{ changeText(c) }}<span class="block text-[13px] text-gray-600">{{ c.changed_by_name || 'Someone' }}, {{ when(c.changed_at) }}</span></li>
        </ul>
      </template>
      <button type="button" class="link !my-0 !flex !text-red-700 sm:mt-2" :disabled="busy" @click="openDelete">Delete this supply</button>
    </div>

    <template #footer>
      <p v-if="error" role="alert" class="form-error w-full">{{ error }}</p>
      <!-- The unit and category lists, without leaving the window -->
      <button type="button" class="btn-line mr-auto" :disabled="busy" @click="listsOpen = true">Settings</button>
      <button type="button" class="btn-line" :disabled="busy" @click="emit('close')">Cancel</button>
      <button type="submit" form="supply-form" class="btn-main" :disabled="busy">{{ busy ? 'Saving…' : supply ? 'Save' : 'Add supply' }}</button>
    </template>
  </UiModal>

  <SuppliesSettingsWindow v-if="listsOpen" layer="top" @close="listsOpen = false" @renamed="followRename" />

  <UiConfirmDialog
    v-if="deleting && supply"
    :title="`Delete ${supply.name}?`"
    message="This erases the supply and its history. It can't be undone."
    confirm-label="Delete"
    :busy-label="removing === 'delete' ? 'Deleting…' : 'Delete'"
    danger
    :secondary-label="supply.is_active ? (removing === 'deactivate' ? 'Deactivating…' : 'Deactivate instead') : undefined"
    :busy="!!removing"
    :error="deleteError"
    @confirm="remove('delete')"
    @secondary="remove('deactivate')"
    @cancel="deleting = false"
  >
    <p v-if="supply.is_active" class="mt-3 text-sm text-gray-700">Deactivating keeps it and its history, and takes it off the counts. You can bring it back later.</p>
  </UiConfirmDialog>
</template>

<script setup lang="ts">
import { useSupplyData, type Supply, type SupplyChange } from '~/composables/useSupplyData'
import type { SupplyOptionKind } from '~/utils/supplyOptions'
import { estimatedAnnualCost, leadTimeFrom, minimumOrderQty, unitPlural, DEFAULT_WORK_DAYS } from '~/utils/supplyMath'
import { errorText, money, numOrNull, unitPrice } from '~/utils/supplyFormat'
import { qtyText } from '~/utils/supplyStatus'

/** supply: the one to edit, or null to add one. */
const props = defineProps<{ supply: Supply | null }>()
/** saved: the list has changed; `fields` are the ones an edit sent. */
const emit = defineEmits<{ close: []; saved: [fields: string[]] }>()
const { vendors, supplyOptions, outlook } = useSupplyData()
const toast = useToast()

// ---- The form -------------------------------------------------------------------------
type NumText = number | string
const listNames = (kind: SupplyOptionKind) => supplyOptions.value[kind].map((o) => o.name)
/** The list's spelling of a value, so "Each" on an older supply selects "each". */
const spelled = (kind: SupplyOptionKind, v: string) => listNames(kind).find((n) => n.toLowerCase() === v.toLowerCase()) ?? v
const onlyVendor = () => { const active = vendors.value.filter((v) => v.is_active); return active.length === 1 ? active[0]!.id : '' }
const s = props.supply
const num = (v: number | null | undefined): NumText => v ?? ''
const form = reactive({
  name: s?.name ?? '', vendor_id: s?.vendor_id ?? onlyVendor(), description: s?.description ?? '',
  vendor_part_number: s?.vendor_part_number ?? '', sap_part_number: s?.sap_part_number ?? '',
  category: spelled('category', s?.category ?? ''), uom: spelled('uom', s?.uom ?? ''),
  min_qty: num(s?.min_qty), max_qty: num(s?.max_qty), daily_usage: num(s?.daily_usage), price: num(s?.price),
  case_pack: num(s?.case_pack), pallet_cases: num(s?.pallet_cases), moq: num(s?.moq),
  order_unit: s?.order_unit ?? 'uom', order_unit_size: num(s?.order_unit_size), own_min_max: s?.own_min_max ?? false,
})
/** What the form says, as the server takes it. It checks the ranges and says why. */
const fields = (): Record<string, unknown> => ({
  name: form.name.trim(), vendor_id: form.vendor_id, description: form.description.trim(),
  vendor_part_number: form.vendor_part_number.trim(), sap_part_number: form.sap_part_number.trim(), category: form.category, uom: form.uom,
  min_qty: numOrNull(form.min_qty), max_qty: numOrNull(form.max_qty), daily_usage: numOrNull(form.daily_usage), price: numOrNull(form.price),
  case_pack: numOrNull(form.case_pack), pallet_cases: numOrNull(form.pallet_cases), moq: numOrNull(form.moq),
  order_unit: form.order_unit, order_unit_size: form.order_unit === 'uom' ? null : numOrNull(form.order_unit_size),
  own_min_max: form.own_min_max,
})
const opened = fields()

const withCurrent = (names: string[], current: string) => (current && !names.includes(current) ? [...names, current] : names)
// A new supply takes an active vendor; an edit keeps showing its own even if inactive.
const vendorChoices = computed(() => vendors.value.filter((v) => v.is_active || v.id === form.vendor_id))
const uomChoices = computed(() => withCurrent(listNames('uom'), form.uom))
const categoryChoices = computed(() => withCurrent(listNames('category'), form.category))
const yearly = computed(() => estimatedAnnualCost(numOrNull(form.daily_usage), numOrNull(form.price), workDays.value))
const workDays = computed(() => outlook.value?.work_days ?? DEFAULT_WORK_DAYS)
/** From ordering to delivery with the vendor picked. */
const leadDays = computed(() => (outlook.value?.lead_times[form.vendor_id] ?? leadTimeFrom([], vendors.value.find((v) => v.id === form.vendor_id)?.lead_time_days ?? null)).days)

// ---- Packaging (migration 042) ----------------------------------------------------------
const palletSize = computed(() => Number(form.case_pack) * Number(form.pallet_cases) || null)
const sellUnitChoices = computed(() =>
  withCurrent(listNames('uom'), form.order_unit === 'uom' ? '' : form.order_unit).filter((u) => u.toLowerCase() !== form.uom.toLowerCase()))
const sellUnitName = computed(() => (form.order_unit === 'uom' ? form.uom || 'units' : unitPlural(form.order_unit)))
/** How many of the counting unit one selling unit holds. */
const sellSize = () => (form.order_unit === 'uom' ? 1 : numOrNull(form.order_unit_size))
// Picking case or pallet takes its size from the boxes above, and the minimum order (in
// the selling unit) is converted when both sizes are known, up to a whole unit.
let sizeBefore = sellSize()
const sellUnitChanged = () => {
  const u = form.order_unit.toLowerCase()
  form.order_unit_size = u === 'case' ? form.case_pack : u === 'pallet' ? palletSize.value ?? '' : ''
  const moq = numOrNull(form.moq)
  const size = sellSize()
  if (moq != null && sizeBefore && size) {
    const counted = moq * sizeBefore
    form.moq = form.order_unit === 'uom' ? Math.round(counted * 100) / 100 : Math.ceil(counted / size - 1e-9)
  }
  sizeBefore = size
}
watch(() => form.order_unit_size, () => { sizeBefore = sellSize() })
// Counted in the selling unit itself: it's sold by the counting unit now.
watch(() => form.uom, (u) => {
  if (u && form.order_unit.toLowerCase() === u.toLowerCase()) Object.assign(form, { order_unit: 'uom', order_unit_size: '' })
})

// ---- Settings opened on top: the lists may change under the form --------------------------
const listsOpen = ref(false)
const followRename = ({ kind, from, to }: { kind: SupplyOptionKind; from: string; to: string }) => {
  if (kind === 'order_method') return // a vendor's list
  if (form[kind].toLowerCase() === from.toLowerCase()) form[kind] = to
  if (kind === 'uom' && form.order_unit.toLowerCase() === from.toLowerCase()) form.order_unit = to
}
// A choice removed while it was picked here is unpicked. (One a supply uses can't be removed.)
watch(supplyOptions, () => {
  for (const kind of ['uom', 'category'] as const) {
    if (form[kind] && !listNames(kind).some((n) => n.toLowerCase() === form[kind].toLowerCase())) form[kind] = ''
  }
})

// ---- Save ------------------------------------------------------------------------------------
const busy = ref(false)
const error = ref('')
const submit = async () => {
  const now = fields()
  const body = props.supply ? Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== opened[k])) : now
  if (!Object.keys(body).length) return emit('close')
  busy.value = true
  error.value = ''
  try {
    const saved = props.supply
      ? await $fetch<Supply>(`/api/supplies/${props.supply.id}`, { method: 'PUT', body })
      : await $fetch<Supply>('/api/supplies', { method: 'POST', body })
    toast.success(`${props.supply ? 'Saved' : 'Added'} ${saved.name}.`)
    emit('saved', Object.keys(body))
  } catch (err: any) {
    error.value = errorText(err, 'The supply was not saved.')
  } finally {
    busy.value = false
  }
}

// ---- History -----------------------------------------------------------------------------------
const historyOpen = ref(false)
const history = ref<SupplyChange[] | null>(null)
const historyError = ref('')
const toggleHistory = async () => {
  historyOpen.value = !historyOpen.value
  if (!historyOpen.value || history.value) return
  historyError.value = ''
  try {
    history.value = await $fetch<SupplyChange[]>(`/api/supplies/${props.supply!.id}/changes`)
  } catch (err: any) {
    historyError.value = errorText(err, "Couldn't load the history.")
  }
}
const FIELD_WORDS = { min_qty: 'Min', max_qty: 'Max', daily_usage: 'Used a day', price: 'Price' }
const changeText = (c: SupplyChange) => {
  if (c.field === 'is_active') return c.new_value === 'true' ? 'Reactivated' : 'Deactivated'
  const shown = (v: string | null) => (v == null ? 'not set' : c.field === 'price' ? unitPrice(Number(v)) : qtyText(Number(v)))
  return `${FIELD_WORDS[c.field]} ${shown(c.old_value)} → ${shown(c.new_value)}`
}
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

// ---- Delete, or deactivate instead ----------------------------------------------------------------
const deleting = ref(false)
const removing = ref<'' | 'delete' | 'deactivate'>('')
const deleteError = ref('')
const openDelete = () => { deleteError.value = ''; deleting.value = true }
const remove = async (how: 'delete' | 'deactivate') => {
  const { id, name } = props.supply!
  removing.value = how
  deleteError.value = ''
  try {
    await $fetch(`/api/supplies/${id}`, how === 'delete' ? { method: 'DELETE' } : { method: 'PUT', body: { is_active: false } })
    toast.success(`${how === 'delete' ? 'Deleted' : 'Deactivated'} ${name}.`)
    emit('saved', [])
  } catch (err: any) {
    deleteError.value = errorText(err, `${name} was not ${how === 'delete' ? 'deleted' : 'deactivated'}.`)
  } finally {
    removing.value = ''
  }
}
</script>
