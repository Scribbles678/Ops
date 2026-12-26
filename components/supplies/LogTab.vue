<!--
  The Supplies change log (docs/SUPPLIES.md), a view of the Reports tab: everything done in
  Supplies at this site, newest first, by day, with who did it. Supervisors and up. Read-only:
  nothing here can be edited or removed. GET /api/supply-log.
-->
<template>
  <div>
    <label class="mb-3 flex items-center gap-2 text-sm text-gray-700">
      Show
      <select v-model="area" class="field w-44">
        <option v-for="a in AREAS" :key="a.key" :value="a.key">{{ a.label }}</option>
      </select>
    </label>

    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <template v-if="state === 'ready'">
      <p v-if="!entries.length" class="panel px-4 py-10 text-center text-sm text-gray-600">Nothing recorded{{ area ? ' here' : '' }} yet.</p>
      <div v-else class="panel overflow-hidden">
        <section v-for="d in days" :key="d.day">
          <h2 class="bg-gray-50 px-4 py-2 text-sm font-semibold text-gray-900">{{ d.day }}</h2>
          <ul class="divide-y divide-gray-200 border-b border-gray-200">
            <li v-for="e in d.entries" :key="e.id" class="px-4 py-2.5">
              <p class="break-words text-sm text-gray-900">{{ e.summary }}</p>
              <p class="mt-0.5 text-[13px] text-gray-600">{{ e.actor_name }}, {{ timeOf(e.created_at) }}</p>
            </li>
          </ul>
        </section>
      </div>
      <p v-if="moreError" role="alert" class="form-error mt-3">{{ moreError }}</p>
      <div v-if="entries.length < total" class="mt-3 flex items-center gap-3 text-sm text-gray-600">
        <button type="button" class="btn-line" :aria-busy="loadingMore" @click="more">{{ loadingMore ? 'Loading…' : 'Show more' }}</button>
        {{ entries.length.toLocaleString('en-US') }} of {{ total.toLocaleString('en-US') }}
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { errorText } from '~/utils/supplyFormat'

interface Entry { id: string; actor_name: string; area: string; action: string; summary: string; created_at: string }

const AREAS = [
  { key: '', label: 'Everything' },
  { key: 'count', label: 'Counts' },
  { key: 'order', label: 'Orders' },
  { key: 'request', label: 'Requests' },
  { key: 'supply', label: 'Supplies' },
  { key: 'vendor', label: 'Vendors' },
  { key: 'settings', label: 'Settings' },
]
/** One page, and the most the server gives at once. */
const PAGE = 25
const MOST = 100

const area = ref('')
const entries = ref<Entry[]>([])
const total = ref(0)
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const loadingMore = ref(false)
const moreError = ref('')
/** Goes up with every read of the list, so a late reply for another filter is dropped. */
let ticket = 0
const read = (limit: number, offset: number) =>
  $fetch<{ entries: Entry[]; total: number }>('/api/supply-log', { params: { limit, offset, ...(area.value ? { area: area.value } : {}) } })
/** `more` after `first`, each entry once: the log only ever grows at the top. */
const joined = (first: Entry[], more: Entry[]) => {
  const have = new Set(first.map((e) => e.id))
  return [...first, ...more.filter((e) => !have.has(e.id))]
}

/** The newest entries; what "Show more" already brought stays under them. */
const load = async () => {
  const mine = ++ticket
  loadingMore.value = false
  moreError.value = ''
  if (state.value === 'error') state.value = 'loading'
  try {
    const got = await read(Math.min(MOST, Math.max(PAGE, entries.value.length)), 0)
    if (mine !== ticket) return
    const all = joined(got.entries, entries.value)
    // No overlap: more happened than one read holds, so the old ones don't follow on.
    entries.value = all.length < got.entries.length + entries.value.length ? all : got.entries
    total.value = got.total
    state.value = 'ready'
  } catch (err: any) {
    // A refresh that failed leaves the list as it was.
    if (mine !== ticket || err?.statusCode === 401 || state.value === 'ready') return
    loadError.value = errorText(err, "Couldn't load the change log.")
    state.value = 'error'
  }
}
onMounted(load)
watch(area, () => {
  entries.value = []
  state.value = 'loading'
  load()
})
defineExpose({ load })

const more = async () => {
  if (loadingMore.value) return
  const mine = ticket
  loadingMore.value = true
  moreError.value = ''
  try {
    const got = await read(PAGE, entries.value.length)
    if (mine !== ticket) return
    entries.value = joined(entries.value, got.entries)
    total.value = got.total
  } catch (err: any) {
    if (mine === ticket) moreError.value = errorText(err, "Couldn't load more.")
  } finally {
    if (mine === ticket) loadingMore.value = false
  }
}

const thisYear = new Date().getFullYear()
const dayOf = (iso: string) => {
  const d = new Date(iso)
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(d.getFullYear() === thisYear ? {} : { year: 'numeric' }) })
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const days = computed(() => {
  const out: { day: string; entries: Entry[] }[] = []
  for (const e of entries.value) {
    const day = dayOf(e.created_at)
    if (out.at(-1)?.day !== day) out.push({ day, entries: [] })
    out.at(-1)!.entries.push(e)
  }
  return out
})
</script>
