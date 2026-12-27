<!-- Supplies → Vendors: who the site's supplies are ordered from, and how to reach them. -->
<template>
  <div>
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <template v-if="state === 'ready'">
      <div class="mb-3 flex items-center justify-between gap-3">
        <p class="text-sm text-gray-700">{{ countText(vendors.length, 'vendor') }}</p>
        <button v-if="!viewOnly" type="button" class="btn-main" @click="editing = { vendor: null }">Add vendor</button>
      </div>
      <div class="panel overflow-hidden">
        <table v-if="vendors.length" class="table-std">
          <thead><tr><th class="w-[29%]">Vendor</th><th class="w-[15%]">How to order</th><th class="w-[12%]">Lead time</th><th class="w-[26%]">Contact</th><th class="num w-[10%] !pl-1">Supplies</th><th v-if="!viewOnly" class="w-[8%]"><span class="sr-only">Change</span></th></tr></thead>
          <tbody>
            <tr v-for="v in vendors" :key="v.id" :class="v.is_active ? '' : 'bg-gray-50'">
              <th scope="row" class="max-md:grow max-md:basis-[calc(100%-4rem)]">
                <span class="text-[15px] font-medium" :class="v.is_active ? '' : 'text-gray-600'">{{ v.name }}</span>
                <span v-if="v.account_number" class="sub">Account {{ v.account_number }}</span>
                <span v-if="v.notes" class="sub line-clamp-3 whitespace-pre-line">{{ v.notes }}</span>
                <span v-if="!v.is_active" class="mt-1 flex items-center gap-3">
                  <UiBadge>Inactive</UiBadge>
                  <button v-if="!viewOnly" type="button" class="link" :disabled="reactivating.has(v.id)" :aria-label="`Reactivate ${v.name}`" @click="reactivate(v)">{{ reactivating.has(v.id) ? 'Reactivating…' : 'Reactivate' }}</button>
                </span>
              </th>
              <td data-label="How to order" class="max-md:order-2 max-md:basis-full">
                {{ v.order_method || (v.website ? '' : '—') }}
                <a v-if="v.website" :href="websiteHref(v.website)" target="_blank" rel="noopener noreferrer" class="link max-md:ml-2 md:!flex" :aria-label="`Open the ${v.name} website in a new tab`">Open website</a>
              </td>
              <td data-label="Lead time" class="max-md:order-2">{{ v.lead_time_days == null ? '—' : countText(v.lead_time_days, 'working day') }}</td>
              <td data-label="Contact" class="max-md:order-4 max-md:basis-full">
                <template v-if="v.contact_name || v.contact_phone || v.contact_email">
                  {{ v.contact_name }}
                  <component :is="telHref(v.contact_phone) ? 'a' : 'span'" v-if="v.contact_phone" :href="telHref(v.contact_phone)" :class="telHref(v.contact_phone) ? 'link !flex' : 'block'">{{ v.contact_phone }}</component>
                  <a v-if="v.contact_email" :href="`mailto:${v.contact_email}`" class="link !flex"><span class="min-w-0 break-all">{{ v.contact_email }}</span></a>
                </template>
                <template v-else>—</template>
              </td>
              <td data-label="Supplies" class="num max-md:order-3">{{ v.active_supply_count }}<span v-if="v.supply_count > v.active_supply_count" class="sub max-md:!inline"> + {{ v.supply_count - v.active_supply_count }} inactive</span></td>
              <td v-if="!viewOnly" class="num fold-side !pl-0 max-md:order-1"><button type="button" class="link" :aria-label="`Edit ${v.name}`" @click="editing = { vendor: v }">Edit</button></td>
            </tr>
          </tbody>
        </table>
        <p v-else class="px-4 py-6 text-center text-sm text-gray-600">No vendors yet.{{ viewOnly ? '' : ' Add the ones you order from, then their supplies in Setup.' }}</p>
      </div>
    </template>

    <SuppliesVendorForm v-if="editing" :vendor="editing.vendor" @close="editing = null" @saved="editing = null; refresh()" />
  </div>
</template>

<script setup lang="ts">
import { useSupplyData, type SupplyVendor } from '~/composables/useSupplyData'
import { countText, errorText, websiteHref } from '~/utils/supplyFormat'

const { vendors, loadVendors, loadSupplies, loadOptions } = useSupplyData()
const toast = useToast()
const { viewOnly } = useAuth()

// ---- Loading: the list never swaps for a spinner after its first load -------------
const state = ref<'loading' | 'error' | 'ready'>(vendors.value.length ? 'ready' : 'loading')
const loadError = ref('')
const load = async () => {
  if (state.value === 'error') state.value = 'loading'
  try {
    await Promise.all([loadVendors(), loadOptions()])
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    if (state.value === 'ready') return void toast.error(`Couldn't refresh the vendors: ${errorText(err, 'no connection')}`)
    loadError.value = errorText(err, "Couldn't load the vendors.")
    state.value = 'error'
  }
}
onMounted(load)
defineExpose({ load })
/** A vendor changed: the supplies show its name too. */
const refresh = () => Promise.all([load(), loadSupplies().catch(() => {})])

/** The number to dial: the first one in the text, without an extension ("(555) 010-7788 x2"). */
const telHref = (phone: string) => {
  const n = phone.match(/\+?\d[\d\s().-]{5,}\d/)?.[0].replace(/[^\d+]/g, '')
  return n && `tel:${n}`
}

const editing = ref<{ vendor: SupplyVendor | null } | null>(null)
const reactivating = reactive(new Set<string>())
const reactivate = async (v: SupplyVendor) => {
  reactivating.add(v.id)
  try {
    await $fetch(`/api/supply-vendors/${v.id}`, { method: 'PUT', body: { is_active: true } })
    toast.success(`Reactivated ${v.name}.`)
    await refresh()
  } catch (err: any) {
    toast.error(`Couldn't reactivate ${v.name}: ${errorText(err, 'no connection')}`)
  } finally {
    reactivating.delete(v.id)
  }
}
</script>
