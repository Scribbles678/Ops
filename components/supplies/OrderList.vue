<!-- Orders in one list: those on the way (late first; Change beside the expected date opens its box right here) or, with `past`, those received or canceled. Opening one shows everything about it. -->
<template>
  <div>
    <p v-if="!orders.length" class="panel px-4 py-10 text-center text-sm text-gray-600">{{ past ? 'No finished orders in the last year.' : 'Nothing is on the way.' }}</p>
    <div v-else class="panel overflow-hidden">
      <table v-if="!past" class="table-std">
        <thead><tr><th class="w-[27%]">Vendor</th><th class="w-[27%]">Supplies</th><th class="w-[13%]">Received</th><th class="w-[20%]">Expected</th><th v-if="!viewOnly" class="w-[13%]"><span class="sr-only">Record a delivery</span></th></tr></thead>
        <tbody>
          <tr v-for="o in shown" :key="o.id">
            <th scope="row" class="max-md:flex-1">
              <button type="button" class="text-left font-semibold text-blue-700 hover:underline" @click="emit('open', o)">{{ o.vendor_name }}</button>
              <span class="sub">{{ o.po_number ? `PO ${o.po_number} · ` : '' }}ordered {{ dayLabel(o.ordered_on) }}</span>
            </th>
            <td class="max-md:order-2 max-md:basis-full max-md:text-gray-700">{{ whatText(o) }}</td>
            <td class="max-md:order-3" data-label="Received:">{{ receivedText(o) }}</td>
            <td class="max-md:contents">
              <span class="max-md:order-1" :class="expected(o).cls">{{ expected(o).text }}</span>
              <!-- Late by the vendor's usual lead time: it never gave a date -->
              <span v-if="o.overdue && !o.confirmed_arrival" class="block text-[13px] text-gray-600 max-md:order-2 max-md:basis-full">usually here by {{ dayLabel(o.eta!) }}</span>
              <span v-if="movedFrom(o)" class="block text-[13px] text-gray-600 max-md:order-2 max-md:basis-full">moved from {{ dayLabel(movedFrom(o)!) }}</span>
              <span v-if="!viewOnly" class="block max-md:order-4">
                <input
                  v-if="boxShown(o)"
                  :id="`expected-${o.id}`"
                  type="date"
                  class="field max-w-[10.5rem]"
                  :min="o.ordered_on"
                  :value="dates.draftOf(o.id) ?? ''"
                  :aria-label="`Expected date of the ${o.vendor_name} order`"
                  @keydown.enter.prevent="finishDate(o, $event, true)"
                  @keydown.esc.stop="cancelDate(o)"
                  @keydown="typedAt = Date.now()"
                  @change="pickedDate(o, $event)"
                  @blur="finishDate(o, $event)"
                />
                <button v-else :id="`change-expected-${o.id}`" type="button" class="link" :aria-label="`${o.confirmed_arrival ? 'Change' : 'Add'} the expected date of the ${o.vendor_name} order`" @click="openDate(o)">{{ o.confirmed_arrival ? 'Change' : 'Add date' }}</button>
                <UiSaveStatus v-if="dates.stateOf(o.id) !== 'idle'" :state="dates.stateOf(o.id)" :message="dates.messageOf(o.id)" :label="`Expected date, ${o.vendor_name}`" :retryable="dates.retryableOf(o.id)" undoable @retry="dates.retry(o.id)" @undo="dates.undo(o.id)" />
              </span>
            </td>
            <td v-if="!viewOnly" class="num fold-side max-md:order-5"><button type="button" class="btn-line" :aria-label="`Receive the ${o.vendor_name} order`" @click="emit('receive', o)">Receive</button></td>
          </tr>
        </tbody>
      </table>

      <table v-else class="table-std">
        <thead><tr><th class="w-[30%]">Vendor</th><th class="w-[28%]">Supplies</th><th class="w-[29%]">What happened</th><th class="num w-[13%]">Total</th></tr></thead>
        <tbody>
          <tr v-for="o in shown" :key="o.id">
            <th scope="row" class="fold-main">
              <button type="button" class="text-left font-semibold text-blue-700 hover:underline" @click="emit('open', o)">{{ o.vendor_name }}</button>
              <span class="sub">{{ o.po_number ? `PO ${o.po_number} · ` : '' }}ordered {{ dayLabel(o.ordered_on) }}</span>
            </th>
            <td class="fold-main max-md:text-gray-700">{{ whatText(o) }}</td>
            <td>
              <template v-if="o.status === 'received'">Received {{ dayLabel(o.received_on!) }}<span v-if="o.confirmed_arrival" class="sub" :class="o.received_on! > o.confirmed_arrival ? '!text-orange-800' : ''">{{ o.received_on! > o.confirmed_arrival ? `${countText(daysBetween(o.confirmed_arrival, o.received_on!), 'day')} late` : 'On time' }}</span></template>
              <template v-else>Canceled {{ dayLabel(o.closed_on!) }}<span class="sub">{{ o.closed_reason }}</span></template>
            </td>
            <td class="num fold-side">{{ money(o.total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <button v-if="orders.length > limit" type="button" class="btn-line mt-3" @click="limit += PAGE">Show {{ Math.min(PAGE, orders.length - limit) }} more</button>
  </div>
</template>

<script setup lang="ts">
import type { SupplyOrder } from '~/composables/useSupplyData'
import { dayLabel, daysBetween } from '~/utils/supplyMath'
import { countText, money } from '~/utils/supplyFormat'
import { movedFrom } from '~/utils/supplyStatus'

const props = withDefaults(defineProps<{ orders: SupplyOrder[]; today: string; past?: boolean }>(), { past: false })
const emit = defineEmits<{ open: [order: SupplyOrder]; receive: [order: SupplyOrder]; saved: [order: SupplyOrder] }>()

const { viewOnly } = useAuth()
const PAGE = 25
const limit = ref(PAGE)
const shown = computed(() => props.orders.slice(0, limit.value))

const whatText = (o: SupplyOrder) => {
  const first = o.lines.find((l) => l.qty_received < l.qty_ordered) ?? o.lines[0]
  return !first ? '' : o.lines.length === 1 ? first.supply_name : `${first.supply_name} and ${o.lines.length - 1} more`
}
const receivedText = (o: SupplyOrder) => {
  const all = o.lines.filter((l) => l.qty_received >= l.qty_ordered).length
  return o.status === 'open' ? 'Nothing yet' : `${all} of ${countText(o.lines.length, 'line')} in full`
}
const expected = (o: SupplyOrder) => {
  if (o.overdue) return { text: `${countText(daysBetween(o.eta!, props.today), 'day')} late`, cls: 'font-medium text-red-800' }
  if (!o.confirmed_arrival) return { text: 'No date yet', cls: 'font-medium text-orange-800' }
  return { text: o.confirmed_arrival === props.today ? 'Today' : dayLabel(o.confirmed_arrival), cls: 'text-gray-900' }
}

// The date the vendor gives, saved from the list; every change is kept on the order.
const dates = useBoxSave<string | null>({
  namespace: 'order-expected',
  label: (id) => `the expected date of the ${props.orders.find((o) => o.id === id)?.vendor_name ?? ''} order`,
  save: async (id, date) => { emit('saved', await $fetch<SupplyOrder>(`/api/supply-orders/${id}`, { method: 'PUT', body: { confirmed_arrival: date } })) },
})
watch(() => props.orders, (rows) => { if (!props.past) for (const o of rows) dates.init(o.id, o.confirmed_arrival) }, { immediate: true, flush: 'sync' })
// The date is read far more often than changed, so its box opens on Change and closes when the
// cursor leaves it, or on Enter or Escape. One that didn't save stays open with the reason.
const changing = ref('')
const boxShown = (o: SupplyOrder) => changing.value === o.id || dates.stateOf(o.id) === 'error'
const focusOn = (id: string) => nextTick(() => document.getElementById(id)?.focus())
const openDate = (o: SupplyOrder) => { changing.value = o.id; focusOn(`expected-${o.id}`) }
const finishDate = (o: SupplyOrder, e: Event, byKey = false) => {
  // Taking the box off the screen makes the browser report the cursor leaving it once more.
  if (!boxShown(o)) return
  commitDate(o, e)
  if (changing.value === o.id) changing.value = ''
  if (byKey && !boxShown(o)) focusOn(`change-expected-${o.id}`)
}
const cancelDate = (o: SupplyOrder) => {
  if (dates.stateOf(o.id) === 'error') dates.undo(o.id)
  changing.value = ''
  focusOn(`change-expected-${o.id}`)
}
// Typed by hand, a date passes through others that are just as valid (12/2 on the way to
// 12/28, the year 0002 on the way to 2026), and the browser reports each. So while keys are
// being pressed it waits for Enter or for the cursor to leave; a day picked with the
// calendar is saved at once.
let typedAt = 0
const TYPING_MS = 1000
const pickedDate = (o: SupplyOrder, e: Event) => { if (Date.now() - typedAt > TYPING_MS) commitDate(o, e) }
const commitDate = (o: SupplyOrder, e: Event) => {
  const el = e.target as HTMLInputElement
  const whole = !el.validity.badInput && (!el.value || el.value >= '2000')
  if (whole && (el.value || null) === dates.savedOf(o.id) && dates.stateOf(o.id) !== 'error') return
  dates.setDraft(o.id, el.value || null)
  if (!whole) return dates.invalid(o.id, 'Enter the whole date')
  dates.commit(o.id)
}
</script>
