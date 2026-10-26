<!--
  Supplies → Change log (docs/SUPPLIES.md; migration 034): everything done in Supplies
  Management at this site, newest first, with who did it and when. Supervisors and
  Super Admins only (the page hides the tab from the coordinator; GET /api/supply-log
  refuses them). Read-only — nothing here can be edited or removed. Styled like the rest
  of the app's change log (components/audit/ChangeLogModal.vue).
-->
<template>
  <section class="rounded-lg bg-white p-6 shadow" aria-labelledby="supply-log-title">
    <div class="mb-3 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="supply-log-title" class="text-lg font-semibold text-gray-900">Change log</h2>
        <p class="mt-1 text-sm text-gray-500">Everything done in Supplies Management at this site. Read-only — nothing here can be edited or removed.</p>
      </div>
      <button type="button" :disabled="loading" class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50" @click="load()">Refresh</button>
    </div>

    <div class="mb-3 flex flex-wrap items-center gap-2">
      <div class="inline-flex flex-wrap overflow-hidden rounded-md border border-gray-300" role="group" aria-label="Show">
        <button
          v-for="a in AREAS"
          :key="a.key"
          type="button"
          :aria-pressed="area === a.key"
          class="border-r border-gray-200 px-3 py-1.5 text-xs font-medium last:border-r-0"
          :class="area === a.key ? 'bg-blue-50 text-blue-700' : 'bg-white text-gray-600 hover:bg-gray-50'"
          @click="area = a.key"
        >{{ a.label }}</button>
      </div>
      <span v-if="total" class="ml-auto text-xs tabular-nums text-gray-500">
        {{ offset + 1 }}–{{ Math.min(offset + entries.length, total) }} of {{ total }}
      </span>
    </div>

    <div v-if="error" role="alert" class="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      {{ error }} <button type="button" class="ml-2 font-medium underline" @click="load()">Retry</button>
    </div>
    <div v-else-if="loading && !entries.length" class="py-10 text-center text-sm text-gray-500">Loading…</div>
    <div v-else-if="!entries.length" class="rounded-lg border border-gray-200 py-10 text-center text-sm text-gray-500">
      Nothing recorded{{ area ? ' here' : '' }} yet.
    </div>

    <ul v-else class="divide-y divide-gray-100 rounded-lg border border-gray-200" :class="loading ? 'opacity-60' : ''">
      <li v-for="e in entries" :key="e.id" class="flex items-start gap-3 px-3 py-2.5">
        <span class="mt-0.5 w-20 flex-none rounded-full px-2 py-0.5 text-center text-[11px] font-semibold" :class="ACTIONS[e.action]?.cls ?? 'bg-gray-100 text-gray-700'">
          {{ ACTIONS[e.action]?.label ?? e.action }}
        </span>
        <div class="min-w-0 flex-1">
          <p class="break-words text-sm text-gray-900">{{ e.summary }}</p>
          <p class="mt-0.5 text-xs text-gray-500">
            <b class="text-gray-700">{{ e.actor_name }}</b> · {{ when(e.created_at) }}
            <span class="text-gray-400"> · {{ AREAS.find((a) => a.key === e.area)?.label ?? e.area }}</span>
          </p>
        </div>
      </li>
    </ul>

    <div v-if="total > LIMIT" class="mt-3 flex items-center justify-between border-t border-gray-100 pt-3 text-xs">
      <button
        type="button"
        :disabled="offset === 0 || loading"
        class="rounded-md border border-gray-300 px-3 py-1.5 text-gray-700 hover:bg-gray-50 disabled:opacity-40"
        @click="offset = Math.max(0, offset - LIMIT)"
      >← Newer</button>
      <span class="tabular-nums text-gray-500">Page {{ Math.floor(offset / LIMIT) + 1 }} of {{ Math.ceil(total / LIMIT) }}</span>
      <button
        type="button"
        :disabled="offset + LIMIT >= total || loading"
        class="rounded-md border border-gray-300 px-3 py-1.5 text-gray-700 hover:bg-gray-50 disabled:opacity-40"
        @click="offset = offset + LIMIT"
      >Older →</button>
    </div>
  </section>
</template>

<script setup lang="ts">
interface Entry { id: string; actor_name: string; area: string; action: string; summary: string; created_at: string }

const AREAS = [
  { key: '', label: 'All' },
  { key: 'count', label: 'Counts' },
  { key: 'order', label: 'Orders' },
  { key: 'request', label: 'Requests' },
  { key: 'supply', label: 'Supplies' },
  { key: 'vendor', label: 'Vendors' },
  { key: 'settings', label: 'Settings' },
]
const ACTIONS: Record<string, { label: string; cls: string }> = {
  add: { label: 'Added', cls: 'bg-green-100 text-green-800' },
  edit: { label: 'Changed', cls: 'bg-blue-100 text-blue-800' },
  delete: { label: 'Deleted', cls: 'bg-red-100 text-red-800' },
  complete: { label: 'Completed', cls: 'bg-emerald-100 text-emerald-800' },
  receive: { label: 'Received', cls: 'bg-teal-100 text-teal-800' },
  close: { label: 'Closed', cls: 'bg-gray-200 text-gray-800' },
  order: { label: 'Ordered', cls: 'bg-violet-100 text-violet-800' },
  decline: { label: 'Declined', cls: 'bg-gray-200 text-gray-800' },
}
const LIMIT = 25

const area = ref('')
const offset = ref(0)
const entries = ref<Entry[]>([])
const total = ref(0)
const loading = ref(false)
const error = ref('')

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    const params: Record<string, string | number> = { limit: LIMIT, offset: offset.value }
    if (area.value) params.area = area.value
    const data = await $fetch<{ entries: Entry[]; total: number }>('/api/supply-log', { params })
    entries.value = data.entries
    total.value = data.total
  } catch (err: any) {
    if (err?.statusCode === 401) return
    error.value = err?.data?.message || err?.message || "Couldn't load the change log."
  } finally {
    loading.value = false
  }
}
watch(area, () => {
  if (offset.value) offset.value = 0
  else load()
})
watch(offset, load)
onMounted(load)
defineExpose({ load })

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
</script>
