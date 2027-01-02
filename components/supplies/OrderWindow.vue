<!--
  Everything about one order: its lines, what arrived (each delivery correctable), how the
  expected date moved — and what can still be done with it: receive, change, take one supply off, cancel the rest.
-->
<template>
  <UiModal :title="mode === 'edit' ? `Change the ${order.vendor_name} order` : `${order.vendor_name} order`" size="lg" :busy="busy" @close="emit('close')">
    <!-- Looking -->
    <div v-if="mode === 'view'" class="space-y-4 text-sm">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <UiBadge :tone="status.tone">{{ status.text }}</UiBadge>
        <span class="text-gray-700">{{ order.po_number ? `PO ${order.po_number} · ` : '' }}ordered {{ dayLabel(order.ordered_on) }}{{ order.created_by_name ? ` by ${order.created_by_name}` : '' }}</span>
      </div>
      <p v-if="order.contact_name || order.contact_phone" class="text-gray-700">Contact: {{ order.contact_name }} <component :is="telHref(order.contact_phone) ? 'a' : 'span'" v-if="order.contact_phone" :href="telHref(order.contact_phone)" :class="telHref(order.contact_phone) ? 'whitespace-nowrap font-medium text-blue-700 hover:underline' : ''">{{ order.contact_phone }}</component></p>
      <p v-if="order.closed_on" class="text-gray-700">Canceled by {{ order.closed_by_name || 'someone' }}: {{ order.closed_reason }}</p>
      <ul class="divide-y divide-gray-200 border-y border-gray-200">
        <li v-for="l in order.lines" :key="l.id" class="flex justify-between gap-3 py-2.5">
          <span class="min-w-0 break-words text-gray-900">{{ l.supply_name }}<span v-if="partText(l)" class="block text-[13px] text-gray-600">{{ partText(l) }}</span><span class="block text-[13px] text-gray-600">{{ orderQtyText(l.qty_ordered || l.not_coming_qty, l) }}{{ l.price_paid == null ? ', no price' : ` at ${unitPrice(l.price_paid)} ${perText(l.uom)}` }}</span><span v-if="l.qty_ordered && l.not_coming_qty" class="block text-[13px] text-gray-600">{{ orderQtyText(l.not_coming_qty, l) }} more not coming</span></span>
          <span class="shrink-0 text-right">{{ l.price_paid == null || !l.qty_ordered ? '—' : money(l.qty_ordered * l.price_paid) }}<span class="block text-[13px]" :class="l.qty_ordered && l.qty_received >= l.qty_ordered ? 'text-green-800' : 'text-gray-600'">{{ !l.qty_ordered ? 'Not coming' : l.qty_received >= l.qty_ordered ? 'All here' : l.qty_received ? `${orderQtyText(l.qty_received, l)} here` : 'None yet' }}</span>
            <button v-if="canDrop(l)" type="button" class="link text-[13px]" :aria-label="`${l.supply_name} is not coming`" @click="error = ''; dropping = l">Not coming?</button></span>
        </li>
      </ul>
      <p class="text-right">Total: <span class="font-semibold">{{ totalText(order.total, order.unpriced_lines, order.lines.length) }}</span></p>
      <div v-if="order.deliveries.length">
        <h4 class="font-semibold text-gray-900">Deliveries</h4>
        <ul v-for="g in deliveryDays" :key="g.key" class="mt-1.5">
          <li class="text-[13px] font-medium text-gray-700">{{ dayLabel(g.on) }}{{ g.by ? `, recorded by ${g.by}` : '' }}</li>
          <li v-for="d in g.items" :key="d.id" class="flex items-center justify-between gap-3 py-1">
            <span class="min-w-0 break-words text-gray-900">{{ lineOf(d.line_id).supply_name }}: {{ orderQtyText(d.qty, lineOf(d.line_id)) }}</span>
            <button v-if="!viewOnly" type="button" class="link shrink-0" :aria-label="`Correct the ${dayLabel(d.received_on)} delivery of ${lineOf(d.line_id).supply_name}`" @click="startFix(d)">Correct</button>
          </li>
        </ul>
      </div>
      <div v-if="order.date_changes.length">
        <h4 class="font-semibold text-gray-900">Expected date</h4>
        <p v-for="(c, i) in order.date_changes" :key="i" class="text-gray-700">{{ dateChange(c) }}</p>
      </div>
      <p v-if="order.notes" class="whitespace-pre-line break-words text-gray-700"><span class="font-semibold text-gray-900">Notes:</span> {{ order.notes }}</p>
    </div>

    <!-- Changing -->
    <form v-else-if="mode === 'edit'" id="order-edit" class="space-y-3" @submit.prevent="saveEdit">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><label for="edit-date" class="field-label">Ordered on</label><input id="edit-date" v-model="form.ordered_on" type="date" :max="today" class="field" /></div>
        <div v-if="isOpen"><label for="edit-expected" class="field-label">Expected <span class="font-normal text-gray-600">(if known)</span></label><input id="edit-expected" v-model="form.confirmed_arrival" type="date" :min="form.ordered_on" class="field" /></div>
        <div><label for="edit-po" class="field-label">PO number</label><input id="edit-po" :data-autofocus="addPo || undefined" v-model="form.po_number" type="text" maxlength="80" class="field" /></div>
      </div>
      <ul class="divide-y divide-gray-200 border-y border-gray-200">
        <li v-for="l in form.lines" :key="l.line.id" class="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 py-3">
          <span class="min-w-0 basis-full break-words text-sm text-gray-900 sm:flex-1 sm:basis-40">{{ l.line.supply_name }}<span v-if="l.line.qty_received" class="block text-[13px] text-gray-600">{{ uomQtyText(l.line.qty_received, l.line.uom) }} already here</span></span>
          <SuppliesSellingQty v-if="isOpen" v-model="l.qty" :pack="l.line" :label="`Quantity of ${l.line.supply_name}`" />
          <label class="w-32 text-[13px] text-gray-700"><input v-model="l.price" type="number" min="0" step="any" inputmode="decimal" class="field text-right" :aria-label="`Price per ${l.line.uom} of ${l.line.supply_name}`" /><span>$ {{ perText(l.line.uom) }}</span></label>
        </li>
      </ul>
      <div><label for="edit-notes" class="field-label">Notes</label><textarea id="edit-notes" v-model="form.notes" rows="2" maxlength="1000" class="field"></textarea></div>
      <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    </form>

    <template #footer>
      <template v-if="mode === 'edit'">
        <button type="button" class="btn-line" :disabled="busy" @click="mode = 'view'">Back</button>
        <button type="submit" form="order-edit" class="btn-main" :disabled="busy">{{ busy ? 'Saving…' : 'Save' }}</button>
      </template>
      <button v-else-if="viewOnly" type="button" class="btn-line" @click="emit('close')">Close</button>
      <template v-else>
        <button v-if="isOpen" type="button" class="btn-line sm:mr-auto" @click="canceling = true">Cancel {{ order.status === 'partial' ? 'the rest' : 'the order' }}</button>
        <button v-if="order.status !== 'closed'" type="button" class="btn-line" @click="startEdit">Change</button>
        <button v-if="isOpen" type="button" class="btn-main" @click="emit('receive', order)">Receive</button>
        <button v-else type="button" class="btn-line" @click="emit('close')">Close</button>
      </template>
    </template>
  </UiModal>

  <!-- A delivery typed wrong -->
  <UiModal v-if="fixing" title="Correct this delivery" layer="top" :busy="busy" @close="fixing = null">
    <form id="fix-form" class="space-y-3" @submit.prevent="saveFix">
      <p class="text-sm text-gray-700">{{ lineOf(fixing.d.line_id).supply_name }}: recorded as {{ orderQtyText(fixing.d.qty, lineOf(fixing.d.line_id)) }} on {{ dayLabel(fixing.d.received_on) }}.</p>
      <div class="flex flex-wrap gap-4">
        <div><span class="field-label">What came</span><SuppliesSellingQty v-model="fixing.qty" :pack="lineOf(fixing.d.line_id)" label="What really came" /></div>
        <div><label for="fix-date" class="field-label">Arrived on</label><input id="fix-date" v-model="fixing.on" type="date" :min="order.ordered_on" :max="today" class="field" /></div>
      </div>
      <div><label for="fix-why" class="field-label">What was wrong?</label><input id="fix-why" v-model="fixing.reason" type="text" maxlength="500" placeholder="Typed an extra zero" class="field" /></div>
      <p class="text-[13px] text-gray-600">Enter 0 if it never came. Both numbers stay in the change log.</p>
      <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" class="btn-line" :disabled="busy" @click="fixing = null">Cancel</button>
      <button type="submit" form="fix-form" class="btn-main" :disabled="busy">{{ busy ? 'Saving…' : 'Correct it' }}</button>
    </template>
  </UiModal>

  <!-- One supply won't come -->
  <UiModal v-if="dropping" title="Not coming?" layer="top" :busy="busy" @close="dropping = null">
    <p class="text-sm text-gray-700">{{ orderQtyText(left(dropping), dropping) }} of {{ dropping.supply_name }} comes off this order, which still says it was asked for. If that leaves it at or below its min, it goes back on To order.</p>
    <p v-if="error" role="alert" class="form-error mt-3">{{ error }}</p>
    <template #footer>
      <button type="button" class="btn-line" :disabled="busy" @click="dropping = null">Keep it</button>
      <button type="button" class="btn-main" :disabled="busy" @click="saveDrop">{{ busy ? 'Saving…' : 'Not coming' }}</button>
    </template>
  </UiModal>

  <!-- The rest won't come -->
  <UiModal v-if="canceling" :title="order.status === 'partial' ? 'Cancel what hasn\'t arrived?' : 'Cancel this order?'" layer="top" :busy="busy" @close="canceling = false">
    <form id="cancel-form" class="space-y-3" @submit.prevent="saveCancel">
      <p class="text-sm text-gray-700">The order stays on record with your reason. Anything left at or below its min goes back on To order.</p>
      <div><label for="cancel-why" class="field-label">Why?</label><input id="cancel-why" v-model="cancelReason" type="text" maxlength="500" placeholder="Vendor can't supply the last 200" class="field" /></div>
      <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" class="btn-line" :disabled="busy" @click="canceling = false">Keep it</button>
      <button type="submit" form="cancel-form" class="btn-danger" :disabled="busy">{{ busy ? 'Canceling…' : order.status === 'partial' ? 'Cancel the rest' : 'Cancel the order' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { SupplyOrder } from '~/composables/useSupplyData'
import { dayLabel, daysBetween, orderQtyText, uomQtyText } from '~/utils/supplyMath'
import { countText, errorText, money, numOrNull, partText, telHref, totalText, unitPrice } from '~/utils/supplyFormat'

const props = defineProps<{ order: SupplyOrder; today: string; /** Open on the PO number, to add it. */ addPo?: boolean }>()
const emit = defineEmits<{ close: []; receive: [order: SupplyOrder]; saved: [order: SupplyOrder]; stale: [] }>()
const toast = useToast()

const { viewOnly } = useAuth()
const mode = ref<'view' | 'edit'>('view')
const busy = ref(false)
const error = ref('')
watch([mode], () => { error.value = '' })
const isOpen = computed(() => props.order.status === 'open' || props.order.status === 'partial')
const perText = (uom: string) => (/^each$/i.test(uom) ? 'each' : `per ${uom}`)
const lineOf = (id: string) => props.order.lines.find((l) => l.id === id)!
/** What came, a day at a time. */
const deliveryDays = computed(() => {
  const out = new Map<string, { key: string; on: string; by: string | null; items: SupplyOrder['deliveries'] }>()
  for (const d of props.order.deliveries) {
    const key = `${d.received_on} ${d.received_by_name}`
    if (!out.has(key)) out.set(key, { key, on: d.received_on, by: d.received_by_name, items: [] })
    out.get(key)!.items.push(d)
  }
  return [...out.values()]
})
const status = computed(() => {
  const o = props.order
  if (o.status === 'closed') return { tone: 'none' as const, text: `Canceled ${dayLabel(o.closed_on!)}` }
  if (o.status === 'received') return { tone: 'good' as const, text: `Received ${dayLabel(o.received_on!)}` }
  if (o.overdue) return { tone: 'bad' as const, text: `${countText(daysBetween(o.eta!, props.today), 'day')} late` }
  return o.confirmed_arrival ? { tone: 'info' as const, text: `Expected ${dayLabel(o.confirmed_arrival)}` } : { tone: 'act' as const, text: 'No date yet' }
})
const dateChange = (c: SupplyOrder['date_changes'][number]) => {
  const by = `${new Date(c.changed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}${c.changed_by_name ? `, ${c.changed_by_name}` : ''}`
  return c.new_date ? `${c.old_date ? 'Moved to' : 'First given as'} ${dayLabel(c.new_date)} (${by})` : `Date removed (${by})`
}

/** One save: the busy flag, the server's words when it refuses, and the order as it now is. */
const send = async (request: () => Promise<SupplyOrder>, done: string, fallback: string) => {
  busy.value = true
  error.value = ''
  try {
    emit('saved', await request())
    toast.success(done)
    return true
  } catch (err: any) {
    error.value = errorText(err, fallback)
    if (err?.statusCode === 409) emit('stale')
    return false
  } finally {
    busy.value = false
  }
}

// ---- Change: only what's different is sent, so an old window can't undo someone else's change ----
const form = reactive({ ordered_on: '', confirmed_arrival: '', po_number: '', notes: '', lines: [] as { line: SupplyOrder['lines'][number]; qty: number | null; price: number | string }[] })
/** The order as it was when Change was pressed: what's compared, so a refresh meanwhile can't make an old value look like a change. */
let opened = props.order
const startEdit = () => {
  const o = opened = props.order
  Object.assign(form, { ordered_on: o.ordered_on, confirmed_arrival: o.confirmed_arrival ?? '', po_number: o.po_number ?? '', notes: o.notes ?? '', lines: o.lines.map((line) => ({ line, qty: line.qty_ordered, price: line.price_paid ?? '' })) })
  mode.value = 'edit'
}
if (props.addPo) startEdit()
const saveEdit = async () => {
  const o = opened
  const body: Record<string, unknown> = {}
  if (form.ordered_on !== o.ordered_on) body.ordered_on = form.ordered_on
  if (isOpen.value && form.confirmed_arrival !== (o.confirmed_arrival ?? '')) body.confirmed_arrival = form.confirmed_arrival || null
  if (form.po_number !== (o.po_number ?? '')) body.po_number = form.po_number
  if (form.notes !== (o.notes ?? '')) body.notes = form.notes
  const lines = form.lines.flatMap((l) => {
    const change: Record<string, unknown> = {}
    if (isOpen.value && l.qty !== l.line.qty_ordered) change.qty_ordered = l.qty
    if (numOrNull(l.price) !== l.line.price_paid) change.price_paid = numOrNull(l.price)
    return Object.keys(change).length ? [{ id: l.line.id, ...change }] : []
  })
  if (lines.length) body.lines = lines
  if (!Object.keys(body).length) { mode.value = 'view'; return }
  if (await send(() => $fetch<SupplyOrder>(`/api/supply-orders/${o.id}`, { method: 'PUT', body }), 'Order saved.', 'The order was not saved.')) mode.value = 'view'
}

const fixing = ref<{ d: SupplyOrder['deliveries'][number]; qty: number | null; on: string; reason: string } | null>(null)
const startFix = (d: SupplyOrder['deliveries'][number]) => { error.value = ''; fixing.value = { d, qty: d.qty, on: d.received_on, reason: '' } }
const saveFix = async () => {
  const f = fixing.value!
  if (await send(() => $fetch<SupplyOrder>(`/api/supply-orders/${props.order.id}/deliveries/${f.d.id}`, { method: 'PUT', body: { qty: f.qty, received_on: f.on, reason: f.reason } }), 'Delivery corrected.', 'The delivery was not corrected.')) fixing.value = null
}

// ---- One supply the vendor can't send: it stops counting as on the way, the rest stays ----------
type Line = SupplyOrder['lines'][number]
const left = (l: Line) => Math.round((l.qty_ordered - l.qty_received) * 100) / 100
/** Not the only thing on the order: that is canceling it. */
const canDrop = (l: Line) => !viewOnly.value && isOpen.value && left(l) > 0
  && (l.qty_received > 0 || props.order.lines.some((x) => x.id !== l.id && x.qty_ordered > 0))
const dropping = ref<Line | null>(null)
const saveDrop = async () => {
  const l = dropping.value!
  if (await send(() => $fetch<SupplyOrder>(`/api/supply-orders/${props.order.id}`, { method: 'PUT', body: { lines: [{ id: l.id, not_coming: true }] } }), `${l.supply_name} is off this order.`, 'It was not taken off.')) dropping.value = null
}

const canceling = ref(false)
const cancelReason = ref('')
const saveCancel = async () => {
  if (await send(() => $fetch<SupplyOrder>(`/api/supply-orders/${props.order.id}/close`, { method: 'POST', body: { reason: cancelReason.value } }), 'Order canceled.', 'The order was not canceled.')) canceling.value = false
}
</script>
