<!-- Add or edit a vendor (Supplies → Vendors), delete it, or deactivate it. An edit sends only what was changed. -->
<template>
  <UiModal :title="vendor ? `Edit ${vendor.name}` : 'Add a vendor'" size="lg" :busy="busy" @close="emit('close')">
    <form id="vendor-form" class="grid gap-3 sm:grid-cols-2" @submit.prevent="submit">
      <div class="sm:col-span-2">
        <label for="vendor-name" class="field-label">Name</label>
        <input id="vendor-name" v-model="form.name" type="text" maxlength="80" class="field" />
      </div>
      <p class="text-[13px] text-gray-600 sm:col-span-2">Everything below is optional.</p>
      <div>
        <label for="vendor-order-method" class="field-label">How to order</label>
        <select id="vendor-order-method" v-model="form.order_method" class="field">
          <option value="">Not set</option>
          <option v-for="m in methodChoices" :key="m" :value="m">{{ m }}</option>
        </select>
      </div>
      <div>
        <label for="vendor-website" class="field-label">Website</label>
        <input id="vendor-website" v-model="form.website" type="text" inputmode="url" autocapitalize="none" maxlength="500" class="field" />
      </div>
      <div>
        <label for="vendor-lead" class="field-label">From ordering to delivery</label>
        <div class="flex items-center gap-2"><input id="vendor-lead" v-model="form.lead_time_days" type="number" min="0" max="365" step="1" inputmode="numeric" class="field" aria-describedby="vendor-lead-note" /><span class="shrink-0 text-sm text-gray-700">working days</span></div>
        <p id="vendor-lead-note" class="mt-1 text-[13px] text-gray-600">Count the approvals too. Empty uses the slowest of the last 3 deliveries.</p>
      </div>
      <div>
        <label for="vendor-account" class="field-label">Account number</label>
        <input id="vendor-account" v-model="form.account_number" type="text" maxlength="80" class="field" />
      </div>
      <div class="sm:col-span-2">
        <label for="vendor-contact" class="field-label">Contact name</label>
        <input id="vendor-contact" v-model="form.contact_name" type="text" maxlength="120" class="field" />
      </div>
      <div>
        <label for="vendor-phone" class="field-label">Phone</label>
        <input id="vendor-phone" v-model="form.contact_phone" type="tel" maxlength="40" class="field" />
      </div>
      <div>
        <label for="vendor-email" class="field-label">Email</label>
        <input id="vendor-email" v-model="form.contact_email" type="email" maxlength="200" class="field" />
      </div>
      <div class="sm:col-span-2">
        <label for="vendor-notes" class="field-label">Notes <span class="font-normal text-gray-600">(cut-off times, delivery days)</span></label>
        <textarea id="vendor-notes" v-model="form.notes" rows="3" maxlength="1000" class="field" />
      </div>
    </form>
    <button v-if="vendor" type="button" class="link !mb-0 !mt-3 !text-red-700" :disabled="busy" @click="openDelete">Delete this vendor</button>

    <template #footer>
      <p v-if="error" role="alert" class="form-error w-full">{{ error }}</p>
      <!-- The How to order choices, without leaving the window -->
      <button type="button" class="btn-line mr-auto" :disabled="busy" @click="listsOpen = true">Settings</button>
      <button type="button" class="btn-line" :disabled="busy" @click="emit('close')">Cancel</button>
      <button type="submit" form="vendor-form" class="btn-main" :disabled="busy">{{ busy ? 'Saving…' : vendor ? 'Save' : 'Add vendor' }}</button>
    </template>
  </UiModal>

  <SuppliesSettingsWindow v-if="listsOpen" layer="top" @close="listsOpen = false" @renamed="followRename" />

  <!-- Refused while the vendor has supplies; Deactivate instead keeps it -->
  <UiConfirmDialog
    v-if="deleting && vendor"
    :title="vendor.supply_count ? `${vendor.name} can't be deleted` : `Delete ${vendor.name}?`"
    :message="vendor.supply_count ? `It has ${countText(vendor.supply_count, 'supply', 'supplies')}. Move ${vendor.supply_count === 1 ? 'it' : 'them'} to another vendor first.` : 'It can\'t be undone.'"
    :confirm-label="vendor.supply_count ? undefined : 'Delete'"
    :busy-label="removing === 'delete' ? 'Deleting…' : 'Delete'"
    danger
    :secondary-label="vendor.is_active ? (removing === 'deactivate' ? 'Deactivating…' : 'Deactivate instead') : undefined"
    :busy="!!removing"
    :error="deleteError"
    @confirm="remove('delete')"
    @secondary="remove('deactivate')"
    @cancel="deleting = false"
  >
    <p v-if="vendor.is_active" class="mt-3 text-sm text-gray-700">Deactivating keeps the vendor and its supplies, and stops it being offered for new supplies.</p>
  </UiConfirmDialog>
</template>

<script setup lang="ts">
import { useSupplyData, type SupplyVendor } from '~/composables/useSupplyData'
import type { SupplyOptionKind } from '~/utils/supplyOptions'
import { countText, errorText, numOrNull } from '~/utils/supplyFormat'

/** vendor: the one to edit, or null to add one. */
const props = defineProps<{ vendor: SupplyVendor | null }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { supplyOptions } = useSupplyData()
const toast = useToast()

// ---- How to order: the site's own list (Settings) --------------------------------------
const methods = computed(() => supplyOptions.value.order_method.map((o) => o.name))
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const v = props.vendor
const form = reactive({
  name: v?.name ?? '', lead_time_days: (v?.lead_time_days ?? '') as number | string, contact_name: v?.contact_name ?? '',
  contact_phone: v?.contact_phone ?? '', contact_email: v?.contact_email ?? '', website: v?.website ?? '',
  account_number: v?.account_number ?? '', notes: v?.notes ?? '',
  // The list's spelling, so "EMAIL" on an older vendor selects "Email".
  order_method: methods.value.find((m) => same(m, v?.order_method ?? '')) ?? v?.order_method ?? '',
})
const methodChoices = computed(() => (form.order_method && !methods.value.includes(form.order_method) ? [...methods.value, form.order_method] : methods.value))
const listsOpen = ref(false)
const followRename = ({ kind, from, to }: { kind: SupplyOptionKind; from: string; to: string }) => {
  if (kind === 'order_method' && same(form.order_method, from)) form.order_method = to
}
// A choice removed while it was picked here is unpicked. (One a vendor uses can't be removed.)
watch(methods, (names) => { if (form.order_method && !names.some((m) => same(m, form.order_method))) form.order_method = '' })

// ---- Save ------------------------------------------------------------------------------------
const fields = (): Record<string, unknown> => ({
  ...Object.fromEntries(Object.entries(form).map(([k, x]) => [k, typeof x === 'string' ? x.trim() : x])),
  lead_time_days: numOrNull(form.lead_time_days),
})
const opened = fields()
const busy = ref(false)
const error = ref('')
const submit = async () => {
  const now = fields()
  const body = props.vendor ? Object.fromEntries(Object.entries(now).filter(([k, x]) => x !== opened[k])) : now
  if (!Object.keys(body).length) return emit('close')
  busy.value = true
  error.value = ''
  try {
    const saved = props.vendor
      ? await $fetch<SupplyVendor>(`/api/supply-vendors/${props.vendor.id}`, { method: 'PUT', body })
      : await $fetch<SupplyVendor>('/api/supply-vendors', { method: 'POST', body })
    toast.success(`${props.vendor ? 'Saved' : 'Added'} ${saved.name}.`)
    emit('saved')
  } catch (err: any) {
    error.value = errorText(err, 'The vendor was not saved.')
  } finally {
    busy.value = false
  }
}

// ---- Delete, or deactivate instead ----------------------------------------------------------------
const deleting = ref(false)
const removing = ref<'' | 'delete' | 'deactivate'>('')
const deleteError = ref('')
const openDelete = () => { deleteError.value = ''; deleting.value = true }
const remove = async (how: 'delete' | 'deactivate') => {
  const { id, name } = props.vendor!
  removing.value = how
  deleteError.value = ''
  try {
    await $fetch(`/api/supply-vendors/${id}`, how === 'delete' ? { method: 'DELETE' } : { method: 'PUT', body: { is_active: false } })
    toast.success(`${how === 'delete' ? 'Deleted' : 'Deactivated'} ${name}.`)
    emit('saved')
  } catch (err: any) {
    deleteError.value = errorText(err, `${name} was not ${how === 'delete' ? 'deleted' : 'deactivated'}.`)
  } finally {
    removing.value = ''
  }
}
</script>
