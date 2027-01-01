<!--
  Change log — the read-only audit view. One component, three windows: the PTO
  calendar opens it for request changes across the team; the Employee Overview
  opens it for every kind of change to one person; Settings → Users opens it for
  password resets and changes (entity 'account'). Supervisor and above only
  (the endpoint refuses anyone else).
-->
<template>
  <UiModal :title="title" size="xl" @close="emit('close')">
    <p class="mb-3 text-sm text-gray-700">{{ subtitle }}</p>
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <UiSegments v-model="action" label="Which changes" :options="ACTION_FILTERS" />
      <span v-if="total" class="text-sm text-gray-600 tabular-nums">{{ offset + 1 }}–{{ Math.min(offset + entries.length, total) }} of {{ total }}</span>
    </div>

    <UiLoadState v-if="error || (loading && !entries.length)" :state="error ? 'error' : 'loading'" :message="error" @retry="load" />
    <p v-else-if="!entries.length" class="panel py-10 text-center text-sm text-gray-600">No changes{{ action ? ' of that kind' : ' yet' }}.</p>
    <ul v-else class="panel divide-y divide-gray-200" :class="loading ? 'opacity-60' : ''">
      <li v-for="e in entries" :key="e.id" class="flex items-start gap-3 px-3 py-2.5">
        <UiBadge :tone="tone(e.action)">{{ actionLabel(e.action) }}</UiBadge>
        <div class="min-w-0 flex-1">
          <p class="break-words text-sm text-gray-900">{{ e.summary }}</p>
          <p class="text-[13px] text-gray-600"><b class="font-semibold text-gray-700">{{ e.actor_name }}</b> · {{ when(e.created_at) }} · {{ entityLabel(e.entity_type) }}</p>
        </div>
      </li>
    </ul>

    <template #footer>
      <div v-if="total > limit" class="mr-auto flex flex-wrap items-center gap-2">
        <button type="button" class="btn-line" :disabled="offset === 0" @click="offset = Math.max(0, offset - limit)">← Newer</button>
        <button type="button" class="btn-line" :disabled="offset + limit >= total" @click="offset = offset + limit">Older →</button>
      </div>
      <button type="button" class="btn-line" @click="emit('close')">Close</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { BadgeTone } from '~/components/ui/Badge.vue'

const props = defineProps<{
  title: string
  subtitle: string
  /** Restrict to these kinds of record; omit for every kind. */
  entity?: string[]
  /** Restrict to one person. */
  employeeId?: string | null
}>()
const emit = defineEmits<{ close: [] }>()

const ACTION_FILTERS = [
  { key: '', label: 'All' },
  { key: 'approve', label: 'Approved' },
  { key: 'reject', label: 'Rejected' },
  { key: 'delete', label: 'Deleted' },
  { key: 'add', label: 'Added' },
  { key: 'edit', label: 'Edited' },
]
const action = ref('')
const limit = 15
const offset = ref(0)
const entries = ref<any[]>([])
const total = ref(0)
const loading = ref(false)
const error = ref('')

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    const params: Record<string, string | number> = { limit, offset: offset.value }
    if (props.entity?.length) params.entity = props.entity.join(',')
    if (props.employeeId) params.employee_id = props.employeeId
    if (action.value) params.action = action.value
    const data = await $fetch<{ entries: any[]; total: number }>('/api/audit-log', { params })
    entries.value = data.entries
    total.value = data.total
  } catch (e: any) {
    error.value = e.data?.message || e.message || 'Could not load the change log'
  } finally {
    loading.value = false
  }
}
watch(action, () => { offset.value = 0; load() })
watch(offset, load)
onMounted(load)

const actionLabel = (a: string) => ACTION_FILTERS.find((x) => x.key === a)?.label ?? a
const tone = (a: string): BadgeTone => (a === 'approve' || a === 'add' ? 'good' : a === 'reject' || a === 'delete' ? 'bad' : 'info')
const ENTITY_LABELS: Record<string, string> = {
  request: 'request',
  pto_day: 'time off',
  attendance_point: 'attendance point',
  performance_note: 'note',
  performance_error: 'error log',
  account: 'account',
  leave: 'leave of absence',
  attendance_mark: 'attendance',
}
const entityLabel = (t: string) => ENTITY_LABELS[t] ?? t
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
</script>
