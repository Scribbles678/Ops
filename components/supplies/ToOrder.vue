<!--
  To order: what the weekly count says to buy, a card per vendor, with what's needed to order it
  on their website or in Ariba. Once it is ordered there, "Order placed" records it here, and the
  vendor moves to "Ordered this week" for everyone to see.
-->
<template>
  <div class="space-y-4">
    <p class="flex items-center gap-1 text-[15px] font-medium text-gray-900"><span>{{ weekText(week) }}</span><UiHelpButton title="How ordering works" :how="HELP" /></p>

    <section v-if="soon.length" class="panel overflow-hidden !border-orange-300" aria-label="Can't wait for the next count">
      <h3 class="bg-orange-50 px-4 py-2.5 text-sm font-semibold text-orange-900">{{ countText(soon.length, "supply can't", "supplies can't") }} wait for the next count</h3>
      <ul class="divide-y divide-gray-200">
        <li v-for="r in soonShown" :key="r.supply_id" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
          <div class="min-w-0 flex-1 basis-52">
            <p class="break-words text-[15px] font-medium text-gray-900">{{ r.supply_name }}</p>
            <p class="text-gray-700"><span class="font-medium text-orange-800">{{ r.runs_out_on <= today ? 'Out now' : `Runs out about ${dayLabel(r.runs_out_on)}` }}</span> · {{ r.vendor_name }}</p>
          </div>
          <button v-if="!viewOnly" type="button" class="link shrink-0" :disabled="adding" :aria-label="`Add ${unitsText(r)} of ${r.supply_name}`" @click="add(r)">Add {{ unitsText(r) }}</button>
        </li>
      </ul>
      <button v-if="soon.length > SHORT && !allSoon" type="button" class="link px-4 pb-2 text-sm" @click="allSoon = true">Show {{ soon.length - SHORT }} more</button>
    </section>

    <p v-if="!groups.length && !week.orders.length" class="panel px-4 py-10 text-center text-sm text-gray-600">
      Nothing to order. Supplies counted at or below their min show up here by themselves.
    </p>

    <section v-for="g in groups" :key="g.vendor_id" class="panel" :aria-label="`To order from ${g.vendor_name}`">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-gray-200 px-4 py-3">
        <div class="min-w-0">
          <h3 class="break-words text-base font-semibold text-gray-900">{{ g.vendor_name }} <UiBadge v-if="week.overdue && g.lines.length" tone="act">Not ordered yet</UiBadge></h3>
          <p class="text-[13px] text-gray-600">
            <a v-if="g.website && onWebsite(g)" :href="websiteHref(g.website)" target="_blank" rel="noopener noreferrer" class="font-medium text-blue-700 hover:underline">Order on their website</a>
            <template v-else>{{ g.order_method ? `Order by ${g.order_method}` : 'How to order not set' }}<template v-if="g.website"> · <a :href="websiteHref(g.website)" target="_blank" rel="noopener noreferrer" class="font-medium text-blue-700 hover:underline">website</a></template></template>
            <template v-if="g.contact_email && /e-?mail/i.test(g.order_method ?? '')"> · {{ g.contact_email }}</template>
            <template v-if="g.account_number"> · Account {{ g.account_number }}</template>
          </p>
          <p v-if="g.vendor_notes" class="whitespace-pre-line break-words text-[13px] text-gray-600">{{ g.vendor_notes }}</p>
          <p v-if="g.placed" class="text-[13px] text-gray-600">Also ordered {{ dayLabel(g.placed.ordered_on) }}{{ g.placed.created_by_name ? ` by ${g.placed.created_by_name}` : '' }}</p>
        </div>
        <p v-if="g.lines.length" class="text-sm text-gray-700">{{ g.unpriced < g.lines.length ? 'About ' : '' }}{{ totalText(g.total, g.unpriced, g.lines.length) }}</p>
      </div>
      <ul class="divide-y divide-gray-200">
        <li v-for="l in g.lines" :key="l.id" class="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3">
          <div class="min-w-0 flex-1 basis-44">
            <p class="break-words text-[15px] font-medium leading-5 text-gray-900">{{ l.supply_name }}</p>
            <p class="text-[13px] leading-[18px] text-gray-600">
              {{ l.counted_qty == null ? 'Count cleared' : `${l.estimated ? 'About' : 'Counted'} ${uomQtyText(l.counted_qty, l.uom)}` }} · min {{ qtyText(l.min_qty) }} · max {{ qtyText(l.max_qty) }}<template v-if="l.on_order_qty"> · {{ qtyText(l.on_order_qty) }} on order</template>
            </p>
            <p v-if="l.vendor_part_number || l.sap_part_number" class="text-[13px] leading-[18px] text-gray-600">{{ partText(l) }}</p>
            <p v-if="l.above_min" class="text-[13px] font-medium text-orange-800">The count is above min now. Still needed?</p>
            <p v-if="l.adjusted_at" class="text-[13px] text-gray-600">Changed by {{ l.adjusted_by_name || 'someone' }}; the count suggested {{ orderQtyText(l.suggested_qty, l) }}</p>
            <p v-for="w in warnings(l)" :key="w" class="text-[13px] font-medium text-orange-800">{{ w }}</p>
            <p v-if="l.early" class="text-[13px] text-gray-600">Added early, before it reaches min</p>
          </div>
          <p v-if="viewOnly" class="shrink-0 text-right text-[15px] font-medium text-gray-900">{{ orderQtyText(l.qty, l) }}</p>
          <div v-else class="flex items-start gap-1.5">
            <UiNumberBox :id="`to-order-${l.id}`" :boxes="boxes" :box-key="l.id" :label="`Order of ${l.supply_name}${orderUnitName(l) && `, in ${orderUnitName(l)}`}`" :check="(v) => problem(l, v)" />
            <p class="w-20 pt-2.5 text-[13px] leading-4 text-gray-700 sm:pt-2">{{ orderUnitName(l, boxes.draftOf(l.id) ?? 0) }}<span v-if="unitSize(l) !== 1" class="block text-gray-600">= {{ uomQtyText(draftQty(l), l.uom) }}</span></p>
          </div>
          <button v-if="!viewOnly" type="button" class="link shrink-0 text-sm max-sm:ml-auto sm:pt-2" :aria-label="`Take ${l.supply_name} off this list`" @click="setDismissed(l, true)">Take off</button>
        </li>
      </ul>
      <div v-if="!viewOnly || g.dismissed.length" class="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-3">
        <p class="min-w-0 flex-1 basis-40 text-[13px] text-gray-600">
          <template v-if="g.dismissed.length">Taken off: <template v-for="(d, i) in g.dismissed" :key="d.id">{{ i ? ', ' : '' }}{{ d.supply_name }}<template v-if="!viewOnly"> (<button type="button" class="font-medium text-blue-700 hover:underline" :aria-label="`Put ${d.supply_name} back`" @click="setDismissed(d, false)">put back</button>)</template></template></template>
          <template v-else-if="!g.vendor_active">This vendor is inactive. Reactivate it to order from it.</template>
        </p>
        <button v-if="!viewOnly" type="button" class="btn-main" :disabled="!g.lines.length || !g.vendor_active || checking === g.vendor_id" @mousedown.prevent @click="review(g)">{{ checking === g.vendor_id ? 'Saving…' : 'Order placed' }}</button>
      </div>
      <p v-if="blocked === g.vendor_id" role="alert" class="px-4 pb-3 text-sm text-red-800">A quantity hasn't saved. Fix the one marked in red, then press Order placed again.</p>
    </section>

    <section v-if="week.orders.length" class="panel overflow-hidden" aria-label="Ordered this week">
      <h3 class="border-b border-gray-200 bg-gray-50 px-4 py-2.5 text-sm font-semibold text-gray-900">Ordered {{ week.count?.current ? 'this week' : 'since the last count' }}</h3>
      <ul class="divide-y divide-gray-200">
        <li v-for="o in week.orders" :key="o.id" class="flex flex-wrap items-start justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm">
          <div class="min-w-0 flex-1 basis-52">
            <p class="break-words"><span aria-hidden="true" class="mr-1.5 font-bold text-green-700">✓</span><button type="button" class="link text-left text-[15px]" @click="emit('open', o)">{{ o.vendor_name }}</button></p>
            <p class="pl-5 text-[13px] text-gray-600">{{ dayLabel(o.ordered_on) }}{{ o.created_by_name ? ` by ${o.created_by_name}` : '' }} · {{ countText(o.lines.length, 'supply', 'supplies') }}{{ o.po_number ? ` · PO ${o.po_number}` : '' }}</p>
          </div>
          <span class="shrink-0 max-sm:basis-full max-sm:pl-5" :class="arrival(o).cls">{{ arrival(o).text }}</span>
        </li>
      </ul>
    </section>

    <UiModal v-if="placing" :title="`Order placed with ${placing.vendor_name}?`" size="lg" :busy="busy" @close="placingVendor = ''">
      <p class="mb-2 text-sm text-gray-700">This saves it here, so everyone can see it. It isn't sent to them: {{ onWebsite(placing) ? 'order it on their website first.' : placing.order_method ? `order it by ${placing.order_method} first.` : 'order it from them first.' }}</p>
      <ul class="divide-y divide-gray-200 border-t border-gray-200 text-sm">
        <li v-for="l in placing.lines" :key="l.id" class="flex justify-between gap-3 py-2">
          <span class="min-w-0 break-words text-gray-900">{{ l.supply_name }}<span v-if="l.vendor_part_number" class="block text-[13px] text-gray-600">Part {{ l.vendor_part_number }}</span></span>
          <span class="shrink-0 text-right font-medium">{{ orderQtyText(l.qty, l) }}</span>
        </li>
      </ul>
      <p class="border-t border-gray-200 py-2 text-right text-sm">{{ placing.unpriced < placing.lines.length ? 'About ' : '' }}{{ totalText(placing.total, placing.unpriced, placing.lines.length) }}</p>
      <label for="place-date" class="field-label">Expected delivery <span class="font-normal text-gray-600">(if known)</span></label>
      <input id="place-date" ref="dateBox" v-model="date" type="date" :min="today" class="field max-w-[12rem]" aria-describedby="place-first-out" @keydown.enter.prevent="poBox?.focus()" />
      <p id="place-first-out" aria-live="polite" class="mb-4 mt-1.5 text-[13px]" :class="firstOut?.late ? 'font-medium text-orange-800' : 'text-gray-600'">{{ firstOut?.text }}</p>
      <label for="place-po" class="field-label">PO number <span class="font-normal text-gray-600">(optional)</span></label>
      <input id="place-po" ref="poBox" v-model="po" type="text" maxlength="80" class="field" @keydown.enter.prevent="place" />
      <p v-if="error" role="alert" class="form-error mt-3">{{ error }}</p>
      <template #footer>
        <button type="button" class="btn-line" :disabled="busy" @click="placingVendor = ''">Cancel</button>
        <button type="button" class="btn-main" :disabled="busy" @click="place">{{ busy ? 'Saving…' : 'Order placed' }}</button>
      </template>
    </UiModal>
  </div>
</template>

<script setup lang="ts">
import type { OrderWeek, RunsOutSoon, SupplyOrder, SupplyToOrder, ToOrderList } from '~/composables/useSupplyData'
import { dayLabel, orderQtyText, orderUnitName, orderUnitSize, uomQtyText } from '~/utils/supplyMath'
import { countText, errorText, newRequestId, partText, totalText, websiteHref } from '~/utils/supplyFormat'
import { firstOutText, lateText, orderWarnings, qtyText, weekText } from '~/utils/supplyStatus'

const props = defineProps<{ lines: SupplyToOrder[]; week: OrderWeek; soon: RunsOutSoon[]; today: string }>()
/** open: show one order. changed: this much of the list is new. placed: an order was made from it. stale: someone else changed it. */
const emit = defineEmits<{ open: [order: SupplyOrder]; changed: [list: Partial<ToOrderList>]; placed: [order: SupplyOrder, lines: SupplyToOrder[]]; stale: [] }>()
const toast = useToast()
const { viewOnly } = useAuth()

const HELP = [
  'This list fills in by itself while the supplies are counted: what is at or below its min, ordered back up to its max.',
  'Order from the vendor as you always do, on their website or in Ariba. Nothing is sent from here.',
  'Then press Order placed, so everyone can see what is ordered and when it comes. The delivery date and PO number can wait.',
  'Between counts nothing is added, unless a supply runs out before an order from the next count could come. That is said on top.',
]

type Vendor = Pick<SupplyToOrder, 'vendor_id' | 'vendor_name' | 'vendor_active' | 'order_method' | 'website' | 'account_number' | 'contact_email' | 'vendor_notes'>
interface Group extends Vendor { lines: SupplyToOrder[]; dismissed: SupplyToOrder[]; /** Already ordered from since the count: what's listed came on after. */ placed: SupplyOrder | undefined; total: number; unpriced: number }
/** Ordered on the vendor's website: the link says it all. (The site's own list of ways to order may spell it its way.) */
const onWebsite = (g: Group) => /^(their |the )?website$/i.test(g.order_method ?? '')
/** By vendor (the list comes sorted); lines taken off are listed apart. */
const groups = computed(() => {
  const out = new Map<string, Group>()
  for (const l of props.lines) {
    if (!out.has(l.vendor_id)) {
      const { vendor_id, vendor_name, vendor_active, order_method, website, account_number, contact_email, vendor_notes } = l
      out.set(l.vendor_id, {
        vendor_id, vendor_name, vendor_active, order_method, website, account_number, contact_email, vendor_notes,
        lines: [], dismissed: [], placed: props.week.orders.find((o) => o.vendor_id === vendor_id), total: 0, unpriced: 0,
      })
    }
    const g = out.get(l.vendor_id)!
    if (l.dismissed_at) { g.dismissed.push(l); continue }
    g.lines.push(l)
    if (l.price == null) g.unpriced++
    else g.total += l.price * l.qty
  }
  return [...out.values()]
})
const arrival = (o: SupplyOrder) =>
  o.received_on ? { text: `Here ${dayLabel(o.received_on)}`, cls: 'text-green-800' }
    : o.overdue ? { text: lateText(o.eta!, props.today), cls: 'font-medium text-red-800' }
    : o.confirmed_arrival ? { text: `Due ${o.confirmed_arrival === props.today ? 'today' : dayLabel(o.confirmed_arrival)}`, cls: 'text-gray-900' }
    : { text: 'No date yet', cls: 'text-gray-600' }

// ---- The quantity boxes, in the selling unit; the server keeps the counted unit ---------------
const unitSize = (l: SupplyToOrder) => orderUnitSize(l) ?? 1
/** What's in the box now, in the counted unit. */
const draftQty = (l: SupplyToOrder) => Math.round((boxes.draftOf(l.id) ?? 0) * unitSize(l) * 100) / 100
const warnings = (l: SupplyToOrder) => orderWarnings(draftQty(l), l.counted_qty == null ? null : l.counted_qty + l.on_order_qty, l, l.estimated)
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

// ---- What can't wait for the next count ------------------------------------------------------
const SHORT = 3
const allSoon = ref(false)
const soonShown = computed(() => (allSoon.value ? props.soon : props.soon.slice(0, SHORT)))
const adding = ref(false)
/** "22 cases", "88 roll" */
const unitsText = (r: RunsOutSoon) => {
  const units = Math.round((r.qty / (orderUnitSize(r) ?? 1)) * 100) / 100
  return `${qtyText(units)} ${orderUnitName(r, units)}`.trim()
}
const add = async (r: RunsOutSoon) => {
  adding.value = true
  try {
    emit('changed', await $fetch<ToOrderList>('/api/supply-order-suggestions', { method: 'POST', body: { supply_ids: [r.supply_id] } }))
  } catch (err: any) {
    toast.error(errorText(err, 'It was not added.'))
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
const poBox = ref<HTMLInputElement | null>(null)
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
    toast.success(`The ${g.vendor_name} order is on the way.${r.order.confirmed_arrival ? '' : ' Add the delivery date when you have it.'}`)
  } catch (err: any) {
    error.value = errorText(err, 'The order was not saved.')
    if (err?.statusCode === 409) emit('stale')
  } finally {
    busy.value = false
  }
}
</script>
