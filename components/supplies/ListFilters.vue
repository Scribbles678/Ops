<!--
  The find box and filters above Stock and Setup. The filters stay behind one button; the
  ones in use are said in words under it, with a way to clear them. The slot takes the
  view's own buttons, on a line of their own on a phone.
-->
<template>
  <div class="mb-3">
    <div class="flex flex-wrap items-center gap-2">
      <div class="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-0">
        <input
          :value="filters.find"
          type="search"
          class="field min-w-0 flex-1 sm:max-w-sm"
          :placeholder="status ? 'Find a supply' : 'Find by name or part number'"
          aria-label="Find a supply"
          @input="set({ find: ($event.target as HTMLInputElement).value })"
        />
        <button type="button" class="btn-line shrink-0" :aria-expanded="open" @click="open = !open">Filters</button>
        <UiHelpButton v-if="help" title="How stock is worked out" :how="help" />
      </div>
      <slot />
    </div>

    <div v-if="open" class="panel mt-2 grid gap-3 p-4 sm:grid-cols-3">
      <div>
        <label for="supplies-by-vendor" class="field-label">Vendor</label>
        <select id="supplies-by-vendor" class="field" :value="filters.vendor" @change="set({ vendor: picked($event) })">
          <option value="">All vendors</option>
          <option v-for="v in vendors" :key="v.id" :value="v.id">{{ v.name }}</option>
        </select>
      </div>
      <template v-if="status">
        <div>
          <label for="supplies-by-status" class="field-label">Status</label>
          <select id="supplies-by-status" class="field" :value="filters.status" @change="set({ status: picked($event) })">
            <option value="">Any status</option>
            <option v-for="(label, key) in STATUS_WORDS" :key="key" :value="key">{{ label }}</option>
          </select>
        </div>
        <div>
          <label for="supplies-sort" class="field-label">Sort by</label>
          <select id="supplies-sort" class="field" :value="filters.sort" @change="set({ sort: picked($event) as ListFilters['sort'] })">
            <option value="runs_out">Lowest stock first</option>
            <option v-for="(label, key) in SORT_WORDS" :key="key" :value="key">{{ label }}</option>
          </select>
        </div>
      </template>
      <div v-else>
        <label for="supplies-by-category" class="field-label">Category</label>
        <select id="supplies-by-category" class="field" :value="filters.category" @change="set({ category: picked($event) })">
          <option value="">All categories</option>
          <option v-for="c in categories" :key="c" :value="c">{{ c }}</option>
        </select>
      </div>
    </div>

    <p v-if="inUse.length || filters.find.trim()" class="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-gray-700" role="status">
      <span>{{ matching.toLocaleString('en-US') }} of {{ countText(total, 'supply', 'supplies') }}<template v-if="inUse.length">: {{ inUse.join(', ') }}</template></span>
      <button v-if="inUse.length" type="button" class="link" @click="set({ vendor: '', status: '', category: '', sort: 'runs_out', lowMin: false })">Clear filters</button>
    </p>
  </div>
</template>

<script lang="ts">
/** What Stock and Setup are narrowed to; both share it, so a supply found in one is still found in the other. */
export interface ListFilters {
  find: string
  /** A vendor's id. */
  vendor: string
  /** Stock: a SupplyStatus, or 'attention' for every NEEDS_ATTENTION one. */
  status: string
  /** Setup. */
  category: string
  /** Setup: only the supplies whose min is too low. */
  lowMin?: boolean
  /** Stock. */
  sort: 'urgent' | 'runs_out' | 'name'
}
const STATUS_WORDS: Record<string, string> = {
  attention: 'Needs attention',
  critical: 'Out, or out before more can arrive',
  order_now: 'Order now',
  on_order: 'On the way',
  order_soon: 'Reaches min within a week',
  ok: 'OK',
  unknown: 'Not counted, or no daily usage',
}
const SORT_WORDS: Record<string, string> = { urgent: 'To order first', name: 'By name' }
</script>

<script setup lang="ts">
import type { HelpLine } from '~/utils/siteMetricsHelp'
import { countText } from '~/utils/supplyFormat'

const props = withDefaults(defineProps<{
  vendors: { id: string; name: string }[]
  /** Stock filters by status and sorts; Setup filters by category. */
  status?: boolean
  categories?: string[]
  matching: number
  total: number
  /** What the list's numbers mean, behind the ⓘ. */
  help?: HelpLine[]
}>(), { status: false, categories: () => [], help: undefined })
const filters = defineModel<ListFilters>({ required: true })
const set = (patch: Partial<ListFilters>) => { filters.value = { ...filters.value, ...patch } }
const picked = (e: Event) => (e.target as HTMLSelectElement).value

const open = ref(false)
const inUse = computed(() => {
  const f = filters.value
  return [
    props.vendors.find((v) => v.id === f.vendor)?.name,
    props.status ? STATUS_WORDS[f.status] : f.category,
    !props.status && f.lowMin && 'min too low',
    props.status && SORT_WORDS[f.sort]?.toLowerCase(),
  ].filter((w): w is string => !!w)
})
</script>
