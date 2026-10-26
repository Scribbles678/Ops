<!--
  "Request a purchase" (docs/SUPPLIES.md phase 6; the approved request form): what's
  needed, a link to the product, quantity, optional price each, needed-by date, who it's
  for (044 — the requester's name to start) and what it's for. Goes to the site's Supplies Coordinator. Opened from the Supplies page header
  (Supervisors) and the Purchase requests page (Team Leads). POST /api/supply-requests.
-->
<template>
  <UiModal title="Request a purchase" size="lg" :busy="busy" @close="emit('close')">
    <p class="-mt-1 text-[13px] text-gray-600">
      Goes to {{ coordinators.length ? `${coordinators.join(' and ')}, the supplies coordinator${coordinators.length === 1 ? '' : 's'}` : "the site's supplies coordinator" }}.
    </p>
    <form id="request-form" class="mt-4 flex flex-col gap-3.5" @submit.prevent="submit">
      <label class="flex flex-col gap-1 text-[13px] font-medium text-gray-700">What do you need?
        <input v-model="f.item" type="text" maxlength="200" data-autofocus class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" />
      </label>
      <label class="flex flex-col gap-1 text-[13px] font-medium text-gray-700"><span>Link to the product <span class="font-normal text-gray-500">(optional)</span></span>
        <input v-model="f.link" type="url" maxlength="1000" placeholder="https://" class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" />
        <span class="text-xs font-normal text-gray-600">Paste the page you'd buy it from, so the coordinator orders the exact item.</span>
      </label>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label class="flex flex-col gap-1 text-[13px] font-medium text-gray-700">Quantity
          <input v-model="f.quantity" type="number" min="0" step="any" inputmode="decimal" class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" />
        </label>
        <label class="flex flex-col gap-1 text-[13px] font-medium text-gray-700"><span>Price each <span class="font-normal text-gray-500">(optional)</span></span>
          <span class="flex items-center gap-1"><span class="text-gray-500">$</span><input v-model="f.price_each" type="number" min="0" step="any" inputmode="decimal" class="w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" /></span>
        </label>
        <label class="flex flex-col gap-1 text-[13px] font-medium text-gray-700">Needed by
          <input v-model="f.need_by" type="date" :min="today" class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" />
        </label>
      </div>
      <label class="flex flex-col gap-1 text-[13px] font-medium text-gray-700">Who is it for?
        <input v-model="f.requested_for" type="text" maxlength="120" class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" />
        <span class="text-xs font-normal text-gray-600">The coordinator hands it to them when it comes in.</span>
      </label>
      <label class="flex flex-col gap-1 text-[13px] font-medium text-gray-700">What's it for?
        <textarea v-model="f.reason" rows="3" maxlength="1000" class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" />
      </label>
      <p class="rounded-md bg-gray-50 px-3 py-2 text-[13px] text-gray-700">
        Requested by <span class="font-semibold">{{ user?.full_name || user?.email }}</span> · {{ roleLabel(roleOf(user)) }}<template v-if="team"> · {{ team }}</template>
      </p>
      <p v-if="error" role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" :disabled="busy" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="emit('close')">Cancel</button>
      <button
        type="submit"
        form="request-form"
        :disabled="busy || !f.item.trim() || !f.reason.trim() || !f.requested_for.trim() || !f.need_by || !(Number(f.quantity) > 0)"
        class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
      >{{ busy ? 'Sending…' : 'Send request' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { PurchaseRequest } from '~/composables/useSupplyData'
import { roleOf, roleLabel } from '~/utils/roles'
import { toLocalISO } from '~/utils/localDate'

const props = withDefaults(defineProps<{ coordinators?: string[]; team?: string | null }>(), { coordinators: () => [], team: null })
const emit = defineEmits<{ close: []; sent: [PurchaseRequest] }>()
const { user } = useAuth()
const toast = useToast()

const today = toLocalISO(new Date())
// Who it's for starts as the requester — change it when it's for someone else.
const f = reactive({
  item: '', link: '', quantity: 1 as number | string, price_each: '' as number | string, need_by: '', reason: '',
  requested_for: user.value?.full_name || '',
})
const busy = ref(false)
const error = ref('')
const numOrNull = (v: number | string) => (v === '' || v === null ? null : Number(v))

// Who it goes to and the team, when the opener didn't pass them.
const coordinators = ref<string[]>(props.coordinators)
const team = ref<string | null>(props.team)
onMounted(async () => {
  if (props.coordinators.length && props.team) return
  try {
    const r = await $fetch<{ team: string | null; coordinators: string[] }>('/api/supply-requests/mine')
    coordinators.value = r.coordinators
    team.value = r.team
  } catch { /* the form still works; the line just says "the site's coordinator" */ }
})

const submit = async () => {
  busy.value = true
  error.value = ''
  try {
    const saved = await $fetch<PurchaseRequest>('/api/supply-requests', {
      method: 'POST',
      body: {
        item: f.item, link: f.link, quantity: numOrNull(f.quantity), price_each: numOrNull(f.price_each), need_by: f.need_by,
        reason: f.reason, requested_for: f.requested_for,
      },
    })
    toast.success(`Request sent: ${saved.item}.`)
    emit('sent', saved)
    emit('close')
  } catch (err: any) {
    error.value = err?.data?.message || err?.message || 'The request was not sent.'
  } finally {
    busy.value = false
  }
}
</script>
