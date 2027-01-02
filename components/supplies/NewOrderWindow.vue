<!-- An order placed by hand: a vendor, then its supplies one at a time, so a site with hundreds never scrolls through them all. Each line takes the supply's current price and says what is already on the way. Enter goes to the next box; only the button saves. -->
<template>
  <UiModal title="New order" size="lg" :busy="busy" @close="emit('close')">
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <div v-if="state === 'ready'" class="space-y-3" @keydown.enter="toNextBox">
      <div>
        <label for="order-vendor" class="field-label">Vendor</label>
        <select id="order-vendor" v-model="form.vendor_id" class="field" @change="lines = []; adding = ''">
          <option value="" disabled>Pick a vendor</option>
          <option v-for="v in activeVendors" :key="v.id" :value="v.id">{{ v.name }}</option>
        </select>
      </div>
      <template v-if="form.vendor_id">
        <div>
          <label for="order-supply" class="field-label">Add a supply</label>
          <select id="order-supply" v-model="adding" class="field" @change="addLine">
            <option value="">{{ pickable.length ? `Pick one of ${pickable.length}` : vendorSupplies.length ? 'All of them are on the order' : 'This vendor has no active supplies' }}</option>
            <option v-for="s in pickable" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select>
        </div>
        <ul v-if="lines.length" class="divide-y divide-gray-200 border-y border-gray-200">
          <li v-for="(l, i) in lines" :key="l.supply.id" class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-3">
            <span class="min-w-0 flex-1 basis-40 break-words text-sm text-gray-900">{{ l.supply.name }}<span class="block text-[13px] text-gray-600">min {{ qtyText(l.supply.min_qty) }} · max {{ qtyText(l.supply.max_qty) }}<template v-if="l.supply.moq"> · minimum order {{ qtyText(l.supply.moq) }} {{ orderUnitName(l.supply, l.supply.moq) }}</template></span><span v-if="stock(l.supply.id)?.on_order" class="block text-[13px] font-medium text-blue-800">Already on the way: {{ onOrderText(stock(l.supply.id)!, today, true) }}</span><span v-for="w in warnings(l)" :key="w" class="block text-[13px] font-medium text-orange-800">{{ w }}</span></span>
            <SuppliesSellingQty :id="`new-qty-${l.supply.id}`" v-model="l.qty" :pack="l.supply" :label="`Quantity of ${l.supply.name}`" />
            <button type="button" class="link text-sm" :aria-label="`Remove ${l.supply.name}`" @click="lines.splice(i, 1)">Remove</button>
          </li>
        </ul>
      </template>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div><label for="order-date" class="field-label">Ordered on</label><input id="order-date" v-model="form.ordered_on" type="date" :max="today" class="field" /></div>
        <div><label for="order-expected" class="field-label">Expected <span class="font-normal text-gray-600">(if known)</span></label><input id="order-expected" v-model="form.confirmed_arrival" type="date" :min="form.ordered_on" class="field" /></div>
        <div><label for="order-po" class="field-label">PO number <span class="font-normal text-gray-600">(optional)</span></label><input id="order-po" v-model="form.po_number" type="text" maxlength="80" class="field" /></div>
      </div>
      <div><label for="order-notes" class="field-label">Notes <span class="font-normal text-gray-600">(optional)</span></label><textarea id="order-notes" v-model="form.notes" rows="2" maxlength="1000" class="field"></textarea></div>
      <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    </div>
    <template #footer>
      <button type="button" class="btn-line" :disabled="busy" @click="emit('close')">Cancel</button>
      <button type="button" class="btn-main" :disabled="busy || !lines.length" @click="save">{{ busy ? 'Saving…' : 'Order placed' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import { useSupplyData, type Supply, type SupplyOrder } from '~/composables/useSupplyData'
import { orderUnitName, orderUnitSize } from '~/utils/supplyMath'
import { errorText, newRequestId } from '~/utils/supplyFormat'
import { toNextBox } from '~/utils/nextBox'
import { onOrderText, orderWarnings, qtyText } from '~/utils/supplyStatus'

const props = defineProps<{ today: string }>()
const emit = defineEmits<{ close: []; saved: [order: SupplyOrder] }>()
const { vendors, supplies, outlook, loadVendors, loadSupplies, loadOutlook } = useSupplyData()

const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const load = async () => {
  state.value = 'loading'
  try {
    await Promise.all([loadVendors(), loadSupplies()])
    if (activeVendors.value.length === 1) form.vendor_id = activeVendors.value[0]!.id
    state.value = 'ready'
  } catch (err: any) {
    loadError.value = errorText(err, "Couldn't load the vendors and supplies.")
    state.value = 'error'
  }
}
onMounted(load)
// What's on hand and on the way is advice: an order can be entered without it.
onMounted(() => loadOutlook().catch(() => {}))
const stock = (id: string) => outlook.value?.supplies.find((s) => s.id === id)
const warnings = (l: { supply: Supply; qty: number | null }) => {
  const s = stock(l.supply.id)
  return orderWarnings(l.qty, s?.on_hand == null ? null : s.on_hand + s.on_order, l.supply, true)
}

const form = reactive({ vendor_id: '', ordered_on: props.today, confirmed_arrival: '', po_number: '', notes: '' })
const lines = ref<{ supply: Supply; qty: number | null }[]>([])
const activeVendors = computed(() => vendors.value.filter((v) => v.is_active))
const vendorSupplies = computed(() => supplies.value.filter((s) => s.is_active && s.vendor_id === form.vendor_id).sort((a, b) => a.name.localeCompare(b.name)))
const pickable = computed(() => vendorSupplies.value.filter((s) => !lines.value.some((l) => l.supply.id === s.id)))
const adding = ref('')
const addLine = async () => {
  const s = pickable.value.find((x) => x.id === adding.value)
  adding.value = ''
  if (!s) return
  lines.value.push({ supply: s, qty: null })
  await nextTick()
  document.getElementById(`new-qty-${s.id}`)?.focus()
}

const requestId = newRequestId()
const busy = ref(false)
const error = ref('')
const save = async () => {
  const bad = lines.value.find((l) => !l.qty || l.qty <= 0)
  const broken = lines.value.find((l) => l.qty && l.supply.order_unit !== 'uom' && !Number.isInteger(Math.round((l.qty / (orderUnitSize(l.supply) ?? 1)) * 1e4) / 1e4))
  if (bad) { error.value = `Enter how many of ${bad.supply.name}.`; return }
  if (broken) { error.value = `${broken.supply.name} is sold in whole ${orderUnitName(broken.supply)}.`; return }
  busy.value = true
  error.value = ''
  try {
    emit('saved', await $fetch<SupplyOrder>('/api/supply-orders', {
      method: 'POST',
      body: { ...form, confirmed_arrival: form.confirmed_arrival || null, request_id: requestId, lines: lines.value.map((l) => ({ supply_id: l.supply.id, qty_ordered: l.qty })) },
    }))
  } catch (err: any) {
    error.value = errorText(err, 'The order was not saved.')
  } finally {
    busy.value = false
  }
}
</script>
