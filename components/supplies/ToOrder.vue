<!--
  To order: what the weekly count says to buy, a card per vendor. Change a quantity, take
  a line off, then place the vendor's order from a window that shows exactly what goes.
-->
<template>
  <div class="space-y-4">
    <div v-if="reached.length" class="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <p class="min-w-0 flex-1 basis-60 text-sm text-gray-900">
        <span class="font-medium">{{ countText(reached.length, 'more supply has', 'more supplies have') }} come down to min since the last count.</span>
        <button type="button" class="link ml-1" :aria-expanded="showReached" @click="showReached = !showReached">{{ showReached ? 'Hide' : 'Which?' }}</button>
      </p>
      <button v-if="!viewOnly" type="button" class="btn-line" :disabled="adding" @click="add(reached)">{{ adding ? 'Adding…' : 'Add to this list' }}</button>
      <ul v-if="showReached" class="basis-full divide-y divide-gray-200 border-t border-gray-200 text-sm">
        <li v-for="r in reached" :key="r.supply_id" class="flex justify-between gap-3 py-2">
          <span class="min-w-0 break-words">{{ r.supply_name }}<span class="block text-[13px] text-gray-600">{{ r.vendor_name }}</span></span>
          <span class="shrink-0 text-right">about {{ onHandText(r) }} {{ r.uom }}<span class="block text-[13px] text-gray-600">min {{ qtyText(r.min_qty) }}<template v-if="r.on_order">, {{ qtyText(r.on_order) }} on order</template></span></span>
        </li>
      </ul>
    </div>

    <p v-if="!groups.length" class="panel px-4 py-10 text-center text-sm text-gray-600">
      Nothing to order. Supplies counted at or below their min show up here by themselves.
    </p>

    <section v-for="g in groups" :key="g.vendor_id" class="panel" :aria-label="`To order from ${g.vendor_name}`">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-gray-200 px-4 py-3">
        <div class="min-w-0">
          <h3 class="break-words text-base font-semibold text-gray-900">{{ g.vendor_name }}</h3>
          <p class="text-[13px] text-gray-600">
            <a v-if="g.website && onWebsite(g)" :href="websiteHref(g.website)" target="_blank" rel="noopener noreferrer" class="font-medium text-blue-700 hover:underline">Order on their website</a>
            <template v-else>{{ g.order_method ? `Order by ${g.order_method}` : 'How to order not set' }}<template v-if="g.website"> · <a :href="websiteHref(g.website)" target="_blank" rel="noopener noreferrer" class="font-medium text-blue-700 hover:underline">website</a></template></template>
          </p>
        </div>
        <p class="text-sm text-gray-700">About <span class="font-semibold text-gray-900">{{ money(g.total) }}</span><template v-if="g.unpriced"> + {{ countText(g.unpriced, 'line') }} with no price</template></p>
      </div>
      <ul class="divide-y divide-gray-200">
        <li v-for="l in g.lines" :key="l.id" class="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3">
          <div class="min-w-0 flex-1 basis-44">
            <p class="break-words text-[15px] font-medium leading-5 text-gray-900">{{ l.supply_name }}</p>
            <p class="text-[13px] leading-[18px] text-gray-600">
              {{ l.counted_qty == null ? 'Count cleared' : `${l.estimated ? 'About' : 'Counted'} ${qtyText(l.counted_qty)}` }} · min {{ qtyText(l.min_qty) }} · max {{ qtyText(l.max_qty) }}<template v-if="l.on_order_qty"> · {{ qtyText(l.on_order_qty) }} on order</template>
            </p>
            <p v-if="l.vendor_part_number || l.sap_part_number" class="text-[13px] leading-[18px] text-gray-600">{{ [l.vendor_part_number && `Part ${l.vendor_part_number}`, l.sap_part_number && `SAP ${l.sap_part_number}`].filter(Boolean).join(' · ') }}</p>
            <p v-if="l.above_min" class="text-[13px] font-medium text-orange-800">The count is above min now. Still needed?</p>
            <p v-if="l.adjusted_at" class="text-[13px] text-gray-600">Changed by {{ l.adjusted_by_name || 'someone' }}; the count suggested {{ orderQtyText(l.suggested_qty, l) }}</p>
            <p v-if="l.early" class="text-[13px] text-gray-600">Added early, before it reaches min</p>
          </div>
          <p v-if="viewOnly" class="shrink-0 text-right text-[15px] font-medium text-gray-900">{{ orderQtyText(l.qty, l) }}</p>
          <div v-else class="flex items-start gap-1.5">
            <UiNumberBox :id="`to-order-${l.id}`" :boxes="boxes" :box-key="l.id" :label="`Order of ${l.supply_name}, in ${orderUnitName(l)}`" :check="(v) => problem(l, v)" />
            <p class="w-20 pt-2.5 text-[13px] leading-4 text-gray-700 sm:pt-2">{{ orderUnitName(l, boxes.draftOf(l.id) ?? 0) }}<span v-if="unitSize(l) !== 1" class="block text-gray-600">= {{ qtyText(Math.round((boxes.draftOf(l.id) ?? 0) * unitSize(l) * 100) / 100) }} {{ l.uom }}</span></p>
          </div>
          <button v-if="!viewOnly" type="button" class="link shrink-0 text-sm sm:pt-2" :aria-label="`Take ${l.supply_name} off this list`" @click="setDismissed(l, true)">Take off</button>
        </li>
      </ul>
      <!-- This vendor is being ordered from anyway: what would need an order of its own within days -->
      <div v-if="g.soon.length" class="border-t border-gray-200 bg-gray-50 px-4 py-3">
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p class="min-w-0 flex-1 basis-52 text-sm text-gray-900">
            <span class="font-medium">{{ countText(g.soon.length, 'more reaches', 'more reach') }} min by the next count.</span>
            <button type="button" class="link ml-1" :aria-expanded="openSoon === g.vendor_id" :aria-label="`${openSoon === g.vendor_id ? 'Hide' : 'Show'} what else from ${g.vendor_name} reaches min by the next count`" @click="openSoon = openSoon === g.vendor_id ? '' : g.vendor_id">{{ openSoon === g.vendor_id ? 'Hide' : 'Show' }}</button>
          </p>
          <button v-if="!viewOnly" type="button" class="btn-line" :disabled="adding" @click="add(g.soon)">{{ adding ? 'Adding…' : g.soon.length === 1 ? 'Add it' : g.soon.length === 2 ? 'Add both' : `Add all ${g.soon.length}` }}</button>
        </div>
        <ul v-if="openSoon === g.vendor_id" class="mt-2 divide-y divide-gray-200 border-t border-gray-200 text-sm">
          <li v-for="r in g.soon" :key="r.supply_id" class="flex flex-wrap items-center justify-between gap-x-3 py-2">
            <span class="min-w-0 flex-1 basis-44 break-words text-gray-900">{{ r.supply_name }}<span class="block text-[13px] text-gray-600">About {{ onHandText(r) }} {{ r.uom }}<template v-if="r.on_order">, {{ qtyText(r.on_order) }} on order</template> · min {{ qtyText(r.min_qty) }}, by {{ dayLabel(r.reaches_min_on) }}</span></span>
            <span v-if="viewOnly" class="shrink-0 text-gray-700">{{ unitsText(r) }}</span>
            <button v-else type="button" class="link shrink-0" :disabled="adding" :aria-label="`Add ${unitsText(r)} of ${r.supply_name}`" @click="add([r])">Add {{ unitsText(r) }}</button>
          </li>
        </ul>
      </div>
      <div v-if="!viewOnly || g.dismissed.length" class="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-3">
        <p class="min-w-0 flex-1 basis-40 text-[13px] text-gray-600">
          <template v-if="g.dismissed.length">Taken off: <template v-for="(d, i) in g.dismissed" :key="d.id">{{ i ? ', ' : '' }}{{ d.supply_name }}<template v-if="!viewOnly"> (<button type="button" class="font-medium text-blue-700 hover:underline" :aria-label="`Put ${d.supply_name} back`" @click="setDismissed(d, false)">put back</button>)</template></template></template>
          <template v-else-if="!g.vendor_active">This vendor is inactive. Reactivate it to order from it.</template>
        </p>
        <button v-if="!viewOnly" type="button" class="btn-main" :disabled="!g.lines.length || !g.vendor_active || checking === g.vendor_id" @mousedown.prevent @click="review(g)">{{ checking === g.vendor_id ? 'Saving…' : 'Review and place' }}</button>
      </div>
      <p v-if="blocked === g.vendor_id" role="alert" class="px-4 pb-3 text-sm text-red-800">A quantity hasn't saved. Fix the one marked in red, then place the order.</p>
    </section>

    <UiModal v-if="placing" :title="`Place the ${placing.vendor_name} order?`" size="lg" :busy="busy" @close="placingVendor = ''">
      <ul class="divide-y divide-gray-200 text-sm">
        <li v-for="l in placing.lines" :key="l.id" class="flex justify-between gap-3 py-2">
          <span class="min-w-0 break-words text-gray-900">{{ l.supply_name }}</span>
          <span class="shrink-0 text-right font-medium">{{ orderQtyText(l.qty, l) }}</span>
        </li>
      </ul>
      <p class="border-t border-gray-200 py-2 text-right text-sm">About <span class="font-semibold">{{ money(placing.total) }}</span></p>
      <label for="place-date" class="field-label">Expected delivery <span class="font-normal text-gray-600">(if known)</span></label>
      <input id="place-date" ref="dateBox" v-model="date" type="date" :min="today" class="field max-w-[12rem]" aria-describedby="place-first-out" @keydown.enter.prevent="place" />
      <p id="place-first-out" aria-live="polite" class="mb-4 mt-1.5 text-[13px]" :class="firstOut?.late ? 'font-medium text-orange-800' : 'text-gray-600'">{{ firstOut?.text }}</p>
      <label for="place-po" class="field-label">PO number <span class="font-normal text-gray-600">(optional)</span></label>
      <input id="place-po" v-model="po" type="text" maxlength="80" class="field" @keydown.enter.prevent="place" />
      <p class="mt-2 text-[13px] text-gray-600">This records the order here. {{ placing.order_method ? `Send it to the vendor by ${placing.order_method}.` : 'Send it to the vendor as you usually do.' }}</p>
      <p v-if="error" role="alert" class="form-error mt-3">{{ error }}</p>
      <template #footer>
        <button type="button" class="btn-line" :disabled="busy" @click="placingVendor = ''">Cancel</button>
        <button type="button" class="btn-main" :disabled="busy" @click="place">{{ busy ? 'Placing…' : 'Place order' }}</button>
      </template>
    </UiModal>
  </div>
</template>

<script setup lang="ts">
import type { SupplyOrder, SupplyToOrder, ToOrderList, ReachedMin, ReachesMinSoon } from '~/composables/useSupplyData'
import { dayLabel, orderQtyText, orderUnitName, orderUnitSize } from '~/utils/supplyMath'
import { countText, errorText, money, newRequestId, websiteHref } from '~/utils/supplyFormat'
import { firstOutText, onHandText, qtyText } from '~/utils/supplyStatus'

const props = defineProps<{ lines: SupplyToOrder[]; reached: ReachedMin[]; soon: ReachesMinSoon[]; today: string }>()
/** changed: this much of the list is new. placed: an order was made from it. stale: someone else changed it. */
const emit = defineEmits<{ changed: [list: Partial<ToOrderList>]; placed: [order: SupplyOrder, lines: SupplyToOrder[]]; stale: [] }>()
const toast = useToast()
const { viewOnly } = useAuth()

interface Group { vendor_id: string; vendor_name: string; vendor_active: boolean; order_method: string | null; website: string | null; lines: SupplyToOrder[]; dismissed: SupplyToOrder[]; /** Reaches min by the next count; only offered while there is something to order. */ soon: ReachesMinSoon[]; total: number; unpriced: number }
/** Ordered on the vendor's website: the link says it all. (The site's own list of ways to order may spell it its way.) */
const onWebsite = (g: Group) => /^(their |the )?website$/i.test(g.order_method ?? '')
/** By vendor (the list comes sorted); lines taken off are listed apart. */
const groups = computed(() => {
  const out = new Map<string, Group>()
  for (const l of props.lines) {
    if (!out.has(l.vendor_id)) {
      out.set(l.vendor_id, { vendor_id: l.vendor_id, vendor_name: l.vendor_name, vendor_active: l.vendor_active, order_method: l.order_method, website: l.website, lines: [], dismissed: [], soon: [], total: 0, unpriced: 0 })
    }
    const g = out.get(l.vendor_id)!
    if (l.dismissed_at) { g.dismissed.push(l); continue }
    g.lines.push(l)
    if (l.price == null) g.unpriced++
    else g.total += l.price * l.qty
  }
  for (const g of out.values()) if (g.lines.length && g.vendor_active) g.soon = props.soon.filter((r) => r.vendor_id === g.vendor_id)
  return [...out.values()]
})

// ---- The quantity boxes, in the selling unit; the server keeps the counted unit ---------------
const unitSize = (l: SupplyToOrder) => orderUnitSize(l) ?? 1
const byId = (id: string) => props.lines.find((l) => l.id === id)
/** Take only this row from the reply: another box's save may have come back in between. */
const mergeRow = (id: string, rows: SupplyToOrder[]) => {
  const row = rows.find((r) => r.id === id)
  emit('changed', { lines: props.lines.map((l) => (l.id === id && row ? row : l)) })
}
const boxes = useBoxSave<number | null>({
  namespace: 'to-order',
  label: (id) => `the order of ${byId(id)?.supply_name ?? 'a supply'}`,
  save: async (id, units) => {
    const l = byId(id)
    if (!l || units == null) return
    mergeRow(id, await $fetch<SupplyToOrder[]>(`/api/supply-order-suggestions/${id}`, { method: 'PUT', body: { qty: Math.round(units * unitSize(l) * 100) / 100 } }))
  },
})
watch(() => props.lines, (rows) => { for (const l of rows) boxes.init(l.id, Math.round((l.qty / unitSize(l)) * 100) / 100) }, { immediate: true, flush: 'sync' })
const problem = (l: SupplyToOrder, v: number | null) =>
  v == null || v <= 0 ? 'Enter a number, or Take off'
    : l.order_unit !== 'uom' && !Number.isInteger(v) ? `Whole ${orderUnitName(l)} only` : null

const setDismissed = async (l: SupplyToOrder, dismissed: boolean) => {
  try {
    mergeRow(l.id, await $fetch<SupplyToOrder[]>(`/api/supply-order-suggestions/${l.id}`, { method: 'PUT', body: { dismissed } }))
  } catch (err: any) {
    toast.error(errorText(err, 'That did not save.'))
  }
}

// ---- Reached min between counts, or about to ------------------------------------------------------------------
const showReached = ref(false)
const adding = ref(false)
const openSoon = ref('')
/** "22 cases", "88 roll" */
const unitsText = (r: ReachesMinSoon) => {
  const units = Math.round((r.qty / (orderUnitSize(r) ?? 1)) * 100) / 100
  return `${qtyText(units)} ${orderUnitName(r, units)}`
}
const add = async (rows: { supply_id: string }[]) => {
  adding.value = true
  try {
    emit('changed', await $fetch<ToOrderList>('/api/supply-order-suggestions', { method: 'POST', body: { supply_ids: rows.map((r) => r.supply_id) } }))
    showReached.value = false
  } catch (err: any) {
    toast.error(errorText(err, 'They were not added.'))
  } finally {
    adding.value = false
  }
}

// ---- Placing: only once every box has saved, and only what the window shows -------------------------
const { whenIdle } = useSaveRegistry()
const checking = ref('')
const blocked = ref('')
const placingVendor = ref('')
/** The live group, not a copy: refused because someone changed it, the window then shows what it is now. */
const placing = computed(() => groups.value.find((g) => g.vendor_id === placingVendor.value && g.lines.length) ?? null)
const po = ref('')
/** Ariba: the day set there. A website: the day it gives. Empty is fine; Orders > On the way asks later. */
const date = ref('')
const dateBox = ref<HTMLInputElement | null>(null)
const firstOut = computed(() => placing.value && firstOutText(placing.value.lines, date.value, props.today))
const error = ref('')
const busy = ref(false)
let requestId = ''
const review = async (g: Group) => {
  ;(document.activeElement as HTMLElement | null)?.blur()
  blocked.value = ''
  checking.value = g.vendor_id
  await nextTick()
  await whenIdle()
  checking.value = ''
  const now = groups.value.find((x) => x.vendor_id === g.vendor_id)
  if (!now) return
  if (!boxes.settled(now.lines.map((l) => l.id))) { blocked.value = g.vendor_id; return }
  placingVendor.value = now.vendor_id
  po.value = ''
  date.value = ''
  error.value = ''
  requestId = newRequestId()
}
const place = async () => {
  const g = placing.value
  if (!g || busy.value) return
  // Half a date reads as none: the order would go without the one being typed.
  if (dateBox.value?.validity.badInput) { error.value = 'Enter the whole delivery date, or clear it.'; return }
  if (date.value && date.value < props.today) { error.value = "The delivery date can't be before today."; return }
  busy.value = true
  error.value = ''
  try {
    const r = await $fetch<{ order: SupplyOrder; suggestions: SupplyToOrder[] }>('/api/supply-order-suggestions/place', {
      method: 'POST',
      body: { vendor_id: g.vendor_id, po_number: po.value, confirmed_arrival: date.value || null, request_id: requestId, expected: Object.fromEntries(g.lines.map((l) => [l.id, l.qty])) },
    })
    placingVendor.value = ''
    emit('placed', r.order, r.suggestions)
    toast.success(`Order placed with ${g.vendor_name}.${r.order.confirmed_arrival ? '' : ' Add the expected date when they confirm it.'}`)
  } catch (err: any) {
    error.value = errorText(err, 'The order was not placed.')
    if (err?.statusCode === 409) emit('stale')
  } finally {
    busy.value = false
  }
}
</script>
