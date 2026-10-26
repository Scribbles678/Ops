<template>
  <section class="space-y-6" aria-labelledby="orders-title">
    <!-- To order: what the weekly count suggests, by vendor (server/utils/supplySuggestions.ts) -->
    <div v-if="state === 'ready'" class="rounded-lg bg-white p-6 shadow">
      <h2 id="to-order-title" class="text-lg font-semibold text-gray-900">To order</h2>
      <p class="mt-1 text-sm text-gray-500">
        Filled in by the weekly count: a supply counted at or below its min is ordered back up to its max, less what's already on order,
        in whole cases or pallets where the vendor sells it that way. Change a quantity if you need to — every change goes into the
        change log — then place each vendor's order.
      </p>
      <p v-if="!toOrderGroups.length" class="mt-3 text-sm text-gray-500">Nothing to order. Supplies counted at or below their min show up here.</p>

      <div v-else class="mt-4 space-y-4">
        <article v-for="g in toOrderGroups" :key="g.vendor_id" class="rounded-lg border border-blue-200 p-4" :aria-label="`To order from ${g.vendor_name}`">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 class="text-base font-semibold text-gray-900">{{ g.vendor_name }}</h3>
              <p class="text-sm text-gray-600">
                {{ g.lines.length }} suppl{{ g.lines.length === 1 ? 'y' : 'ies' }}<template v-if="g.order_method"> · order by {{ g.order_method }}</template>
                <template v-if="g.website"> · <a :href="websiteHref(g.website)" target="_blank" rel="noopener noreferrer" class="text-blue-600 hover:text-blue-800">website</a></template>
              </p>
              <p v-if="!g.vendor_active" class="mt-1 text-sm font-medium text-orange-800">This vendor is inactive. Reactivate it on the Vendors tab to order from it.</p>
            </div>
            <p v-if="g.lines.length" class="text-sm text-gray-600">
              Estimated <span class="font-semibold text-gray-900">{{ money2(g.total) }}</span><span v-if="g.unpriced"> · {{ g.unpriced }} without a price</span>
            </p>
          </div>

          <div v-if="g.lines.length" class="relative mt-3 overflow-x-auto">
            <table class="min-w-full text-sm">
              <thead class="text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                <tr>
                  <th class="py-1 pr-4">Supply</th>
                  <th class="py-1 pr-4 text-right">Counted</th>
                  <th class="py-1 pr-4 text-right">Min / max</th>
                  <th class="py-1 pr-4 text-right">On order</th>
                  <th class="py-1 pr-4">Suggested</th>
                  <th class="py-1 pr-4">Order</th>
                  <th class="py-1"><span class="sr-only">Take off</span></th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100 text-gray-700">
                <tr v-for="l in g.lines" :key="l.id" class="align-top" :class="l.adjusted_at ? 'bg-amber-50/60' : ''">
                  <td class="py-2 pr-4">
                    <span class="font-medium text-gray-900">{{ l.supply_name }}</span> <span class="text-gray-500">({{ l.uom }})</span>
                    <span v-if="l.vendor_part_number || l.sap_part_number" class="block text-xs text-gray-500">
                      <template v-if="l.vendor_part_number">Vendor # {{ l.vendor_part_number }}</template><template v-if="l.vendor_part_number && l.sap_part_number"> · </template><template v-if="l.sap_part_number">SAP # {{ l.sap_part_number }}</template>
                    </span>
                    <span v-if="l.adjusted_at" class="block text-xs text-amber-900">Changed by hand<template v-if="l.adjusted_by_name"> by {{ l.adjusted_by_name }}</template></span>
                    <span v-if="l.above_min" class="block text-xs font-medium text-orange-800">The count is now above min — check it's still needed</span>
                  </td>
                  <td class="whitespace-nowrap py-2 pr-4 text-right">{{ l.counted_qty == null ? '—' : qty(l.counted_qty) }}</td>
                  <td class="whitespace-nowrap py-2 pr-4 text-right">{{ qty(l.min_qty) }} / {{ qty(l.max_qty) }}</td>
                  <td class="whitespace-nowrap py-2 pr-4 text-right">{{ l.on_order_qty ? qty(l.on_order_qty) : '—' }}</td>
                  <td class="whitespace-nowrap py-2 pr-4">{{ orderQtyText(l.suggested_qty, l) }}</td>
                  <td class="py-2 pr-4">
                    <div class="flex items-center gap-2">
                      <input
                        :id="`to-order-${l.id}`"
                        type="number"
                        min="0"
                        :step="l.order_unit === 'uom' ? 'any' : 1"
                        inputmode="decimal"
                        :value="toOrderTyping[l.id] ?? toOrderText(l.id)"
                        :aria-label="`Order of ${l.supply_name}, in ${orderUnitName(l)}`"
                        :aria-invalid="toOrderBoxes.stateOf(l.id) === 'error' || undefined"
                        class="w-20 rounded border border-gray-300 px-2 py-1 text-right focus:outline-none focus:ring-1 focus:ring-blue-500"
                        @input="onToOrderInput(l.id, $event)"
                        @change="commitToOrder(l, $event)"
                        @blur="onToOrderBlur(l.id)"
                      />
                      <span class="whitespace-nowrap text-gray-600">{{ orderUnitName(l) }}</span>
                    </div>
                    <span v-if="l.order_unit !== 'uom'" class="mt-0.5 block text-xs text-gray-500">= {{ qty(l.qty) }} {{ l.uom }}</span>
                    <div class="mt-1 max-w-[10rem]">
                      <UiSaveStatus
                        :state="toOrderBoxes.stateOf(l.id)"
                        :message="toOrderBoxes.messageOf(l.id)"
                        :label="`Order of ${l.supply_name}`"
                        :retryable="toOrderBoxes.retryableOf(l.id)"
                        undoable
                        @retry="toOrderBoxes.retry(l.id)"
                        @undo="undoToOrder(l.id)"
                      />
                    </div>
                  </td>
                  <td class="whitespace-nowrap py-2 text-right">
                    <button type="button" class="text-sm text-red-600 hover:text-red-900" :aria-label="`Take ${l.supply_name} off To order`" @click="setDismissed(l, true)">Take off</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="mt-3 text-sm text-gray-500">Everything from {{ g.vendor_name }} was taken off.</p>

          <p v-if="g.dismissed.length" class="mt-2 text-xs text-gray-500">
            Taken off:
            <template v-for="(d, i) in g.dismissed" :key="d.id">
              {{ d.supply_name }} (<button type="button" class="text-blue-600 underline hover:text-blue-800" :aria-label="`Put ${d.supply_name} back on To order`" @click="setDismissed(d, false)">put back</button>)<template v-if="i < g.dismissed.length - 1">, </template>
            </template>
          </p>

          <div v-if="g.lines.length" class="mt-3 flex flex-wrap items-end justify-end gap-3">
            <label class="flex flex-col gap-1 text-xs text-gray-600">PO number <span class="sr-only">for {{ g.vendor_name }}</span> (optional)
              <input v-model="poByVendor[g.vendor_id]" type="text" maxlength="80" class="w-40 rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" />
            </label>
            <button
              type="button"
              :disabled="!!placing || !g.vendor_active"
              class="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              @click="place(g)"
            >{{ placing === g.vendor_id ? 'Placing…' : `Place the ${g.vendor_name} order` }}</button>
          </div>
        </article>
      </div>
    </div>

    <div class="rounded-lg bg-white p-6 shadow">
      <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="orders-title" class="text-lg font-semibold text-gray-900">Orders</h2>
          <p class="mt-1 text-sm text-gray-500">
            One order per vendor. Enter the ETA the vendor confirms; every change to it is kept. Record deliveries as they come —
            a partial delivery leaves the rest open. An order is never deleted: close it with a reason.
          </p>
        </div>
        <button
          type="button"
          :disabled="!activeVendors.length"
          :title="activeVendors.length ? undefined : 'Add a vendor first'"
          class="rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
          @click="openNew"
        >+ New order</button>
      </div>

      <div v-if="state === 'loading'" class="py-8 text-center text-gray-500">Loading orders…</div>
      <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
        <p class="text-red-700">Couldn't load the orders: {{ loadError }}</p>
        <button type="button" class="mt-2 font-medium text-red-700 underline" @click="load()">Retry</button>
      </div>
      <p v-else-if="!openOrders.length" class="py-4 text-center text-gray-500">No open orders.</p>

      <div v-else class="space-y-4">
        <article v-for="o in openOrders" :key="o.id" class="rounded-lg border p-4" :class="o.overdue ? 'border-red-300 bg-red-50/40' : 'border-gray-200'">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 class="text-base font-semibold text-gray-900">{{ o.vendor_name }}<span v-if="o.po_number" class="font-normal text-gray-600"> · PO {{ o.po_number }}</span></h3>
              <p class="text-sm text-gray-600">Ordered {{ dayLabel(o.ordered_on) }}<span v-if="o.created_by_name"> by {{ o.created_by_name }}</span></p>
            </div>
            <span
              class="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold"
              :class="o.overdue ? 'bg-red-100 text-red-800' : !o.confirmed_arrival ? 'bg-amber-100 text-amber-900' : 'bg-blue-50 text-blue-800'"
            >
              <template v-if="o.overdue">Overdue since {{ dayLabel(o.confirmed_arrival!) }}</template>
              <template v-else-if="o.confirmed_arrival">ETA {{ dayLabel(o.confirmed_arrival) }}</template>
              <template v-else>ETA not confirmed</template>
              <template v-if="o.status === 'partial'"> · partly received</template>
            </span>
          </div>

          <div class="mt-3 overflow-x-auto">
            <table class="min-w-full text-sm">
              <thead class="text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                <tr>
                  <th class="py-1 pr-4">Supply</th>
                  <th class="py-1 pr-4 text-right">Ordered</th>
                  <th class="py-1 pr-4 text-right">Received</th>
                  <th class="py-1 pr-4 text-right">Price paid</th>
                  <th class="py-1 text-right">Line total</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100 text-gray-700">
                <tr v-for="l in o.lines" :key="l.id">
                  <td class="py-1 pr-4">{{ l.supply_name }} <span class="text-gray-500">({{ l.uom }})</span></td>
                  <td class="py-1 pr-4 text-right">{{ qty(l.qty_ordered) }}</td>
                  <td class="py-1 pr-4 text-right" :class="l.qty_received >= l.qty_ordered ? 'text-emerald-700' : ''">{{ qty(l.qty_received) }}</td>
                  <td class="py-1 pr-4 text-right">{{ l.price_paid == null ? '—' : money(l.price_paid) }}</td>
                  <td class="py-1 text-right">{{ l.price_paid == null ? '—' : money2(l.price_paid * l.qty_ordered) }}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="mt-3 flex flex-wrap items-end justify-between gap-3">
            <div class="text-sm text-gray-600">
              <p>Total <span class="font-semibold text-gray-900">{{ money2(o.total) }}</span><span v-if="o.unpriced_lines"> · {{ o.unpriced_lines }} line{{ o.unpriced_lines === 1 ? '' : 's' }} without a price</span></p>
              <p v-if="o.date_changes.length" class="mt-1 text-xs text-gray-500">ETA: {{ dateHistory(o) }}</p>
              <p v-if="o.notes" class="mt-1 whitespace-pre-line text-xs text-gray-600">{{ o.notes }}</p>
            </div>
            <div class="flex gap-3 text-sm">
              <button type="button" class="text-blue-600 hover:text-blue-900" @click="openEdit(o)">Edit</button>
              <button type="button" class="font-medium text-emerald-700 hover:text-emerald-900" @click="openReceive(o)">Receive</button>
              <button type="button" class="text-red-600 hover:text-red-900" @click="openClose(o)">Close</button>
            </div>
          </div>
        </article>
      </div>
    </div>

    <!-- Received and closed -->
    <div v-if="state === 'ready'" class="rounded-lg bg-white p-6 shadow">
      <h2 class="text-lg font-semibold text-gray-900">Received and closed</h2>
      <p v-if="!doneOrders.length" class="mt-2 text-sm text-gray-500">None in the last year.</p>
      <div v-else class="relative mt-3 overflow-x-auto">
        <table class="min-w-full divide-y divide-gray-200 text-sm">
          <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
            <tr>
              <th class="px-4 py-2">Vendor</th>
              <th class="px-4 py-2">PO</th>
              <th class="px-4 py-2">Ordered</th>
              <th class="px-4 py-2">Outcome</th>
              <th class="px-4 py-2 text-right">Total</th>
              <th class="px-4 py-2"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 text-gray-700">
            <tr v-for="o in doneOrders" :key="o.id">
              <td class="px-4 py-2">{{ o.vendor_name }}</td>
              <td class="px-4 py-2">{{ o.po_number || '—' }}</td>
              <td class="whitespace-nowrap px-4 py-2">{{ dayLabel(o.ordered_on) }}</td>
              <td class="px-4 py-2">
                <template v-if="o.status === 'received'">
                  Received {{ dayLabel(o.received_on!) }}
                  <span v-if="o.confirmed_arrival && o.received_on! > o.confirmed_arrival" class="font-medium text-orange-800"> — late (confirmed ETA {{ dayLabel(o.confirmed_arrival) }})</span>
                </template>
                <template v-else>Closed {{ dayLabel(o.closed_on!) }}: "{{ o.closed_reason }}"</template>
              </td>
              <td class="whitespace-nowrap px-4 py-2 text-right">{{ money2(o.total) }}</td>
              <td class="whitespace-nowrap px-4 py-2 text-right">
                <button v-if="o.status === 'received'" type="button" class="text-blue-600 hover:text-blue-900" :aria-label="`Edit prices on the ${o.vendor_name} order`" @click="openEdit(o)">Edit prices</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- New order -->
    <UiModal v-if="newForm" title="New order" size="lg" :busy="busy" @close="newForm = null">
      <form id="new-order-form" class="space-y-3" @submit.prevent="submitNew">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="sm:col-span-2">
            <label for="order-vendor" class="mb-1 block text-sm font-medium text-gray-700">Vendor</label>
            <select id="order-vendor" v-model="newForm.vendor_id" class="w-full rounded-md border border-gray-300 bg-white px-3 py-2" @change="vendorChanged">
              <option value="" disabled>Pick a vendor…</option>
              <option v-for="v in activeVendors" :key="v.id" :value="v.id">{{ v.name }}</option>
            </select>
          </div>
          <div>
            <label for="order-date" class="mb-1 block text-sm font-medium text-gray-700">Ordered on</label>
            <input id="order-date" v-model="newForm.ordered_on" type="date" :max="today" class="w-full rounded-md border border-gray-300 px-3 py-2" />
          </div>
          <div>
            <label for="order-po" class="mb-1 block text-sm font-medium text-gray-700">PO number <span class="font-normal text-gray-500">(optional)</span></label>
            <input id="order-po" v-model="newForm.po_number" type="text" maxlength="80" class="w-full rounded-md border border-gray-300 px-3 py-2" />
          </div>
          <div class="sm:col-span-2">
            <label for="order-arrival" class="mb-1 block text-sm font-medium text-gray-700">Confirmed ETA <span class="font-normal text-gray-500">(add it when the vendor confirms)</span></label>
            <input id="order-arrival" v-model="newForm.confirmed_arrival" type="date" :min="newForm.ordered_on" class="w-full rounded-md border border-gray-300 px-3 py-2" />
          </div>
        </div>

        <!-- Supplies are added one at a time from the vendor's own list, so a site with
             hundreds of supplies never scrolls through them all. Each line takes the
             supply's current price as the price paid (fixable later in Edit). -->
        <div v-if="newForm.vendor_id">
          <p class="mb-1 text-sm font-medium text-gray-700">Supplies on this order</p>
          <p v-if="!vendorSupplies.length" class="text-sm text-gray-500">This vendor has no active supplies.</p>
          <template v-else>
            <div class="flex flex-wrap items-end gap-2">
              <label class="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-gray-600">Supply
                <select id="order-add-supply" v-model="adding.supply_id" class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900">
                  <option value="">{{ pickable.length ? `Pick one of ${pickable.length}…` : 'All of them are on the order' }}</option>
                  <option v-for="s in pickable" :key="s.id" :value="s.id">{{ s.name }} ({{ s.uom }})</option>
                </select>
              </label>
              <label class="flex flex-col gap-1 text-xs text-gray-600">Qty
                <input
                  id="order-add-qty"
                  v-model="adding.qty"
                  type="number"
                  min="0"
                  step="any"
                  inputmode="decimal"
                  class="w-24 rounded-md border border-gray-300 px-2 py-2 text-sm text-gray-900"
                  @keydown.enter.prevent="addLine"
                />
              </label>
              <button
                type="button"
                :disabled="!adding.supply_id || !(Number(adding.qty) > 0)"
                class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                @click="addLine"
              >Add</button>
            </div>
            <p v-if="addingSupply" class="mt-1 text-xs text-gray-500">{{ addingSupply.uom }} · min {{ qty(addingSupply.min_qty) }} · max {{ qty(addingSupply.max_qty) }}<template v-if="addingSupply.moq"> · MoQ {{ qty(addingSupply.moq) }} {{ orderUnitName(addingSupply, addingSupply.moq) }}</template></p>

            <p v-if="!newForm.lines.length" class="mt-3 text-sm text-gray-500">Nothing on the order yet.</p>
            <div v-else class="mt-3 max-h-72 overflow-y-auto rounded-md border border-gray-200">
              <table class="min-w-full text-sm">
                <thead class="sticky top-0 bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  <tr><th class="px-3 py-1.5">Supply</th><th class="px-3 py-1.5">Qty</th><th class="px-3 py-1.5"><span class="sr-only">Remove</span></th></tr>
                </thead>
                <tbody class="divide-y divide-gray-100">
                  <tr v-for="(l, i) in newForm.lines" :key="l.supply_id">
                    <td class="px-3 py-1.5">{{ l.name }}<span class="block text-xs text-gray-500">{{ l.uom }} · min {{ qty(l.min) }} · max {{ qty(l.max) }}</span></td>
                    <td class="px-3 py-1.5"><input v-model="l.qty" type="number" min="0" step="any" inputmode="decimal" :aria-label="`Quantity of ${l.name}`" class="w-24 rounded border border-gray-300 px-2 py-1" /></td>
                    <td class="px-3 py-1.5 text-right"><button type="button" class="text-red-600 hover:text-red-900" :aria-label="`Remove ${l.name}`" @click="newForm.lines.splice(i, 1)">Remove</button></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </div>

        <div>
          <label for="order-notes" class="mb-1 block text-sm font-medium text-gray-700">Notes <span class="font-normal text-gray-500">(optional)</span></label>
          <textarea id="order-notes" v-model="newForm.notes" rows="2" maxlength="1000" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <p v-if="formError" role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ formError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="busy" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="newForm = null">Cancel</button>
        <button type="submit" form="new-order-form" :disabled="busy || !newForm.vendor_id || !newForm.lines.length" class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{{ busy ? 'Placing…' : 'Place order' }}</button>
      </template>
    </UiModal>

    <!-- Edit -->
    <UiModal v-if="editForm" :title="`Edit the ${editForm.vendor_name} order`" size="lg" :busy="busy" @close="editForm = null">
      <form id="edit-order-form" class="space-y-3" @submit.prevent="submitEdit">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label for="edit-po" class="mb-1 block text-sm font-medium text-gray-700">PO number</label>
            <input id="edit-po" v-model="editForm.po_number" type="text" maxlength="80" class="w-full rounded-md border border-gray-300 px-3 py-2" />
          </div>
          <div v-if="editForm.open">
            <label for="edit-arrival" class="mb-1 block text-sm font-medium text-gray-700">Confirmed ETA</label>
            <input id="edit-arrival" v-model="editForm.confirmed_arrival" type="date" :min="editForm.ordered_on" class="w-full rounded-md border border-gray-300 px-3 py-2" />
          </div>
        </div>
        <div class="rounded-md border border-gray-200">
          <table class="min-w-full text-sm">
            <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
              <tr><th class="px-3 py-1.5">Supply</th><th class="px-3 py-1.5">Qty</th><th class="px-3 py-1.5">Price paid / UofM</th></tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="l in editForm.lines" :key="l.id">
                <td class="px-3 py-1.5">{{ l.name }}<span v-if="l.received" class="block text-xs text-gray-500">{{ qty(l.received) }} received</span></td>
                <td class="px-3 py-1.5">
                  <input v-if="editForm.open" v-model="l.qty" type="number" :min="l.received" step="any" inputmode="decimal" :aria-label="`Quantity of ${l.name}`" class="w-24 rounded border border-gray-300 px-2 py-1" />
                  <span v-else>{{ qty(Number(l.qty)) }}</span>
                </td>
                <td class="px-3 py-1.5"><div class="flex items-center gap-1"><span class="text-gray-500">$</span><input v-model="l.price" type="number" min="0" step="any" inputmode="decimal" :aria-label="`Price of ${l.name}`" class="w-24 rounded border border-gray-300 px-2 py-1" /></div></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div>
          <label for="edit-notes" class="mb-1 block text-sm font-medium text-gray-700">Notes</label>
          <textarea id="edit-notes" v-model="editForm.notes" rows="2" maxlength="1000" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <p v-if="formError" role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ formError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="busy" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="editForm = null">Cancel</button>
        <button type="submit" form="edit-order-form" :disabled="busy" class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{{ busy ? 'Saving…' : 'Save' }}</button>
      </template>
    </UiModal>

    <!-- Receive -->
    <UiModal v-if="receiveForm" :title="`Receive the ${receiveForm.vendor_name} order`" size="lg" :busy="busy" @close="receiveForm = null">
      <form id="receive-form" class="space-y-3" @submit.prevent="submitReceive">
        <div>
          <label for="receive-date" class="mb-1 block text-sm font-medium text-gray-700">Arrived on</label>
          <input id="receive-date" v-model="receiveForm.received_on" type="date" :min="receiveForm.ordered_on" :max="today" class="w-full max-w-xs rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <table class="min-w-full text-sm">
          <thead class="text-left text-xs font-medium uppercase tracking-wider text-gray-500">
            <tr><th class="py-1 pr-3">Supply</th><th class="py-1 pr-3 text-right">Still due</th><th class="py-1">Arrived now</th></tr>
          </thead>
          <tbody class="divide-y divide-gray-100">
            <tr v-for="l in receiveForm.lines" :key="l.line_id">
              <td class="py-1.5 pr-3">{{ l.name }} <span class="text-gray-500">({{ l.uom }})</span></td>
              <td class="py-1.5 pr-3 text-right">{{ qty(l.due) }}</td>
              <td class="py-1.5"><input v-model="l.qty" type="number" min="0" step="any" inputmode="decimal" :aria-label="`Arrived now, ${l.name}`" class="w-24 rounded border border-gray-300 px-2 py-1" /></td>
            </tr>
          </tbody>
        </table>
        <p class="text-xs text-gray-500">Anything still due stays open on the order. If the rest won't come, close the order afterwards.</p>
        <p v-if="formError" role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ formError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="busy" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="receiveForm = null">Cancel</button>
        <button type="submit" form="receive-form" :disabled="busy" class="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{{ busy ? 'Saving…' : 'Record delivery' }}</button>
      </template>
    </UiModal>

    <!-- Close -->
    <UiModal v-if="closeForm" :title="`Close the ${closeForm.vendor_name} order?`" :busy="busy" @close="closeForm = null">
      <form id="close-form" class="space-y-3" @submit.prevent="submitClose">
        <p class="text-sm text-gray-700">Whatever hasn't arrived is written off. The order stays on record with your reason.</p>
        <label for="close-reason" class="block text-sm font-medium text-gray-700">Why?</label>
        <textarea id="close-reason" v-model="closeForm.reason" rows="2" maxlength="500" placeholder="e.g. Cancelled — ordered from another vendor; or: vendor can't supply the last 200" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        <p v-if="formError" role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ formError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="busy" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="closeForm = null">Cancel</button>
        <button type="submit" form="close-form" :disabled="busy || !closeForm.reason.trim()" class="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">{{ busy ? 'Closing…' : 'Close order' }}</button>
      </template>
    </UiModal>
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type SupplyOrder, type SupplyToOrder } from '~/composables/useSupplyData'
import { dayLabel, orderQtyText, orderUnitName, orderUnitSize } from '~/utils/supplyMath'

/**
 * Supplies → Orders (docs/SUPPLIES.md, phase 4): place an order with one vendor (each
 * line keeps the supply's price at the time as the price paid), record the ETA it
 * confirms (every change kept), receive deliveries — partial ones leave the rest open — and close an order
 * that won't arrive, with a reason. Nothing is deleted. Above them, To order: what the weekly count
 * suggests, by vendor, to adjust and place.
 */
const { vendors, supplies, loadVendors, loadSupplies } = useSupplyData()
const toast = useToast()
const errorText = (err: any, fallback: string) => err?.data?.message || err?.message || fallback
const qty = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 })
const money2 = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })

const orders = ref<SupplyOrder[]>([])
const today = ref('')
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const load = async () => {
  try {
    const [r, suggestions] = await Promise.all([
      $fetch<{ today: string; orders: SupplyOrder[] }>('/api/supply-orders'),
      $fetch<SupplyToOrder[]>('/api/supply-order-suggestions'),
    ])
    orders.value = r.orders
    today.value = r.today
    toOrder.value = suggestions
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    if (state.value === 'ready') toast.error(`Couldn't refresh the orders: ${errorText(err, 'unknown error')}`)
    else {
      loadError.value = errorText(err, 'unknown error')
      state.value = 'error'
    }
  }
}
// The new-order window lists each vendor's supplies.
onMounted(() => Promise.all([load(), loadVendors().catch(() => {}), loadSupplies().catch(() => {})]))

const activeVendors = computed(() => vendors.value.filter((v) => v.is_active))
// Overdue first, then by the date it's due (unconfirmed last).
const openOrders = computed(() =>
  orders.value
    .filter((o) => o.status === 'open' || o.status === 'partial')
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.confirmed_arrival ?? '9999').localeCompare(b.confirmed_arrival ?? '9999')))
const doneOrders = computed(() => orders.value.filter((o) => o.status === 'received' || o.status === 'closed'))

const dateHistory = (o: SupplyOrder) =>
  o.date_changes.map((c) => {
    const when = new Date(c.changed_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
    if (!c.old_date) return `confirmed ${dayLabel(c.new_date!)} (${when}${c.changed_by_name ? `, ${c.changed_by_name}` : ''})`
    if (!c.new_date) return `confirmation removed (${when})`
    return `moved to ${dayLabel(c.new_date)} (${when}${c.changed_by_name ? `, ${c.changed_by_name}` : ''})`
  }).join(' · ')

const busy = ref(false)
const formError = ref('')
const numOrNull = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v))
const replaceOrder = (o: SupplyOrder) => {
  const i = orders.value.findIndex((x) => x.id === o.id)
  if (i >= 0) orders.value[i] = o
  else orders.value.unshift(o)
}

// ---- To order ----------------------------------------------------------------------------------
const toOrder = ref<SupplyToOrder[]>([])
const websiteHref = (w: string) => (/^https?:\/\//i.test(w) ? w : `https://${w}`)
/** By vendor (the list comes sorted vendor, then supply); lines taken off are listed apart. */
const toOrderGroups = computed(() => {
  const out: { vendor_id: string; vendor_name: string; vendor_active: boolean; order_method: string | null; website: string | null
    lines: SupplyToOrder[]; dismissed: SupplyToOrder[]; total: number; unpriced: number }[] = []
  for (const l of toOrder.value) {
    let g = out.find((x) => x.vendor_id === l.vendor_id)
    if (!g) {
      out.push((g = { vendor_id: l.vendor_id, vendor_name: l.vendor_name, vendor_active: l.vendor_active, order_method: l.order_method,
        website: l.website, lines: [], dismissed: [], total: 0, unpriced: 0 }))
    }
    if (l.dismissed_at) { g.dismissed.push(l); continue }
    g.lines.push(l)
    if (l.price == null) g.unpriced++
    else g.total += l.price * l.qty
  }
  return out
})
const unitSize = (l: SupplyToOrder) => orderUnitSize(l) ?? 1
/** The box is in the selling unit (cases, pallets or the UofM); the server keeps the UofM. */
const unitsOf = (l: SupplyToOrder) => Math.round((l.qty / unitSize(l)) * 100) / 100
const toOrderById = (id: string) => toOrder.value.find((l) => l.id === id)
const toOrderBoxes = useBoxSave<number | null>({
  namespace: 'to-order',
  label: (id) => `the order of ${toOrderById(id)?.supply_name ?? 'a supply'}`,
  save: async (id, units) => {
    const l = toOrderById(id)
    if (!l || units == null) return
    toOrder.value = await $fetch<SupplyToOrder[]>(`/api/supply-order-suggestions/${id}`, {
      method: 'PUT', body: { qty: Math.round(units * unitSize(l) * 100) / 100 },
    })
  },
})
watch(toOrder, (rows) => { for (const l of rows) toOrderBoxes.init(l.id, unitsOf(l)) }, { immediate: true })
// What's in a box while it's typed in, so a neighbour's "Saved" repaint can't wipe it.
const toOrderTyping = reactive<Record<string, string>>({})
const onToOrderInput = (id: string, e: Event) => { toOrderTyping[id] = (e.target as HTMLInputElement).value }
const onToOrderBlur = (id: string) => { delete toOrderTyping[id] }
const toOrderText = (id: string) => {
  const v = toOrderBoxes.draftOf(id)
  return v == null ? '' : String(v)
}
const commitToOrder = (l: SupplyToOrder, e: Event) => {
  const el = e.target as HTMLInputElement
  delete toOrderTyping[l.id]
  const raw = el.value.trim()
  const value = raw === '' || el.validity.badInput ? null : Number(raw)
  toOrderBoxes.setDraft(l.id, value)
  if (value == null || el.validity.badInput) return toOrderBoxes.invalid(l.id, 'Enter a quantity, or Take off')
  if (value <= 0) return toOrderBoxes.invalid(l.id, 'More than 0, or Take off')
  if (l.order_unit !== 'uom' && !Number.isInteger(value)) return toOrderBoxes.invalid(l.id, `Whole ${orderUnitName(l)} only`)
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) return toOrderBoxes.invalid(l.id, 'At most 2 decimal places')
  toOrderBoxes.commit(l.id)
}
const undoToOrder = (id: string) => {
  toOrderBoxes.undo(id)
  const el = document.getElementById(`to-order-${id}`) as HTMLInputElement | null
  if (el) el.value = toOrderText(id)
}
const setDismissed = async (l: SupplyToOrder, dismissed: boolean) => {
  try {
    toOrder.value = await $fetch<SupplyToOrder[]>(`/api/supply-order-suggestions/${l.id}`, { method: 'PUT', body: { dismissed } })
    toast.success(dismissed ? `Took ${l.supply_name} off To order.` : `Put ${l.supply_name} back on To order.`)
  } catch (err: any) {
    toast.error(errorText(err, 'That did not save.'))
  }
}
const poByVendor = reactive<Record<string, string>>({})
const placing = ref('')
const place = async (g: { vendor_id: string; vendor_name: string }) => {
  placing.value = g.vendor_id
  try {
    const r = await $fetch<{ order: SupplyOrder; suggestions: SupplyToOrder[] }>('/api/supply-order-suggestions/place', {
      method: 'POST', body: { vendor_id: g.vendor_id, po_number: poByVendor[g.vendor_id] ?? '' },
    })
    replaceOrder(r.order)
    toOrder.value = r.suggestions
    delete poByVendor[g.vendor_id]
    toast.success(`Order placed with ${g.vendor_name}. Add the ETA when they confirm it.`)
  } catch (err: any) {
    toast.error(errorText(err, 'The order was not placed.'))
  } finally {
    placing.value = ''
  }
}

// ---- New order --------------------------------------------------------------------------------
interface NewLine { supply_id: string; name: string; uom: string; min: number; max: number; qty: number | string }
const newForm = ref<{ vendor_id: string; ordered_on: string; po_number: string; confirmed_arrival: string; notes: string; lines: NewLine[] } | null>(null)
const adding = reactive({ supply_id: '', qty: '' as number | string })
const openNew = () => {
  formError.value = ''
  newForm.value = { vendor_id: activeVendors.value.length === 1 ? activeVendors.value[0]!.id : '', ordered_on: today.value, po_number: '', confirmed_arrival: '', notes: '', lines: [] }
  adding.supply_id = ''
  adding.qty = ''
}
// The picked vendor's active supplies, A–Z; the picker offers those not on the order yet.
const vendorSupplies = computed(() =>
  supplies.value
    .filter((s) => s.is_active && s.vendor_id === newForm.value?.vendor_id)
    .sort((a, b) => a.name.localeCompare(b.name)))
const pickable = computed(() => vendorSupplies.value.filter((s) => !newForm.value?.lines.some((l) => l.supply_id === s.id)))
const addingSupply = computed(() => vendorSupplies.value.find((s) => s.id === adding.supply_id) ?? null)
/** An order is one vendor's: picking another starts the list again. */
const vendorChanged = () => {
  if (newForm.value) newForm.value.lines = []
  adding.supply_id = ''
  adding.qty = ''
}
const addLine = () => {
  const s = addingSupply.value
  if (!newForm.value || !s || !(Number(adding.qty) > 0)) return
  newForm.value.lines.push({ supply_id: s.id, name: s.name, uom: s.uom, min: s.min_qty, max: s.max_qty, qty: Number(adding.qty) })
  adding.supply_id = ''
  adding.qty = ''
  nextTick(() => document.getElementById('order-add-supply')?.focus())
}
const submitNew = async () => {
  const f = newForm.value
  if (!f) return
  busy.value = true
  formError.value = ''
  try {
    const o = await $fetch<SupplyOrder>('/api/supply-orders', {
      method: 'POST',
      body: {
        vendor_id: f.vendor_id, ordered_on: f.ordered_on, po_number: f.po_number, confirmed_arrival: f.confirmed_arrival || null, notes: f.notes,
        // No price sent: each line takes the supply's current price (server/utils/supplyOrders.ts).
        lines: f.lines.map((l) => ({ supply_id: l.supply_id, qty_ordered: numOrNull(l.qty) })),
      },
    })
    replaceOrder(o)
    toast.success(`Order placed with ${o.vendor_name}.`)
    newForm.value = null
    toOrder.value = await $fetch<SupplyToOrder[]>('/api/supply-order-suggestions').catch(() => toOrder.value)
  } catch (err: any) {
    formError.value = errorText(err, 'The order was not placed.')
  } finally {
    busy.value = false
  }
}

// ---- Edit -----------------------------------------------------------------------------------------
const editForm = ref<{ id: string; vendor_name: string; ordered_on: string; open: boolean; po_number: string; confirmed_arrival: string; notes: string; lines: { id: string; name: string; received: number; qty: number | string; price: number | string }[] } | null>(null)
const openEdit = (o: SupplyOrder) => {
  formError.value = ''
  editForm.value = {
    id: o.id, vendor_name: o.vendor_name, ordered_on: o.ordered_on, open: o.status === 'open' || o.status === 'partial',
    po_number: o.po_number ?? '', confirmed_arrival: o.confirmed_arrival ?? '', notes: o.notes ?? '',
    lines: o.lines.map((l) => ({ id: l.id, name: l.supply_name, received: l.qty_received, qty: l.qty_ordered, price: l.price_paid ?? '' })),
  }
}
const submitEdit = async () => {
  const f = editForm.value
  if (!f) return
  busy.value = true
  formError.value = ''
  try {
    const o = await $fetch<SupplyOrder>(`/api/supply-orders/${f.id}`, {
      method: 'PUT',
      body: {
        po_number: f.po_number, notes: f.notes,
        ...(f.open ? { confirmed_arrival: f.confirmed_arrival || null } : {}),
        lines: f.lines.map((l) => ({ id: l.id, price_paid: numOrNull(l.price), ...(f.open ? { qty_ordered: numOrNull(l.qty) } : {}) })),
      },
    })
    replaceOrder(o)
    toast.success('Order saved.')
    editForm.value = null
  } catch (err: any) {
    formError.value = errorText(err, 'The order was not saved.')
  } finally {
    busy.value = false
  }
}

// ---- Receive --------------------------------------------------------------------------------------
const receiveForm = ref<{ id: string; vendor_name: string; ordered_on: string; received_on: string; lines: { line_id: string; name: string; uom: string; due: number; qty: number | string }[] } | null>(null)
const openReceive = (o: SupplyOrder) => {
  formError.value = ''
  receiveForm.value = {
    id: o.id, vendor_name: o.vendor_name, ordered_on: o.ordered_on, received_on: today.value,
    lines: o.lines.map((l) => {
      const due = Math.max(0, l.qty_ordered - l.qty_received)
      return { line_id: l.id, name: l.supply_name, uom: l.uom, due, qty: due }
    }),
  }
}
const submitReceive = async () => {
  const f = receiveForm.value
  if (!f) return
  busy.value = true
  formError.value = ''
  try {
    const o = await $fetch<SupplyOrder>(`/api/supply-orders/${f.id}/receive`, {
      method: 'POST',
      body: { received_on: f.received_on, lines: f.lines.map((l) => ({ line_id: l.line_id, qty: numOrNull(l.qty) })) },
    })
    replaceOrder(o)
    toast.success(o.status === 'received' ? `${o.vendor_name} order received in full.` : 'Delivery recorded; the rest stays open.')
    receiveForm.value = null
  } catch (err: any) {
    formError.value = errorText(err, 'The delivery was not recorded.')
  } finally {
    busy.value = false
  }
}

// ---- Close -------------------------------------------------------------------------------------------
const closeForm = ref<{ id: string; vendor_name: string; reason: string } | null>(null)
const openClose = (o: SupplyOrder) => {
  formError.value = ''
  closeForm.value = { id: o.id, vendor_name: o.vendor_name, reason: '' }
}
const submitClose = async () => {
  const f = closeForm.value
  if (!f) return
  busy.value = true
  formError.value = ''
  try {
    replaceOrder(await $fetch<SupplyOrder>(`/api/supply-orders/${f.id}/close`, { method: 'POST', body: { reason: f.reason } }))
    toast.success('Order closed.')
    closeForm.value = null
  } catch (err: any) {
    formError.value = errorText(err, 'The order was not closed.')
  } finally {
    busy.value = false
  }
}
</script>
