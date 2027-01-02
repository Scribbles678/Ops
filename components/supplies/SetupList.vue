<!--
  Supplies → Setup: how each supply is set up. Min, max and daily usage are boxes that save
  on their own (useBoxSave); everything else is in the Edit window (SupplyForm).
-->
<template>
  <div>
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <template v-if="state === 'ready'">
      <div v-if="!canAdd && !supplies.length && !viewOnly" class="panel px-4 py-6 text-center text-sm text-gray-700">
        <p>Add the vendors you order from first, then their supplies here.</p>
        <button type="button" class="btn-main mt-3" @click="emit('vendors')">Go to Vendors</button>
      </div>
      <template v-else>
        <SuppliesListFilters v-model="filters" :vendors="vendors" :categories="categories" :matching="matching.length" :total="supplies.length">
          <button v-if="supplies.length" type="button" class="btn-line max-sm:flex-1" @click="download">Download</button>
          <button v-if="canAdd && !viewOnly" type="button" class="btn-main max-sm:flex-1" @click="editing = { supply: null }">Add supply</button>
          <span v-else-if="!viewOnly" class="text-sm text-gray-600">To add a supply, first add or reactivate a vendor.</span>
        </SuppliesListFilters>

        <div v-if="tooLow.size && !filters.lowMin" class="panel mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 !border-orange-300 !bg-orange-50 px-4 py-3">
          <p class="flex min-w-0 flex-1 basis-60 items-center gap-1 text-sm font-medium text-orange-900">{{ tooLow.size === 1 ? "1 supply has a min that's too low." : `${tooLow.size} supplies have a min that's too low.` }} <UiHelpButton title="Min too low" :how="LOW_HELP" /></p>
          <button type="button" class="btn-line" @click="filters = { ...filters, find: '', vendor: '', category: '', lowMin: true }">Show them</button>
        </div>

        <div class="panel overflow-hidden">
          <table v-if="matching.length" class="table-std">
            <thead><tr><th class="w-[29%]">Supply</th><th class="w-[13%] !px-1.5">Min</th><th class="w-[13%] !px-1.5">Max</th><th class="w-[13%] !px-1.5">Used a day</th><th class="w-[13%]">Sold by</th><th class="num w-[11%]">Price</th><th v-if="!viewOnly" class="w-[8%]"><span class="sr-only">Change</span></th></tr></thead>
            <tbody>
              <tr v-for="s in rows" :key="s.id" class="[&>*]:!align-middle" :class="s.is_active ? '' : 'bg-gray-50'">
                <th scope="row" class="max-md:grow max-md:basis-[calc(100%-4rem)]">
                  <span class="text-[15px] font-medium" :class="s.is_active ? '' : 'text-gray-600'">{{ s.name }}</span>
                  <span class="sub">{{ s.vendor_name }}{{ s.category ? ` · ${s.category}` : '' }}</span>
                  <span v-if="tooLow.has(s.id)" class="mt-1 block text-[13px] font-medium text-orange-800">
                    Min is too low. Try {{ qtyText(tooLow.get(s.id)!.min) }} and {{ qtyText(tooLow.get(s.id)!.max) }}.
                    <span v-if="!viewOnly" class="flex flex-wrap gap-x-4">
                      <button type="button" class="link" :disabled="advising.has(s.id)" :aria-label="`Use the suggested min and max for ${s.name}`" @click="takeAdvice(s, true)">Use these</button>
                      <button type="button" class="link" :disabled="advising.has(s.id)" :aria-label="`Keep my min and max for ${s.name}`" @click="takeAdvice(s, false)">Keep mine</button>
                    </span>
                  </span>
                  <span v-if="!s.is_active" class="mt-1 flex items-center gap-3">
                    <UiBadge>Inactive</UiBadge>
                    <button v-if="!viewOnly" type="button" class="link" :disabled="reactivating.has(s.id)" :aria-label="`Reactivate ${s.name}`" @click="reactivate(s)">{{ reactivating.has(s.id) ? 'Reactivating…' : 'Reactivate' }}</button>
                  </span>
                </th>
                <td v-for="f in BOX_FIELDS" :key="f" :data-label="FIELD_LABEL[f]" class="!px-1.5 max-md:order-2 max-md:grow max-md:basis-[28%] max-md:!px-0" :class="s.is_active ? '' : 'text-gray-600'">
                  <UiNumberBox v-if="s.is_active && !viewOnly" :id="`supply-${f}-${s.id}`" wide class="md:max-w-[6.5rem] [&_input]:!px-2" :boxes="boxes" :box-key="boxKey(s.id, f)" :label="`${FIELD_LABEL[f]}, ${s.name}`" :check="(v) => whyNot(s, f, v)" />
                  <span v-else>{{ s[f] == null ? '—' : qtyText(s[f]) }}</span>
                  <span v-if="s.is_active && f === 'daily_usage' && s.daily_usage == null" class="block text-[13px] font-medium text-orange-800">Not set</span>
                </td>
                <td data-label="Sold by" class="max-md:order-2">{{ soldByText(s) }}</td>
                <td data-label="Price" class="num !pl-1 max-md:order-2 max-md:!pl-0">{{ s.price == null ? '—' : unitPrice(s.price) }}<span v-if="s.price != null && s.order_unit !== 'uom'" class="sub max-md:!inline"> per {{ s.uom }}</span></td>
                <td v-if="!viewOnly" class="num fold-side !pl-0 max-md:order-1"><button type="button" class="link" :aria-label="`Edit ${s.name}`" :disabled="opening === s.id" @click="edit(s.id)">{{ opening === s.id ? 'Wait…' : 'Edit' }}</button></td>
              </tr>
            </tbody>
          </table>
          <p v-else class="px-4 py-6 text-center text-sm text-gray-600">{{ supplies.length ? 'No supplies match.' : 'No supplies yet.' }}</p>
        </div>
        <button v-if="matching.length > limit" type="button" class="btn-line mt-3" @click="limit += PAGE">Show more ({{ matching.length - limit }} left)</button>

        <p v-if="cost.counted" class="mt-3 text-sm text-gray-700">
          Estimated annual cost of {{ cost.counted === 1 ? 'this supply' : `these ${countText(cost.counted, 'supply', 'supplies')}` }}: <span class="font-semibold text-gray-900">${{ Math.round(cost.total).toLocaleString('en-US') }}</span>
          <UiHelpButton title="Estimated annual cost" :how="COST_HELP" class="align-middle" />
          <span v-if="cost.missing" class="block text-gray-600">Not counting {{ countText(cost.missing, 'supply', 'supplies') }} with no daily usage or price.</span>
        </p>
      </template>
    </template>

    <SuppliesSupplyForm v-if="editing" :supply="editing.supply" @close="editing = null" @saved="onSaved" />
  </div>
</template>

<script setup lang="ts">
import { useSupplyData, type Supply } from '~/composables/useSupplyData'
import type { ListFilters } from '~/components/supplies/ListFilters.vue'
import { downloadCsv } from '~/utils/csv'
import { toLocalISO } from '~/utils/localDate'
import { estimatedAnnualCost, leadTimeFrom, minTooLowAdvice, workingDaysPerYear, DEFAULT_WORK_DAYS, type SuggestedMinMax } from '~/utils/supplyMath'
import { countText, errorText, unitPrice } from '~/utils/supplyFormat'
import { qtyText, soldByText } from '~/utils/supplyStatus'

const props = defineProps<{ siteName?: string }>()
/** vendors: they have to be added first; the tab opens that view. */
const emit = defineEmits<{ vendors: [] }>()
const filters = defineModel<ListFilters>({ required: true })
const { vendors, supplies, supplyOptions, outlook, settingsVersion, loadVendors, loadSupplies, loadOptions, loadOutlook } = useSupplyData()
const toast = useToast()
const { viewOnly } = useAuth()

// ---- Loading: the list never swaps for a spinner after its first load -------------
const state = ref<'loading' | 'error' | 'ready'>(supplies.value.length ? 'ready' : 'loading')
const loadError = ref('')
const load = async () => {
  if (state.value === 'error') state.value = 'loading'
  try {
    // The outlook says which days the site works and how long each vendor takes; the list can do without it.
    await Promise.all([loadVendors(), loadSupplies(), loadOptions(), loadOutlook().catch(() => {})])
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    if (state.value === 'ready') return void toast.error(`Couldn't refresh the supplies: ${errorText(err, 'no connection')}`)
    loadError.value = errorText(err, "Couldn't load the supplies.")
    state.value = 'error'
  }
}
onMounted(load)
watch(settingsVersion, () => loadOutlook().catch(() => {}))
defineExpose({ load })
const canAdd = computed(() => vendors.value.some((v) => v.is_active))

// ---- What the filters show ------------------------------------------------------------
const categories = computed(() => {
  const used = new Set(supplies.value.map((s) => s.category))
  return supplyOptions.value.category.map((o) => o.name).filter((c) => used.has(c))
})
const matching = computed(() => {
  const f = filters.value
  const q = f.find.trim().toLowerCase()
  const found = supplies.value.filter((s) =>
    (!f.lowMin || tooLow.value.has(s.id))
    && (!f.vendor || s.vendor_id === f.vendor)
    && (!f.category || s.category === f.category)
    && (!q || [s.name, s.description, s.vendor_part_number, s.sap_part_number].some((t) => t?.toLowerCase().includes(q))))
  // The furthest under first.
  return f.lowMin ? found.sort((a, b) => a.min_qty / tooLow.value.get(a.id)!.min - b.min_qty / tooLow.value.get(b.id)!.min) : found
})
const PAGE = 25
const limit = ref(PAGE)
watch(filters, () => { limit.value = PAGE })
const rows = computed(() => matching.value.slice(0, limit.value))

const workDays = computed(() => outlook.value?.work_days ?? DEFAULT_WORK_DAYS)
// ---- Mins too low for the vendor's wait (utils/supplyMath.ts minTooLowAdvice) ------------------------
const LOW_HELP = [
  'A min should last until the next count, then until an order placed that day is delivered, with a week to spare. These are more than 10% under that.',
  'Keep mine: the supply keeps the min and max it has, and none are suggested for it. Edit brings the suggestions back.',
]
const tooLow = computed(() => {
  const out = new Map<string, SuggestedMinMax>()
  for (const s of supplies.value) {
    if (!s.is_active || !outlook.value) continue
    const lead = outlook.value.lead_times[s.vendor_id] ?? leadTimeFrom([], null)
    const advice = minTooLowAdvice(s, lead.days, workDays.value.length)
    if (advice) out.set(s.id, advice)
  }
  return out
})
// The last one dealt with: the whole list again, not "No supplies match".
watch(() => tooLow.value.size, (n) => { if (!n && filters.value.lowMin) filters.value = { ...filters.value, lowMin: false } })
const advising = reactive(new Set<string>())
const takeAdvice = async (s: Supply, use: boolean) => {
  const { min, max } = tooLow.value.get(s.id)!
  advising.add(s.id)
  try {
    const updated = await $fetch<Supply>(`/api/supplies/${s.id}`, { method: 'PUT', body: use ? { min_qty: min, max_qty: max } : { own_min_max: true } })
    if (use) for (const f of ['min_qty', 'max_qty'] as const) boxes.undo(boxKey(s.id, f))
    supplies.value = supplies.value.map((x) => (x.id === s.id ? updated : x))
    toast.success(use ? `${s.name}: min ${qtyText(s.min_qty)} → ${qtyText(min)}, max ${qtyText(s.max_qty)} → ${qtyText(max)}.` : `${s.name} keeps min ${qtyText(s.min_qty)} and max ${qtyText(s.max_qty)}.`)
  } catch (err: any) {
    toast.error(`Couldn't save ${s.name}: ${errorText(err, 'no connection')}`)
  } finally {
    advising.delete(s.id)
  }
}

const COST_HELP = computed(() => [`Daily usage × ${workingDaysPerYear(workDays.value)} working days × price, for the active supplies the filters show.`, 'It is an estimate. What was really spent is in Reports.'])
const cost = computed(() => {
  const each = matching.value.filter((s) => s.is_active).map((s) => estimatedAnnualCost(s.daily_usage, s.price, workDays.value))
  const known = each.filter((c): c is number => c != null)
  return { total: known.reduce((t, c) => t + c, 0), counted: known.length, missing: each.length - known.length }
})

// ---- Min, max and daily usage: one box each, saved on its own ------------------------------
type BoxField = 'min_qty' | 'max_qty' | 'daily_usage'
const BOX_FIELDS: BoxField[] = ['min_qty', 'max_qty', 'daily_usage']
const FIELD_LABEL: Record<BoxField, string> = { min_qty: 'Min', max_qty: 'Max', daily_usage: 'Used a day' }
const boxKey = (id: string, field: BoxField) => `${id}|${field}`
const split = (key: string) => key.split('|') as [string, BoxField]
const byId = (id: string) => supplies.value.find((s) => s.id === id)
// The store outlives this view, so a save still out when it closes is finished, not lost.
const boxes = useBoxSave<number | null>({
  namespace: 'supplies',
  label: (key) => `${FIELD_LABEL[split(key)[1]].toLowerCase()} for ${byId(split(key)[0])?.name ?? 'a supply'}`,
  save: async (key, value) => {
    const [id, field] = split(key)
    const updated = await $fetch<Supply>(`/api/supplies/${id}`, { method: 'PUT', body: { [field]: value } })
    const i = supplies.value.findIndex((s) => s.id === id)
    if (i >= 0) supplies.value[i] = updated
    // A min refused because it was over the old max is fine under the new one, and the other way round.
    const other = field === 'min_qty' ? 'max_qty' : field === 'max_qty' ? 'min_qty' : null
    const waiting = other && boxKey(id, other)
    if (waiting && boxes.stateOf(waiting) === 'error' && !whyNot(updated, other, boxes.draftOf(waiting) ?? null, value)) boxes.commit(waiting)
  },
})
// Every active supply's boxes hold the server's values (never over one mid-edit).
watch(supplies, (list) => {
  for (const s of list) if (s.is_active) for (const f of BOX_FIELDS) boxes.init(boxKey(s.id, f), s[f])
}, { immediate: true, flush: 'sync' })
/** Why a box can't take this value. `partner` is the other end of min–max when it has only just been saved. */
const whyNot = (s: Supply, field: BoxField, value: number | null, partner?: number | null): string | null => {
  if (field === 'daily_usage') return null
  if (value == null) return field === 'min_qty' ? 'Enter a min' : 'Enter a max'
  const min = field === 'min_qty' ? value : partner ?? boxes.savedOf(boxKey(s.id, 'min_qty')) ?? s.min_qty
  const max = field === 'max_qty' ? value : partner ?? boxes.savedOf(boxKey(s.id, 'max_qty')) ?? s.max_qty
  if (min <= max) return null
  return field === 'min_qty' ? `Can't be more than the max (${qtyText(max)})` : `Can't be less than the min (${qtyText(min)})`
}

// ---- Add, edit, reactivate -------------------------------------------------------------------
const editing = ref<{ supply: Supply | null } | null>(null)
const opening = ref('')
/** Open the window with what's saved: a box still saving finishes first, or its old value would be copied in. */
const edit = async (id: string) => {
  const keys = BOX_FIELDS.map((f) => boxKey(id, f))
  opening.value = id
  while (keys.some((k) => boxes.stateOf(k) === 'saving')) await new Promise((r) => setTimeout(r, 50))
  opening.value = ''
  const supply = byId(id)
  if (supply) editing.value = { supply }
}
const onSaved = async (fields: string[]) => {
  const id = editing.value?.supply?.id
  editing.value = null
  // What the window saved wins over the same box left failed or refused in the row.
  if (id) for (const f of BOX_FIELDS) if (fields.includes(f)) boxes.undo(boxKey(id, f))
  await load()
}
const reactivating = reactive(new Set<string>())
const reactivate = async (s: Supply) => {
  reactivating.add(s.id)
  try {
    await $fetch(`/api/supplies/${s.id}`, { method: 'PUT', body: { is_active: true } })
    toast.success(`Reactivated ${s.name}.`)
    await load()
  } catch (err: any) {
    toast.error(`Couldn't reactivate ${s.name}: ${errorText(err, 'no connection')}`)
  } finally {
    reactivating.delete(s.id)
  }
}

// ---- Download --------------------------------------------------------------------------------
// Every supply, inactive ones too, whatever the filters show, with its vendor's details on
// the same row. Numbers go out plain (1800, 0.4125) for Excel to calculate with.
const download = () => {
  const vendorById = new Map(vendors.value.map((v) => [v.id, v]))
  const yesNo = (b: boolean) => (b ? 'Yes' : 'No')
  const lines = [...supplies.value]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => {
      const v = vendorById.get(s.vendor_id)
      const yearly = estimatedAnnualCost(s.daily_usage, s.price, workDays.value)
      return [
        s.name, s.description, s.category, yesNo(s.is_active),
        s.vendor_name, s.vendor_part_number, s.sap_part_number, s.uom,
        s.min_qty, s.max_qty, yesNo(s.own_min_max), s.daily_usage, s.order_unit === 'uom' ? s.uom : s.order_unit, s.order_unit === 'uom' ? 1 : s.order_unit_size,
        s.moq, s.case_pack, s.pallet_cases, s.price,
        yearly == null ? null : Math.round(yearly * 100) / 100,
        v?.lead_time_days, v?.order_method, v?.contact_name, v?.contact_phone, v?.contact_email, v?.website,
        v?.account_number, v?.notes, v ? yesNo(v.is_active) : '',
        toLocalISO(new Date(s.updated_at)),
      ]
    })
  const site = (props.siteName ?? 'site').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site'
  downloadCsv(`supplies-${site}-${toLocalISO(new Date())}.csv`, [
    'Supply', 'Description', 'Category', 'Active',
    'Vendor', 'Vendor part #', 'SAP part #', 'UofM',
    'Min', 'Max', 'Keep our own min and max', 'Daily usage', 'Sold by', 'UofM per sold-by unit', 'MoQ (in sold-by unit)', 'UofM per case', 'Cases per pallet', 'Price (per UofM)',
    `Est. annual cost (usage × ${workingDaysPerYear(workDays.value)} days × price)`,
    'Vendor order to delivery (working days)', 'Vendor how to order', 'Vendor contact', 'Vendor phone', 'Vendor email', 'Vendor website',
    'Vendor account #', 'Vendor notes', 'Vendor active',
    'Last updated',
  ], lines)
}
</script>
