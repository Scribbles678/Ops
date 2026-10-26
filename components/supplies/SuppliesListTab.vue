<template>
  <section class="rounded-lg bg-white p-6 shadow" aria-labelledby="supplies-title">
    <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="supplies-title" class="text-lg font-semibold text-gray-900">Supplies</h2>
        <p v-if="view === 'status'" class="mt-1 text-sm text-gray-500">
          Where every supply stands, most urgent first. Open one for its chart; edit supplies in Setup.
        </p>
        <p v-else class="mt-1 text-sm text-gray-500">
          Min, max and daily usage save as you change them. Every change to min, max, usage, price or active is kept with who made it.
          Quantities and price are in each supply's unit of measure (UofM); the MoQ is in what the vendor sells it by.
        </p>
        <!-- Two views of the same supplies: status (read-only, the approved list) and setup (editing) -->
        <div class="mt-3 inline-flex overflow-hidden rounded-md border border-gray-300" role="group" aria-label="View">
          <button
            v-for="v in VIEWS"
            :key="v.key"
            type="button"
            :aria-pressed="view === v.key"
            class="min-h-[2.25rem] border-r border-gray-300 px-3 text-sm last:border-r-0"
            :class="view === v.key ? 'bg-blue-600 font-medium text-white' : 'bg-white text-gray-700 hover:bg-gray-50'"
            @click="view = v.key"
          >{{ v.label }}</button>
        </div>
      </div>
      <div class="flex flex-wrap gap-2">
        <!-- The site's UofM and Category lists (the supply window has the same button) -->
        <button
          type="button"
          class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          @click="listsOpen = true"
        >Settings</button>
        <!-- The master list: every supply, inactive too, whatever the filters show -->
        <button
          type="button"
          :disabled="!supplies.length"
          class="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          @click="downloadMasterList"
        >Download CSV</button>
        <button
          type="button"
          :disabled="!activeVendors.length"
          :title="activeVendors.length ? undefined : 'Add a vendor first'"
          class="rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 disabled:opacity-50"
          @click="openForm()"
        >+ Add supply</button>
      </div>
    </div>

    <SuppliesStatusList v-if="view === 'status'" ref="statusList" />
    <div v-else-if="state === 'loading'" class="py-8 text-center text-gray-500">Loading supplies…</div>
    <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
      <p class="text-red-700">Couldn't load the supplies: {{ loadError }}</p>
      <button type="button" class="mt-2 font-medium text-red-700 underline" @click="load()">Retry</button>
    </div>
    <p v-else-if="!activeVendors.length && !supplies.length" class="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      Add your vendors first, on the
      <NuxtLink to="/supplies?tab=vendors" class="font-medium underline">Vendors</NuxtLink>
      tab, then add each supply here.
    </p>
    <p v-else-if="!supplies.length" class="py-6 text-center text-gray-500">No supplies yet. Add the first one with + Add supply.</p>

    <template v-else>
      <!-- Filters -->
      <div class="mb-3 flex flex-wrap items-end gap-3">
        <label class="flex min-w-[14rem] flex-1 flex-col gap-1 text-xs text-gray-600">Search
          <input v-model="search" type="search" placeholder="Name, description or part number" class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" />
        </label>
        <label class="flex flex-col gap-1 text-xs text-gray-600">Vendor
          <select v-model="vendorFilter" class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900">
            <option value="">All vendors</option>
            <option v-for="v in vendors" :key="v.id" :value="v.id">{{ v.name }}</option>
          </select>
        </label>
        <label class="flex flex-col gap-1 text-xs text-gray-600">Category
          <select v-model="categoryFilter" class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900">
            <option value="">All categories</option>
            <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
          </select>
        </label>
        <p class="pb-2 text-sm text-gray-600">{{ countLine }}</p>
      </div>

      <div class="relative overflow-x-auto">
        <table class="min-w-full divide-y divide-gray-200 text-sm">
          <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
            <tr>
              <th scope="col" class="px-3 py-3">Supply</th>
              <th scope="col" class="px-3 py-3">Vendor</th>
              <th scope="col" class="px-3 py-3">Category</th>
              <th scope="col" class="px-3 py-3">UofM</th>
              <th scope="col" class="px-3 py-3">Min</th>
              <th scope="col" class="px-3 py-3">Max</th>
              <th scope="col" class="px-3 py-3">Usage / day</th>
              <th scope="col" class="px-3 py-3 text-right">MoQ</th>
              <th scope="col" class="px-3 py-3">Packaging</th>
              <th scope="col" class="px-3 py-3 text-right">Price</th>
              <th scope="col" class="px-3 py-3 text-right" :title="ANNUAL_COST_RULE">Est. annual cost</th>
              <th scope="col" class="px-3 py-3"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 bg-white">
            <tr v-for="s in shown" :key="s.id" class="align-top" :class="s.is_active ? '' : 'bg-gray-50 text-gray-500'">
              <td class="px-3 py-3">
                <span class="font-medium" :class="s.is_active ? 'text-gray-900' : 'text-gray-500'">{{ s.name }}</span>
                <span v-if="!s.is_active" class="ml-2 rounded bg-gray-200 px-1.5 py-0.5 text-[11px] font-medium text-gray-600">Inactive</span>
                <span v-if="s.description" class="block max-w-xs text-xs text-gray-500">{{ s.description }}</span>
                <span v-if="s.vendor_part_number || s.sap_part_number" class="block text-xs text-gray-500">
                  <template v-if="s.vendor_part_number">Vendor # {{ s.vendor_part_number }}</template>
                  <template v-if="s.vendor_part_number && s.sap_part_number"> · </template>
                  <template v-if="s.sap_part_number">SAP # {{ s.sap_part_number }}</template>
                </span>
              </td>
              <td class="whitespace-nowrap px-3 py-3">{{ s.vendor_name }}</td>
              <td class="whitespace-nowrap px-3 py-3">{{ s.category || '—' }}</td>
              <td class="whitespace-nowrap px-3 py-3">{{ s.uom }}</td>

              <!-- Min / Max / Usage: inline boxes that save on their own (active supplies only) -->
              <td v-for="field in BOX_FIELDS" :key="field" class="px-3 py-3">
                <template v-if="s.is_active">
                  <input
                    :id="boxId(s.id, field)"
                    type="number"
                    min="0"
                    step="any"
                    inputmode="decimal"
                    :value="typing[boxKey(s.id, field)] ?? boxText(s.id, field)"
                    :placeholder="field === 'daily_usage' ? 'not set' : ''"
                    :aria-label="`${FIELD_LABEL[field]} for ${s.name}`"
                    :aria-invalid="boxes.stateOf(boxKey(s.id, field)) === 'error' || undefined"
                    class="w-20 rounded border border-gray-300 px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    :class="field === 'daily_usage' && boxes.savedOf(boxKey(s.id, field)) == null ? 'border-amber-400 bg-amber-50' : ''"
                    @input="onBoxInput(s.id, field, $event)"
                    @change="commitBox(s, field, $event)"
                    @blur="onBoxBlur(s.id, field)"
                  />
                  <div class="mt-1 max-w-[10rem]">
                    <UiSaveStatus
                      :state="boxes.stateOf(boxKey(s.id, field))"
                      :message="boxes.messageOf(boxKey(s.id, field))"
                      :label="`${FIELD_LABEL[field]} for ${s.name}`"
                      :retryable="boxes.retryableOf(boxKey(s.id, field))"
                      undoable
                      @retry="boxes.retry(boxKey(s.id, field))"
                      @undo="undoBox(s.id, field)"
                    />
                  </div>
                </template>
                <span v-else>{{ s[field] == null ? '—' : qty(s[field]) }}</span>
              </td>

              <td class="whitespace-nowrap px-3 py-3 text-right">{{ s.moq == null ? '—' : `${qty(s.moq)} ${orderUnitName(s, s.moq)}` }}</td>
              <td class="whitespace-nowrap px-3 py-3 text-xs text-gray-600">
                <span v-for="part in packagingParts(s)" :key="part" class="block">{{ part }}</span>
                <span v-if="!packagingParts(s).length">—</span>
              </td>
              <td class="whitespace-nowrap px-3 py-3 text-right">{{ s.price == null ? '—' : money(s.price) }}</td>
              <td class="whitespace-nowrap px-3 py-3 text-right">{{ annualCostText(s) }}</td>
              <td class="whitespace-nowrap px-3 py-3 text-right">
                <div class="flex justify-end gap-3">
                  <button
                    v-if="!s.is_active"
                    type="button"
                    :disabled="reactivating.has(s.id)"
                    class="text-emerald-700 hover:text-emerald-900 disabled:opacity-50"
                    @click="reactivate(s)"
                  >{{ reactivating.has(s.id) ? 'Reactivating…' : 'Reactivate' }}</button>
                  <button type="button" class="text-blue-600 hover:text-blue-900" :aria-label="`Edit ${s.name}`" @click="openForm(s)">Edit</button>
                  <button type="button" class="text-red-600 hover:text-red-900" :aria-label="`Delete ${s.name}`" @click="openDelete(s)">Delete</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="!shown.length" class="py-6 text-center text-gray-500">No supplies match the filters.</p>
      </div>
      <p v-if="shownCost.counted" class="mt-3 text-sm text-gray-600">
        Estimated annual cost of the {{ shownCost.counted }} active suppl{{ shownCost.counted === 1 ? 'y' : 'ies' }} shown:
        <span class="font-semibold text-gray-900">{{ wholeMoney(shownCost.total) }}</span>
        <span class="text-gray-500"> · {{ ANNUAL_COST_RULE }}</span><span v-if="shownCost.missing" class="text-gray-500">.
          {{ shownCost.missing }} without a usage or price {{ shownCost.missing === 1 ? "isn't" : "aren't" }} counted</span>.
      </p>
    </template>

    <!-- Add / edit: one window, form.id empty when adding -->
    <UiModal v-if="showForm" :title="form.id ? `Edit ${editingName}` : 'Add a supply'" size="lg" :busy="formBusy" @close="showForm = false">
      <form id="supply-form" class="grid grid-cols-1 gap-3 sm:grid-cols-2" @submit.prevent="submitForm">
        <div class="sm:col-span-2">
          <label for="supply-name" class="mb-1 block text-sm font-medium text-gray-700">Name</label>
          <input id="supply-name" v-model="form.name" type="text" maxlength="120" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div class="sm:col-span-2">
          <label for="supply-description" class="mb-1 block text-sm font-medium text-gray-700">Description <span class="font-normal text-gray-500">(optional)</span></label>
          <textarea id="supply-description" v-model="form.description" rows="2" maxlength="500" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label for="supply-vendor" class="mb-1 block text-sm font-medium text-gray-700">Vendor</label>
          <select id="supply-vendor" v-model="form.vendor_id" class="w-full rounded-md border border-gray-300 bg-white px-3 py-2">
            <option value="" disabled>Pick a vendor…</option>
            <option v-for="v in vendorChoices" :key="v.id" :value="v.id">{{ v.name }}{{ v.is_active ? '' : ' (inactive)' }}</option>
          </select>
        </div>
        <div>
          <label for="supply-category" class="mb-1 block text-sm font-medium text-gray-700">Category <span class="font-normal text-gray-500">(optional)</span></label>
          <select id="supply-category" v-model="form.category" class="w-full rounded-md border border-gray-300 bg-white px-3 py-2">
            <option value="">None</option>
            <option v-for="c in categoryChoices" :key="c" :value="c">{{ c }}</option>
          </select>
        </div>
        <div>
          <label for="supply-vendor-part" class="mb-1 block text-sm font-medium text-gray-700">Vendor part # <span class="font-normal text-gray-500">(optional)</span></label>
          <input id="supply-vendor-part" v-model="form.vendor_part_number" type="text" maxlength="80" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label for="supply-sap-part" class="mb-1 block text-sm font-medium text-gray-700">SAP part # <span class="font-normal text-gray-500">(optional)</span></label>
          <input id="supply-sap-part" v-model="form.sap_part_number" type="text" maxlength="80" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label for="supply-uom" class="mb-1 block text-sm font-medium text-gray-700">Unit of measure (UofM)</label>
          <select id="supply-uom" v-model="form.uom" class="w-full rounded-md border border-gray-300 bg-white px-3 py-2">
            <option value="" disabled>Pick a unit…</option>
            <option v-for="u in uomChoices" :key="u" :value="u">{{ u }}</option>
          </select>
        </div>
        <div>
          <label for="supply-usage" class="mb-1 block text-sm font-medium text-gray-700">Daily usage <span class="font-normal text-gray-500">(per working day)</span></label>
          <input id="supply-usage" v-model="form.daily_usage" type="number" min="0" step="any" inputmode="decimal" placeholder="not known yet" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label for="supply-min" class="mb-1 block text-sm font-medium text-gray-700">Min</label>
          <input id="supply-min" v-model="form.min_qty" type="number" min="0" step="any" inputmode="decimal" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label for="supply-max" class="mb-1 block text-sm font-medium text-gray-700">Max</label>
          <input id="supply-max" v-model="form.max_qty" type="number" min="0" step="any" inputmode="decimal" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <!-- Packaging (migration 042): the UofM is what's counted; a case holds some of it and a
             pallet some cases (for counting in packs). The vendor sells it by any unit on the
             site's UofM list, with its size in the UofM; the MoQ is in that unit. -->
        <fieldset class="rounded-md border border-gray-200 p-3 sm:col-span-2">
          <legend class="px-1 text-sm font-medium text-gray-700">Packaging and ordering <span class="font-normal text-gray-500">(optional)</span></legend>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label for="supply-case-pack" class="mb-1 block text-sm font-medium text-gray-700">1 case =</label>
              <div class="flex items-center gap-2">
                <input id="supply-case-pack" v-model="form.case_pack" type="number" min="0" step="any" inputmode="decimal" placeholder="not set" class="w-full rounded-md border border-gray-300 px-3 py-2" />
                <span class="whitespace-nowrap text-sm text-gray-600">{{ form.uom || 'UofM' }}</span>
              </div>
            </div>
            <div>
              <label for="supply-pallet-cases" class="mb-1 block text-sm font-medium text-gray-700">1 pallet =</label>
              <div class="flex items-center gap-2">
                <input id="supply-pallet-cases" v-model="form.pallet_cases" type="number" min="1" step="1" inputmode="numeric" placeholder="not set" class="w-full rounded-md border border-gray-300 px-3 py-2" />
                <span class="whitespace-nowrap text-sm text-gray-600">cases</span>
              </div>
              <p v-if="palletSize" class="mt-1 text-xs text-gray-500">= {{ qty(palletSize) }} {{ form.uom || 'UofM' }}</p>
            </div>
            <div>
              <label for="supply-order-unit" class="mb-1 block text-sm font-medium text-gray-700">Vendor sells it by</label>
              <select id="supply-order-unit" v-model="form.order_unit" class="w-full rounded-md border border-gray-300 bg-white px-3 py-2" @change="sellUnitChanged">
                <option value="uom">{{ form.uom ? `${form.uom} (the UofM)` : 'The UofM' }}</option>
                <option v-for="u in sellUnitChoices" :key="u" :value="u">{{ u }}</option>
              </select>
            </div>
            <div v-if="form.order_unit !== 'uom'">
              <label for="supply-order-unit-size" class="mb-1 block text-sm font-medium text-gray-700">1 {{ form.order_unit }} =</label>
              <div class="flex items-center gap-2">
                <input id="supply-order-unit-size" v-model="form.order_unit_size" type="number" min="0" step="any" inputmode="decimal" class="w-full rounded-md border border-gray-300 px-3 py-2" />
                <span class="whitespace-nowrap text-sm text-gray-600">{{ form.uom || 'UofM' }}</span>
              </div>
            </div>
            <div>
              <label for="supply-moq" class="mb-1 block text-sm font-medium text-gray-700">MoQ <span class="font-normal text-gray-500">(minimum order, optional)</span></label>
              <div class="flex items-center gap-2">
                <input id="supply-moq" v-model="form.moq" type="number" min="0" step="any" inputmode="decimal" class="w-full rounded-md border border-gray-300 px-3 py-2" />
                <span class="whitespace-nowrap text-sm text-gray-600">{{ sellUnitName }}</span>
              </div>
            </div>
          </div>
          <p class="mt-2 text-xs text-gray-500">When a weekly count is at or below min, To order orders it back up to max in whole {{ sellUnitName }}.</p>
        </fieldset>
        <div>
          <label for="supply-price" class="mb-1 block text-sm font-medium text-gray-700">Price <span class="font-normal text-gray-500">(per UofM, optional)</span></label>
          <div class="flex items-center gap-1">
            <span class="text-gray-600">$</span>
            <input id="supply-price" v-model="form.price" type="number" min="0" step="any" inputmode="decimal" class="w-full rounded-md border border-gray-300 px-3 py-2" />
          </div>
        </div>
        <p v-if="formError" role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">{{ formError }}</p>

        <!-- Who changed min, max, usage or active, and when (supply_changes) -->
        <div v-if="form.id" class="border-t border-gray-200 pt-3 sm:col-span-2">
          <h3 class="text-sm font-semibold text-gray-900">Changes to min, max, usage, price and active</h3>
          <p v-if="historyState === 'loading'" class="mt-1 text-sm text-gray-500">Loading…</p>
          <p v-else-if="historyState === 'error'" class="mt-1 text-sm text-red-700">Couldn't load the history.</p>
          <p v-else-if="!history.length" class="mt-1 text-sm text-gray-500">None yet.</p>
          <ul v-else class="mt-1 max-h-40 space-y-1 overflow-y-auto text-sm text-gray-700">
            <li v-for="c in history" :key="c.id">
              {{ describeChange(c) }}
              <span class="text-gray-500">· {{ c.changed_by_name || 'someone' }} · {{ when(c.changed_at) }}</span>
            </li>
          </ul>
        </div>
      </form>
      <template #footer>
        <!-- Add to or edit the UofM and Category dropdowns without leaving the window -->
        <button
          type="button"
          :disabled="formBusy"
          class="mr-auto rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
          title="Add or edit the Unit of measure and Category choices"
          @click="listsOpen = true"
        >Settings</button>
        <button type="button" :disabled="formBusy" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="showForm = false">Cancel</button>
        <button
          type="submit"
          form="supply-form"
          :disabled="formBusy || !form.name.trim()"
          class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >{{ formBusy ? 'Saving…' : form.id ? 'Save' : 'Add supply' }}</button>
      </template>
    </UiModal>

    <!-- Delete: says what it erases; Deactivate instead keeps the supply and its history -->
    <UiConfirmDialog
      v-if="deleting"
      :title="`Delete ${deleting.name}?`"
      message="Deleting permanently erases the supply and its history of min, max and usage changes. It can't be undone."
      confirm-label="Delete permanently"
      :busy-label="busy === 'delete' ? 'Deleting…' : 'Delete permanently'"
      danger
      :secondary-label="deleting.is_active ? (busy === 'deactivate' ? 'Deactivating…' : 'Deactivate instead') : undefined"
      :busy="!!busy"
      :error="deleteError"
      @confirm="confirmDelete"
      @secondary="deactivate"
      @cancel="deleting = null"
    >
      <p v-if="deleting.is_active" class="mt-3 text-sm text-gray-600">
        Deactivating keeps it and its history, greyed out at the bottom of the list, ready to reactivate.
      </p>
    </UiConfirmDialog>

    <!-- Above the supply window when opened from it -->
    <SuppliesSettingsWindow v-if="listsOpen" :layer="showForm ? 'top' : 'normal'" @close="listsOpen = false" @renamed="followRename" />
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type Supply, type SupplyChange } from '~/composables/useSupplyData'
import type { SupplyOptionKind } from '~/utils/supplyOptions'
import { downloadCsv } from '~/utils/csv'
import { toLocalISO } from '~/utils/localDate'
import { estimatedAnnualCost, workingDaysPerYear, DEFAULT_WORK_DAYS, orderUnitName, unitPlural, type OrderUnit } from '~/utils/supplyMath'

/** The site's name, for the download's file name. */
const props = defineProps<{ siteName?: string }>()

/**
 * Supplies → Supplies (docs/SUPPLIES.md): the site's supplies, entered by hand.
 * Follows Team Setup's saving standard (docs/CONTEXT.md → How saving works): min, max
 * and daily usage are inline boxes that save on their own (useBoxSave); everything
 * else is in the add / edit window; delete goes through a confirm offering Deactivate.
 */
const { vendors, supplies, supplyOptions, outlook, loadVendors, loadSupplies, loadOptions } = useSupplyData()

// ---- View: stock status (default) or setup ------------------------------------------------
const VIEWS = [{ key: 'status', label: 'Stock status' }, { key: 'setup', label: 'Setup' }] as const
const view = ref<'status' | 'setup'>('status')
const statusList = ref<{ load: () => Promise<void> } | null>(null)
// Back from Setup, the status reflects what was just changed.
watch(view, (v) => { if (v === 'status') nextTick(() => statusList.value?.load()) })
// The site's working days (Settings) set the year's working days for the cost estimate.
const workDays = computed(() => outlook.value?.work_days ?? DEFAULT_WORK_DAYS)
const toast = useToast()
const errorText = (err: any, fallback: string) => err?.data?.message || err?.message || fallback

type BoxField = 'min_qty' | 'max_qty' | 'daily_usage'
const BOX_FIELDS: BoxField[] = ['min_qty', 'max_qty', 'daily_usage']
const FIELD_LABEL: Record<SupplyChange['field'], string> = {
  min_qty: 'Min', max_qty: 'Max', daily_usage: 'Daily usage', price: 'Price', is_active: 'Active',
}
const qty = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 })
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const wholeMoney = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

// ---- Estimated annual cost (utils/supplyMath.ts) --------------------------------------------
const ANNUAL_COST_RULE = computed(() => `daily usage × ${workingDaysPerYear(workDays.value)} working days × price`)
const annualCostText = (s: Supply) => {
  const c = estimatedAnnualCost(s.daily_usage, s.price, workDays.value)
  return c == null ? '—' : wholeMoney(c)
}
/** The total for the active supplies the filters show, and how many had no usage or price. */
const shownCost = computed(() => {
  let total = 0
  let counted = 0
  let missing = 0
  for (const s of shown.value) {
    if (!s.is_active) continue
    const c = estimatedAnnualCost(s.daily_usage, s.price, workDays.value)
    if (c == null) missing++
    else { total += c; counted++ }
  }
  return { total, counted, missing }
})

// ---- Loading: the list never swaps for a spinner after its first load -------------
const state = ref<'loading' | 'error' | 'ready'>(supplies.value.length ? 'ready' : 'loading')
const loadError = ref('')
const load = async () => {
  try {
    await Promise.all([loadVendors(), loadSupplies(), loadOptions()])
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    if (state.value === 'ready') toast.error(`Couldn't refresh the supplies: ${errorText(err, 'unknown error')}`)
    else {
      loadError.value = errorText(err, 'unknown error')
      state.value = 'error'
    }
  }
}
onMounted(load)

const activeVendors = computed(() => vendors.value.filter((v) => v.is_active))
// The list filter offers only the categories in use, in the dropdown's order.
const categories = computed(() => {
  const used = new Set(supplies.value.map((s) => s.category))
  return supplyOptions.value.category.map((o) => o.name).filter((c) => used.has(c))
})

// ---- Filters -----------------------------------------------------------------------
const search = ref('')
const vendorFilter = ref('')
const categoryFilter = ref('')
const shown = computed(() => {
  const q = search.value.trim().toLowerCase()
  return supplies.value.filter((s) =>
    (!vendorFilter.value || s.vendor_id === vendorFilter.value) &&
    (!categoryFilter.value || s.category === categoryFilter.value) &&
    (!q || [s.name, s.description, s.vendor_part_number, s.sap_part_number].some((t) => t?.toLowerCase().includes(q))))
})
const countLine = computed(() => {
  const active = supplies.value.filter((s) => s.is_active).length
  const inactive = supplies.value.length - active
  const base = `${active} suppl${active === 1 ? 'y' : 'ies'}${inactive ? ` · ${inactive} inactive` : ''}`
  return shown.value.length === supplies.value.length ? base : `Showing ${shown.value.length} of ${supplies.value.length} · ${base}`
})

// ---- Master list download ----------------------------------------------------------------
// Every supply with every field, and its vendor's details on the same row, so the file
// stands on its own. Numbers go out plain (1800, 0.4125) for Excel to calculate with.
const downloadMasterList = () => {
  const vendorById = new Map(vendors.value.map((v) => [v.id, v]))
  const yesNo = (b: boolean) => (b ? 'Yes' : 'No')
  const rows = [...supplies.value]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => {
      const v = vendorById.get(s.vendor_id)
      const cost = estimatedAnnualCost(s.daily_usage, s.price, workDays.value)
      return [
        s.name, s.description, s.category, yesNo(s.is_active),
        s.vendor_name, s.vendor_part_number, s.sap_part_number, s.uom,
        s.min_qty, s.max_qty, s.daily_usage, s.order_unit === 'uom' ? s.uom : s.order_unit, s.order_unit === 'uom' ? 1 : s.order_unit_size,
        s.moq, s.case_pack, s.pallet_cases, s.price,
        cost == null ? null : Math.round(cost * 100) / 100,
        v?.lead_time_days, v?.order_method, v?.contact_name, v?.contact_phone, v?.contact_email, v?.website,
        v?.account_number, v?.notes, v ? yesNo(v.is_active) : '',
        toLocalISO(new Date(s.updated_at)),
      ]
    })
  const site = (props.siteName ?? 'site').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site'
  downloadCsv(`supplies-${site}-${toLocalISO(new Date())}.csv`, [
    'Supply', 'Description', 'Category', 'Active',
    'Vendor', 'Vendor part #', 'SAP part #', 'UofM',
    'Min', 'Max', 'Daily usage', 'Sold by', 'UofM per sold-by unit', 'MoQ (in sold-by unit)', 'UofM per case', 'Cases per pallet', 'Price (per UofM)',
    `Est. annual cost (usage × ${workingDaysPerYear(workDays.value)} days × price)`,
    'Vendor lead time (business days)', 'Vendor how to order', 'Vendor contact', 'Vendor phone', 'Vendor email', 'Vendor website',
    'Vendor account #', 'Vendor notes', 'Vendor active',
    'Last updated',
  ], rows)
}

// ---- Inline min / max / usage boxes ------------------------------------------------------
const boxKey = (id: string, field: BoxField) => `${id}|${field}`
const boxId = (id: string, field: BoxField) => `supply-${field}-${id}`

// The store outlives this tab, so a save still out when the tab or page changes is
// finished, not lost (useBoxSave). Each save returns the row; it replaces ours so the
// list agrees with the server without refetching every supply.
const boxes = useBoxSave<number | null>({
  namespace: 'supplies',
  label: (key) => {
    const [id, field] = key.split('|') as [string, BoxField]
    return `${FIELD_LABEL[field].toLowerCase()} for ${supplies.value.find((s) => s.id === id)?.name ?? 'a supply'}`
  },
  save: async (key, value) => {
    const [id, field] = key.split('|') as [string, BoxField]
    const updated = await $fetch<Supply>(`/api/supplies/${id}`, { method: 'PUT', body: { [field]: value } })
    const i = supplies.value.findIndex((s) => s.id === id)
    if (i >= 0) supplies.value[i] = updated
  },
})
// Give every active supply's boxes the server's values (never overwriting one mid-edit).
watch(supplies, (rows) => {
  for (const s of rows) if (s.is_active) for (const f of BOX_FIELDS) boxes.init(boxKey(s.id, f), s[f])
}, { immediate: true })

const boxText = (id: string, field: BoxField) => {
  const v = boxes.draftOf(boxKey(id, field))
  return v == null ? '' : String(v)
}

// What's in a box while it's being typed in. Vue repaints every box's bound value when
// any row re-renders (a neighbour's "Saved" does), which would wipe a half-typed one.
const typing = reactive<Record<string, string>>({})
const onBoxInput = (id: string, field: BoxField, e: Event) => { typing[boxKey(id, field)] = (e.target as HTMLInputElement).value }
const onBoxBlur = (id: string, field: BoxField) => { delete typing[boxKey(id, field)] }

const twoPlaces = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6

const commitBox = (s: Supply, field: BoxField, e: Event) => {
  const key = boxKey(s.id, field)
  const el = e.target as HTMLInputElement
  delete typing[key]
  const raw = el.value.trim()
  // A number box reports '' for text it can't read ("1e"); badInput tells that apart.
  const value = raw === '' || el.validity.badInput ? null : Number(raw)
  boxes.setDraft(key, value)
  if (el.validity.badInput) return boxes.invalid(key, 'Enter a number')
  if (value === null) {
    // Clearing daily usage means "not known yet"; a min and max are always needed.
    if (field === 'daily_usage') return boxes.commit(key)
    return boxes.invalid(key, field === 'min_qty' ? 'Enter a min' : 'Enter a max')
  }
  if (value < 0) return boxes.invalid(key, "Can't be below 0")
  if (!twoPlaces(value)) return boxes.invalid(key, 'At most 2 decimal places')
  const min = field === 'min_qty' ? value : boxes.savedOf(boxKey(s.id, 'min_qty')) ?? s.min_qty
  const max = field === 'max_qty' ? value : boxes.savedOf(boxKey(s.id, 'max_qty')) ?? s.max_qty
  if (min > max) {
    return boxes.invalid(key, field === 'min_qty' ? `Can't be more than the max (${qty(max)})` : `Can't be less than the min (${qty(min)})`)
  }
  boxes.commit(key)
}

const undoBox = (id: string, field: BoxField) => {
  boxes.undo(boxKey(id, field))
  // Text the box couldn't read reads back as '', the same as "not set", so Vue sees
  // nothing to repaint; put the saved value back by hand.
  const el = document.getElementById(boxId(id, field)) as HTMLInputElement | null
  if (el) el.value = boxText(id, field)
}

// ---- Add / edit window ----------------------------------------------------------------
type NumText = number | string
const blankForm = () => ({
  id: '', vendor_id: '', name: '', description: '', vendor_part_number: '', sap_part_number: '', category: '',
  uom: '', min_qty: '' as NumText, max_qty: '' as NumText, daily_usage: '' as NumText, moq: '' as NumText,
  case_pack: '' as NumText, pallet_cases: '' as NumText, order_unit: 'uom' as OrderUnit, order_unit_size: '' as NumText,
  price: '' as NumText,
})
const form = ref(blankForm())
const editingName = ref('')
const showForm = ref(false)
const formBusy = ref(false)
const formError = ref('')

// New supplies take an active vendor; an edit keeps showing its own even if inactive.
const vendorChoices = computed(() => vendors.value.filter((v) => v.is_active || v.id === form.value.vendor_id))

// The dropdowns are the site's own lists (Settings, supply_options). The supply's own
// value always shows, even before the lists load.
const listNames = (kind: SupplyOptionKind) => supplyOptions.value[kind].map((o) => o.name)
const withCurrent = (names: string[], current: string) =>
  current && !names.includes(current) ? [...names, current] : names
const uomChoices = computed(() => withCurrent(listNames('uom'), form.value.uom))
const categoryChoices = computed(() => withCurrent(listNames('category'), form.value.category))
/** The list's spelling of a value, so "Each" on an older supply selects "each". */
const spelled = (kind: SupplyOptionKind, v: string) =>
  listNames(kind).find((n) => n.toLowerCase() === v.toLowerCase()) ?? v

// ---- Packaging (migration 042) --------------------------------------------------------------
const hasCase = computed(() => Number(form.value.case_pack) > 0)
const hasPallet = computed(() => hasCase.value && Number(form.value.pallet_cases) > 0)
const palletSize = computed(() => (hasPallet.value ? Number(form.value.case_pack) * Number(form.value.pallet_cases) : null))
/** What the vendor can sell it by: the site's UofM list (Settings), after the supply's own UofM. */
const sellUnitChoices = computed(() =>
  withCurrent(listNames('uom'), form.value.order_unit === 'uom' ? '' : form.value.order_unit)
    .filter((u) => u.toLowerCase() !== form.value.uom.toLowerCase()))
const sellUnitName = computed(() => (form.value.order_unit === 'uom' ? form.value.uom || 'UofM' : unitPlural(form.value.order_unit)))
/** The selling unit's size in the UofM: 1 for the UofM itself, else the size box. */
const formSize = () => (form.value.order_unit === 'uom' ? 1 : numOrNull(form.value.order_unit_size))
// Picking case or pallet takes its size from the sizes above. The MoQ is in the selling
// unit, so it's converted when both sizes are known (up to a whole unit).
let sizeBefore: number | null = 1
const sellUnitChanged = () => {
  const u = form.value.order_unit.toLowerCase()
  form.value.order_unit_size = u === 'case' && hasCase.value ? Number(form.value.case_pack)
    : u === 'pallet' && palletSize.value ? palletSize.value : ''
  const moq = numOrNull(form.value.moq)
  const size = formSize()
  if (moq != null && sizeBefore && size) {
    const inUom = moq * sizeBefore
    form.value.moq = form.value.order_unit === 'uom' ? Math.round(inUom * 100) / 100 : Math.ceil(inUom / size - 1e-9)
  }
  sizeBefore = size
}
watch(() => form.value.order_unit_size, () => { sizeBefore = formSize() })
// A UofM changed to the selling unit itself: it's sold by the UofM now.
watch(() => form.value.uom, (u) => {
  if (u && form.value.order_unit !== 'uom' && form.value.order_unit.toLowerCase() === u.toLowerCase()) {
    form.value.order_unit = 'uom'
    form.value.order_unit_size = ''
  }
})
/** The Setup list's Packaging column: "4 roll / case", "50 cases / pallet", "sold by the case (4 roll)". */
const packagingParts = (s: Supply) => [
  s.case_pack != null ? `${qty(s.case_pack)} ${s.uom} / case` : '',
  s.pallet_cases != null ? `${qty(s.pallet_cases)} cases / pallet` : '',
  s.order_unit !== 'uom' ? `sold by the ${s.order_unit}${s.order_unit_size ? ` (${qty(s.order_unit_size)} ${s.uom})` : ''}` : '',
].filter(Boolean)

// ---- Settings: the count day and the UofM and Category lists (SuppliesSettingsWindow) ------
const listsOpen = ref(false)
/** A renamed choice the open form had picked follows the new name. */
const followRename = ({ kind, from, to }: { kind: SupplyOptionKind; from: string; to: string }) => {
  if (kind === 'order_method') return // a vendor's list, not this form's
  if (form.value[kind].toLowerCase() === from.toLowerCase()) form.value[kind] = to
}
// A choice removed while the form had it picked is unpicked. (A supply's saved choice
// can't be removed — it's in use — so this only ever drops an unsaved pick.)
watch(supplyOptions, () => {
  for (const kind of ['uom', 'category'] as const) {
    const v = form.value[kind]
    if (v && !listNames(kind).some((n) => n.toLowerCase() === v.toLowerCase())) form.value[kind] = ''
  }
})

const history = ref<SupplyChange[]>([])
const historyState = ref<'loading' | 'error' | 'ready'>('ready')
const loadHistory = async (id: string) => {
  historyState.value = 'loading'
  try {
    history.value = await $fetch<SupplyChange[]>(`/api/supplies/${id}/changes`)
    historyState.value = 'ready'
  } catch {
    historyState.value = 'error'
  }
}
const shownValue = (field: SupplyChange['field'], v: string | null) =>
  v == null ? 'not set' : field === 'price' ? money(Number(v)) : qty(Number(v))
const describeChange = (c: SupplyChange) =>
  c.field === 'is_active'
    ? (c.new_value === 'true' ? 'Reactivated' : 'Deactivated')
    : `${FIELD_LABEL[c.field]} ${shownValue(c.field, c.old_value)} → ${shownValue(c.field, c.new_value)}`

const openForm = (s?: Supply) => {
  const n = (v: number | null) => (v == null ? '' : v)
  form.value = s
    ? {
        id: s.id, vendor_id: s.vendor_id, name: s.name, description: s.description ?? '',
        vendor_part_number: s.vendor_part_number ?? '', sap_part_number: s.sap_part_number ?? '',
        category: s.category ? spelled('category', s.category) : '', uom: spelled('uom', s.uom), min_qty: s.min_qty, max_qty: s.max_qty,
        daily_usage: n(s.daily_usage), moq: n(s.moq), case_pack: n(s.case_pack), pallet_cases: n(s.pallet_cases),
        order_unit: s.order_unit, order_unit_size: n(s.order_unit_size), price: n(s.price),
      }
    : { ...blankForm(), vendor_id: activeVendors.value.length === 1 ? activeVendors.value[0]!.id : '' }
  sizeBefore = formSize()
  editingName.value = s?.name ?? ''
  formError.value = ''
  history.value = []
  if (s) loadHistory(s.id)
  showForm.value = true
}

/** '' → null; a typed value → number. The server checks the ranges and says why. */
const numOrNull = (v: NumText) => (v === '' || v === null ? null : Number(v))

const submitForm = async () => {
  const f = form.value
  const body = {
    vendor_id: f.vendor_id, name: f.name, description: f.description, vendor_part_number: f.vendor_part_number,
    sap_part_number: f.sap_part_number, category: f.category, uom: f.uom,
    min_qty: numOrNull(f.min_qty), max_qty: numOrNull(f.max_qty), daily_usage: numOrNull(f.daily_usage),
    moq: numOrNull(f.moq), case_pack: numOrNull(f.case_pack), pallet_cases: numOrNull(f.pallet_cases),
    order_unit: f.order_unit, order_unit_size: f.order_unit === 'uom' ? null : numOrNull(f.order_unit_size), price: numOrNull(f.price),
  }
  formBusy.value = true
  formError.value = ''
  try {
    const saved = f.id
      ? await $fetch<Supply>(`/api/supplies/${f.id}`, { method: 'PUT', body })
      : await $fetch<Supply>('/api/supplies', { method: 'POST', body })
    toast.success(f.id ? `Saved ${saved.name}.` : `Added ${saved.name}.`)
    showForm.value = false
    await Promise.all([loadSupplies(), loadVendors()]).catch(() => load())
  } catch (err: any) {
    formError.value = errorText(err, f.id ? 'The supply was not saved.' : 'The supply was not added.')
  } finally {
    formBusy.value = false
  }
}

// ---- Reactivate / deactivate / delete ---------------------------------------------------
const reactivating = reactive(new Set<string>())
const setActive = (s: Supply, active: boolean) =>
  $fetch(`/api/supplies/${s.id}`, { method: 'PUT', body: { is_active: active } })
const refresh = () => Promise.all([loadSupplies(), loadVendors()]).catch(() => load())

const reactivate = async (s: Supply) => {
  reactivating.add(s.id)
  try {
    await setActive(s, true)
    toast.success(`Reactivated ${s.name}.`)
    await refresh()
  } catch (err: any) {
    toast.error(`Couldn't reactivate ${s.name}: ${errorText(err, 'unknown error')}`)
  } finally {
    reactivating.delete(s.id)
  }
}

const deleting = ref<Supply | null>(null)
const busy = ref<'' | 'delete' | 'deactivate'>('')
const deleteError = ref('')
const openDelete = (s: Supply) => {
  deleteError.value = ''
  deleting.value = s
}
const deactivate = async () => {
  const s = deleting.value
  if (!s) return
  busy.value = 'deactivate'
  deleteError.value = ''
  try {
    await setActive(s, false)
    toast.success(`Deactivated ${s.name}.`)
    deleting.value = null
    await refresh()
  } catch (err: any) {
    deleteError.value = errorText(err, 'The supply was not deactivated.')
  } finally {
    busy.value = ''
  }
}
const confirmDelete = async () => {
  const s = deleting.value
  if (!s) return
  busy.value = 'delete'
  deleteError.value = ''
  try {
    await $fetch(`/api/supplies/${s.id}`, { method: 'DELETE' })
    toast.success(`Deleted ${s.name}.`)
    deleting.value = null
    await refresh()
  } catch (err: any) {
    deleteError.value = errorText(err, 'The supply was not deleted.')
  } finally {
    busy.value = ''
  }
}
</script>
