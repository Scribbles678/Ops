<template>
  <section class="rounded-lg bg-white p-6 shadow" aria-labelledby="vendors-title">
    <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="vendors-title" class="text-lg font-semibold text-gray-900">Vendors</h2>
        <p class="mt-1 text-sm text-gray-500">
          Who the site's supplies are ordered from. The lead time is how many business days an order usually takes to arrive.
        </p>
      </div>
      <button
        type="button"
        class="rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500"
        @click="openForm()"
      >+ Add vendor</button>
    </div>

    <div v-if="state === 'loading'" class="py-8 text-center text-gray-500">Loading vendors…</div>
    <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
      <p class="text-red-700">Couldn't load the vendors: {{ loadError }}</p>
      <button type="button" class="mt-2 font-medium text-red-700 underline" @click="load()">Retry</button>
    </div>
    <p v-else-if="!vendors.length" class="py-6 text-center text-gray-500">No vendors yet. Add the vendors you order from, then their supplies on the Supplies tab.</p>

    <div v-else class="relative overflow-x-auto">
      <table class="min-w-full divide-y divide-gray-200 text-sm">
        <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
          <tr>
            <th scope="col" class="px-4 py-3">Vendor</th>
            <th scope="col" class="px-4 py-3">Lead time</th>
            <th scope="col" class="px-4 py-3">Contact</th>
            <th scope="col" class="px-4 py-3">Ordering</th>
            <th scope="col" class="px-4 py-3">Supplies</th>
            <th scope="col" class="px-4 py-3"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 bg-white">
          <tr v-for="v in vendors" :key="v.id" :class="v.is_active ? '' : 'bg-gray-50 text-gray-500'">
            <td class="px-4 py-3">
              <span class="font-medium" :class="v.is_active ? 'text-gray-900' : 'text-gray-500'">{{ v.name }}</span>
              <span v-if="!v.is_active" class="ml-2 rounded bg-gray-200 px-1.5 py-0.5 text-[11px] font-medium text-gray-600">Inactive</span>
              <span v-if="v.account_number" class="block text-xs text-gray-500">Account {{ v.account_number }}</span>
              <span v-if="v.notes" class="mt-1 block max-w-xs whitespace-pre-line text-xs text-gray-600 line-clamp-2" :title="v.notes">{{ v.notes }}</span>
            </td>
            <td class="whitespace-nowrap px-4 py-3">{{ v.lead_time_days == null ? '—' : `${v.lead_time_days} business day${v.lead_time_days === 1 ? '' : 's'}` }}</td>
            <td class="px-4 py-3">
              <span v-if="!v.contact_name && !v.contact_phone && !v.contact_email">—</span>
              <span v-if="v.contact_name" class="block">{{ v.contact_name }}</span>
              <span v-if="v.contact_phone" class="block">{{ v.contact_phone }}</span>
              <span v-if="v.contact_email" class="block break-all">{{ v.contact_email }}</span>
            </td>
            <td class="px-4 py-3">
              <span v-if="v.order_method" class="block font-medium text-gray-900">{{ v.order_method }}</span>
              <a v-if="v.website" :href="websiteHref(v.website)" target="_blank" rel="noopener noreferrer" class="block break-all text-blue-600 hover:text-blue-800">{{ v.website }}</a>
              <span v-if="!v.order_method && !v.website">—</span>
            </td>
            <td class="whitespace-nowrap px-4 py-3">
              {{ v.active_supply_count }}<span v-if="v.supply_count > v.active_supply_count" class="text-gray-500"> (+{{ v.supply_count - v.active_supply_count }} inactive)</span>
            </td>
            <td class="whitespace-nowrap px-4 py-3 text-right">
              <div class="flex justify-end gap-3">
                <button
                  v-if="!v.is_active"
                  type="button"
                  :disabled="reactivating.has(v.id)"
                  class="text-emerald-700 hover:text-emerald-900 disabled:opacity-50"
                  @click="reactivate(v)"
                >{{ reactivating.has(v.id) ? 'Reactivating…' : 'Reactivate' }}</button>
                <button type="button" class="text-blue-600 hover:text-blue-900" :aria-label="`Edit ${v.name}`" @click="openForm(v)">Edit</button>
                <button type="button" class="text-red-600 hover:text-red-900" :aria-label="`Delete ${v.name}`" @click="openDelete(v)">Delete</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Add / edit: one window, form.id empty when adding -->
    <UiModal v-if="showForm" :title="form.id ? `Edit ${editingName}` : 'Add a vendor'" :busy="formBusy" @close="showForm = false">
      <form id="vendor-form" class="grid grid-cols-1 gap-3 sm:grid-cols-2" @submit.prevent="submitForm">
        <div class="sm:col-span-2">
          <label for="vendor-name" class="mb-1 block text-sm font-medium text-gray-700">Vendor name</label>
          <input id="vendor-name" v-model="form.name" type="text" maxlength="80" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label for="vendor-lead" class="mb-1 block text-sm font-medium text-gray-700">Typical lead time</label>
          <div class="flex items-center gap-2">
            <input id="vendor-lead" v-model="form.lead_time_days" type="number" min="0" max="365" step="1" inputmode="numeric" class="w-24 rounded-md border border-gray-300 px-3 py-2" />
            <span class="text-sm text-gray-600">business days</span>
          </div>
        </div>
        <div>
          <label for="vendor-account" class="mb-1 block text-sm font-medium text-gray-700">Account number</label>
          <input id="vendor-account" v-model="form.account_number" type="text" maxlength="80" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label for="vendor-contact" class="mb-1 block text-sm font-medium text-gray-700">Contact name</label>
          <input id="vendor-contact" v-model="form.contact_name" type="text" maxlength="120" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label for="vendor-phone" class="mb-1 block text-sm font-medium text-gray-700">Phone</label>
          <input id="vendor-phone" v-model="form.contact_phone" type="tel" maxlength="40" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label for="vendor-email" class="mb-1 block text-sm font-medium text-gray-700">Email</label>
          <input id="vendor-email" v-model="form.contact_email" type="email" maxlength="200" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label for="vendor-order-method" class="mb-1 block text-sm font-medium text-gray-700">How to order</label>
          <select id="vendor-order-method" v-model="form.order_method" class="w-full rounded-md border border-gray-300 bg-white px-3 py-2">
            <option value="">Not set</option>
            <option v-for="m in orderMethodChoices" :key="m" :value="m">{{ m }}</option>
          </select>
        </div>
        <div>
          <label for="vendor-website" class="mb-1 block text-sm font-medium text-gray-700">Website / ordering link</label>
          <input id="vendor-website" v-model="form.website" type="text" maxlength="500" placeholder="https://" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div class="sm:col-span-2">
          <label for="vendor-notes" class="mb-1 block text-sm font-medium text-gray-700">Notes <span class="font-normal text-gray-500">(optional)</span></label>
          <textarea
            id="vendor-notes"
            v-model="form.notes"
            rows="3"
            maxlength="1000"
            placeholder="Anything else: order cut-off times, delivery days, who to call when it's late…"
            class="w-full rounded-md border border-gray-300 px-3 py-2"
          />
        </div>
        <p v-if="formError" role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">{{ formError }}</p>
      </form>
      <template #footer>
        <!-- Add to or edit the How to order choices without leaving the window -->
        <button
          type="button"
          :disabled="formBusy"
          class="mr-auto rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          title="Add or edit the How to order choices"
          @click="settingsOpen = true"
        >Settings</button>
        <button type="button" :disabled="formBusy" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="showForm = false">Cancel</button>
        <button
          type="submit"
          form="vendor-form"
          :disabled="formBusy || !form.name.trim()"
          class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >{{ formBusy ? 'Saving…' : form.id ? 'Save' : 'Add vendor' }}</button>
      </template>
    </UiModal>

    <!-- Settings (the How to order list is there), above the vendor window when opened from it -->
    <SuppliesSettingsWindow v-if="settingsOpen" :layer="showForm ? 'top' : 'normal'" @close="settingsOpen = false" @renamed="followRename" />

    <!-- Delete: refused while the vendor has supplies; Deactivate instead keeps it -->
    <UiConfirmDialog
      v-if="deleting"
      :title="`Delete ${deleting.name}?`"
      :message="deleting.supply_count ? undefined : 'Deleting permanently can\'t be undone.'"
      :items="deleting.supply_count
        ? [`It has ${deleting.supply_count} suppl${deleting.supply_count === 1 ? 'y' : 'ies'}. Move ${deleting.supply_count === 1 ? 'it' : 'them'} to another vendor before deleting it.`]
        : undefined"
      confirm-label="Delete permanently"
      :busy-label="busy === 'delete' ? 'Deleting…' : 'Delete permanently'"
      danger
      :confirm-disabled="deleting.supply_count > 0"
      :secondary-label="deleting.is_active ? (busy === 'deactivate' ? 'Deactivating…' : 'Deactivate instead') : undefined"
      :busy="!!busy"
      :error="deleteError"
      @confirm="confirmDelete"
      @secondary="deactivate"
      @cancel="deleting = null"
    >
      <p v-if="deleting.is_active" class="mt-3 text-sm text-gray-600">
        Deactivating keeps the vendor and its supplies, and stops it being offered for new supplies.
      </p>
    </UiConfirmDialog>
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type SupplyVendor } from '~/composables/useSupplyData'
import type { SupplyOptionKind } from '~/utils/supplyOptions'

/** Supplies → Vendors (docs/SUPPLIES.md): add, edit, deactivate or delete the site's vendors. */
const { vendors, supplyOptions, loadVendors, loadSupplies, loadOptions } = useSupplyData()
const toast = useToast()
const errorText = (err: any, fallback: string) => err?.data?.message || err?.message || fallback

// ---- Loading: the list never swaps for a spinner after its first load -------------
const state = ref<'loading' | 'error' | 'ready'>(vendors.value.length ? 'ready' : 'loading')
const loadError = ref('')
const load = async () => {
  try {
    await Promise.all([loadVendors(), loadOptions()])
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    if (state.value === 'ready') toast.error(`Couldn't refresh the vendors: ${errorText(err, 'unknown error')}`)
    else {
      loadError.value = errorText(err, 'unknown error')
      state.value = 'error'
    }
  }
}
onMounted(load)

/** A vendor changed: refresh it, and the supplies list that shows vendor names. */
const refresh = () => Promise.all([load(), loadSupplies().catch(() => {})])

const websiteHref = (w: string) => (/^https?:\/\//i.test(w) ? w : `https://${w}`)

// ---- How to order: the site's own list (Settings; supply_options kind order_method) ----
const settingsOpen = ref(false)
const methodNames = computed(() => supplyOptions.value.order_method.map((o) => o.name))
/** The list, plus the vendor's own value if it isn't on it (never shown blank). */
const orderMethodChoices = computed(() => {
  const v = form.value.order_method
  return v && !methodNames.value.includes(v) ? [...methodNames.value, v] : methodNames.value
})
/** The list's spelling of a value, so "EMAIL" on an older vendor selects "Email". */
const spelledMethod = (v: string | null) => (v ? methodNames.value.find((n) => n.toLowerCase() === v.toLowerCase()) ?? v : '')
/** A renamed choice the open form had picked follows the new name. */
const followRename = ({ kind, from, to }: { kind: SupplyOptionKind; from: string; to: string }) => {
  if (kind === 'order_method' && form.value.order_method.toLowerCase() === from.toLowerCase()) form.value.order_method = to
}
// A choice removed while the form had it picked (never saved, so nothing uses it) is unpicked.
watch(methodNames, (names) => {
  const v = form.value.order_method
  if (v && !names.some((n) => n.toLowerCase() === v.toLowerCase())) form.value.order_method = ''
})

// ---- Add / edit --------------------------------------------------------------------
const blankForm = () => ({
  id: '', name: '', lead_time_days: '' as string | number, contact_name: '', contact_phone: '',
  contact_email: '', website: '', account_number: '', notes: '', order_method: '',
})
const form = ref(blankForm())
const editingName = ref('')
const showForm = ref(false)
const formBusy = ref(false)
const formError = ref('')
const openForm = (v?: SupplyVendor) => {
  form.value = v
    ? {
        id: v.id, name: v.name, lead_time_days: v.lead_time_days ?? '', contact_name: v.contact_name ?? '',
        contact_phone: v.contact_phone ?? '', contact_email: v.contact_email ?? '', website: v.website ?? '',
        account_number: v.account_number ?? '', notes: v.notes ?? '', order_method: spelledMethod(v.order_method),
      }
    : blankForm()
  editingName.value = v?.name ?? ''
  formError.value = ''
  showForm.value = true
}
const submitForm = async () => {
  const f = form.value
  const lead = f.lead_time_days === '' || f.lead_time_days === null ? null : Number(f.lead_time_days)
  const body = {
    name: f.name.trim(), lead_time_days: lead, contact_name: f.contact_name, contact_phone: f.contact_phone,
    contact_email: f.contact_email, website: f.website, account_number: f.account_number, notes: f.notes,
    order_method: f.order_method || null,
  }
  formBusy.value = true
  formError.value = ''
  try {
    const saved = f.id
      ? await $fetch<SupplyVendor>(`/api/supply-vendors/${f.id}`, { method: 'PUT', body })
      : await $fetch<SupplyVendor>('/api/supply-vendors', { method: 'POST', body })
    toast.success(f.id ? `Saved ${saved.name}.` : `Added ${saved.name}.`)
    showForm.value = false
    await refresh()
  } catch (err: any) {
    formError.value = errorText(err, f.id ? 'The vendor was not saved.' : 'The vendor was not added.')
  } finally {
    formBusy.value = false
  }
}

// ---- Reactivate / deactivate / delete -----------------------------------------------
const reactivating = reactive(new Set<string>())
const setActive = (v: SupplyVendor, active: boolean) =>
  $fetch(`/api/supply-vendors/${v.id}`, { method: 'PUT', body: { is_active: active } })
const reactivate = async (v: SupplyVendor) => {
  reactivating.add(v.id)
  try {
    await setActive(v, true)
    toast.success(`Reactivated ${v.name}.`)
    await refresh()
  } catch (err: any) {
    toast.error(`Couldn't reactivate ${v.name}: ${errorText(err, 'unknown error')}`)
  } finally {
    reactivating.delete(v.id)
  }
}

const deleting = ref<SupplyVendor | null>(null)
const busy = ref<'' | 'delete' | 'deactivate'>('')
const deleteError = ref('')
const openDelete = (v: SupplyVendor) => {
  deleteError.value = ''
  deleting.value = v
}
const deactivate = async () => {
  const v = deleting.value
  if (!v) return
  busy.value = 'deactivate'
  deleteError.value = ''
  try {
    await setActive(v, false)
    toast.success(`Deactivated ${v.name}.`)
    deleting.value = null
    await refresh()
  } catch (err: any) {
    deleteError.value = errorText(err, 'The vendor was not deactivated.')
  } finally {
    busy.value = ''
  }
}
const confirmDelete = async () => {
  const v = deleting.value
  if (!v) return
  busy.value = 'delete'
  deleteError.value = ''
  try {
    await $fetch(`/api/supply-vendors/${v.id}`, { method: 'DELETE' })
    toast.success(`Deleted ${v.name}.`)
    deleting.value = null
    await refresh()
  } catch (err: any) {
    deleteError.value = errorText(err, 'The vendor was not deleted.')
  } finally {
    busy.value = ''
  }
}
</script>
