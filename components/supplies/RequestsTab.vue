<!--
  Supplies → Purchase requests (docs/SUPPLIES.md phase 6; the approved requests list).
  Open requests by needed-by date, with Mark ordered / Mark received / Decline, and those
  closed in the last 30 days. The coordinator works them; supervisors can cover. Each
  step is logged. GET /api/supply-requests; POST …/:id/order | receive | decline.
-->
<template>
  <section class="space-y-5" aria-labelledby="requests-tab-title">
    <div class="rounded-lg bg-white p-6 shadow">
      <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="requests-tab-title" class="text-lg font-semibold text-gray-900">Purchase requests</h2>
          <p class="mt-1 text-sm text-gray-500">From supervisors and team leads. Requests show on the calendar on their needed-by date until they're received.</p>
        </div>
        <button v-if="canRequest" type="button" class="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700" @click="formOpen = true">Request a purchase</button>
      </div>

      <div v-if="state === 'loading'" class="py-8 text-center text-gray-500">Loading requests…</div>
      <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
        <p class="text-red-700">Couldn't load the requests: {{ loadError }}</p>
        <button type="button" class="mt-2 font-medium text-red-700 underline" @click="load()">Retry</button>
      </div>
      <template v-else>
        <h3 class="mb-2 text-base font-semibold text-gray-900">Open</h3>
        <p v-if="!list.open.length" class="rounded-md border border-gray-200 py-6 text-center text-sm text-gray-500">No open requests.</p>
        <div v-else class="relative overflow-x-auto rounded-lg border border-gray-200">
          <table class="w-full min-w-[63rem] text-[13px]">
            <thead class="bg-gray-50 text-left text-gray-600">
              <tr>
                <th scope="col" class="px-3.5 py-2.5 font-medium">Item</th>
                <th scope="col" class="px-3.5 py-2.5 text-right font-medium">Qty</th>
                <th scope="col" class="px-3.5 py-2.5 font-medium">Needed by</th>
                <th scope="col" class="px-3.5 py-2.5 font-medium">For</th>
                <th scope="col" class="px-3.5 py-2.5 font-medium">Asked by</th>
                <th scope="col" class="px-3.5 py-2.5 font-medium">Status</th>
                <th scope="col" class="px-3.5 py-2.5"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody class="text-gray-700">
              <tr v-for="r in list.open" :key="r.id" class="border-t border-gray-100 align-top">
                <td class="px-3.5 py-3">
                  <span class="font-semibold text-gray-900">{{ r.item }}</span>
                  <span class="mt-0.5 block max-w-sm text-xs text-gray-600">{{ r.reason }}</span>
                  <a v-if="r.link" :href="r.link" target="_blank" rel="noopener noreferrer" class="mt-0.5 inline-block text-xs text-blue-600 hover:text-blue-800">Product page ↗</a>
                  <span v-if="r.price_each != null" class="block text-xs text-gray-600">{{ money(r.price_each) }} each</span>
                </td>
                <td class="px-3.5 py-3 text-right">{{ qtyText(r.quantity) }}</td>
                <td class="whitespace-nowrap px-3.5 py-3">{{ dayLabel(r.need_by) }}<span class="block text-xs" :class="needByCls(r)">{{ needByText(r) }}</span></td>
                <td class="px-3.5 py-3 font-medium text-gray-900">{{ r.requested_for || '—' }}</td>
                <td class="px-3.5 py-3">{{ r.requested_by_name }}<span class="block text-xs text-gray-600">{{ r.team_name ? `${r.team_name} · ` : '' }}{{ dayLabel(r.asked_on) }}</span></td>
                <td class="px-3.5 py-3">
                  <span class="whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="r.status === 'ordered' ? 'bg-violet-100 text-violet-800' : 'bg-blue-100 text-blue-800'">
                    {{ r.status === 'ordered' ? `Ordered ${shortDay(r.ordered_on!)}` : 'Submitted' }}
                  </span>
                  <span class="mt-1 block text-xs text-gray-600">{{ r.status === 'ordered' ? (r.expected_on ? `Due ${dayLabel(r.expected_on)}` : 'No due date yet') : `Waiting ${waiting(r)}` }}</span>
                </td>
                <td class="whitespace-nowrap px-3.5 py-3 text-right">
                  <button v-if="r.status === 'submitted'" type="button" class="mr-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-[13px] text-gray-700 hover:bg-gray-50" @click="openAction('order', r)">Mark ordered</button>
                  <button v-else type="button" class="mr-1.5 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-[13px] text-gray-700 hover:bg-gray-50" @click="openAction('receive', r)">Mark received</button>
                  <button type="button" class="rounded-md border border-red-300 bg-white px-2.5 py-1.5 text-[13px] text-red-800 hover:bg-red-50" @click="openAction('decline', r)">Decline</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3 class="mb-2 mt-6 text-base font-semibold text-gray-900">Closed in the last 30 days</h3>
        <p v-if="!list.closed.length" class="text-sm text-gray-500">None.</p>
        <div v-else class="overflow-x-auto rounded-lg border border-gray-200">
          <table class="w-full min-w-[50rem] text-[13px]">
            <tbody class="text-gray-700">
              <tr v-for="r in list.closed" :key="r.id" class="border-t border-gray-100 first:border-t-0">
                <td class="w-[30%] px-3.5 py-3 font-semibold text-gray-900">{{ r.item }}</td>
                <td class="w-[6%] px-3.5 py-3 text-right">{{ qtyText(r.quantity) }}</td>
                <td class="px-3.5 py-3"><template v-if="r.requested_for">For <span class="font-medium text-gray-900">{{ r.requested_for }}</span> · </template>{{ r.requested_by_name }} · asked {{ dayLabel(r.asked_on) }}</td>
                <td class="px-3.5 py-3">
                  <span class="whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="r.status === 'received' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'">
                    {{ r.status === 'received' ? `Received ${shortDay(r.received_on!)}` : `Declined ${shortDay(r.declined_on!)}` }}
                  </span>
                </td>
                <td class="px-3.5 py-3 text-gray-600">{{ r.status === 'received' ? askToArrival(r) : `"${r.decline_reason}"` }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>

    <SuppliesRequestFormWindow v-if="formOpen" @close="formOpen = false" @sent="afterChange" />

    <!-- Mark ordered / received / decline -->
    <UiModal v-if="action" :title="actionTitle" :busy="busy" @close="action = null">
      <form id="request-action" class="space-y-3" @submit.prevent="submitAction">
        <p class="text-sm text-gray-700"><span class="font-semibold">{{ action.r.item }}</span> × {{ qtyText(action.r.quantity) }} · asked by {{ action.r.requested_by_name }}</p>
        <p v-if="action.kind === 'receive' && action.r.requested_for" class="rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
          It's for <span class="font-semibold">{{ action.r.requested_for }}</span> — hand it to them.
        </p>
        <template v-if="action.kind === 'order'">
          <label class="flex flex-col gap-1 text-sm font-medium text-gray-700">Ordered on
            <input v-model="action.date" type="date" :max="today" class="max-w-xs rounded-md border border-gray-300 px-3 py-2" />
          </label>
          <label class="flex flex-col gap-1 text-sm font-medium text-gray-700"><span>Due <span class="font-normal text-gray-500">(when the seller says it'll arrive, if known)</span></span>
            <input v-model="action.due" type="date" :min="action.date" class="max-w-xs rounded-md border border-gray-300 px-3 py-2" />
          </label>
        </template>
        <label v-else-if="action.kind === 'receive'" class="flex flex-col gap-1 text-sm font-medium text-gray-700">Arrived on
          <input v-model="action.date" type="date" :max="today" class="max-w-xs rounded-md border border-gray-300 px-3 py-2" />
        </label>
        <label v-else class="flex flex-col gap-1 text-sm font-medium text-gray-700">Why? <span class="font-normal text-gray-500">The person who asked sees this.</span>
          <textarea v-model="action.reason" rows="2" maxlength="500" placeholder="e.g. Facilities supplies these; ticket opened" class="rounded-md border border-gray-300 px-3 py-2" />
        </label>
        <p v-if="actionError" role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ actionError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="busy" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="action = null">Cancel</button>
        <button
          type="submit"
          form="request-action"
          :disabled="busy || (action.kind === 'decline' && !action.reason.trim())"
          class="rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          :class="action.kind === 'decline' ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'"
        >{{ busy ? 'Saving…' : action.kind === 'order' ? 'Mark ordered' : action.kind === 'receive' ? 'Mark received' : 'Decline' }}</button>
      </template>
    </UiModal>
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type PurchaseRequest } from '~/composables/useSupplyData'
import { dayLabel, daysBetween } from '~/utils/supplyMath'
import { qtyText } from '~/utils/supplyStatus'
import { canLead } from '~/utils/roles'
import { toLocalISO } from '~/utils/localDate'

const { requestsVersion } = useSupplyData()
const { user } = useAuth()
const toast = useToast()
const canRequest = computed(() => canLead(user.value))
const today = toLocalISO(new Date())
const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const shortDay = (iso: string) => dayLabel(iso).replace(/^\w+, /, '')

const list = ref<{ open: PurchaseRequest[]; closed: PurchaseRequest[] }>({ open: [], closed: [] })
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const load = async () => {
  try {
    list.value = await $fetch('/api/supply-requests')
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    loadError.value = err?.data?.message || err?.message || 'unknown error'
    if (state.value !== 'ready') state.value = 'error'
  }
}
onMounted(load)
watch(requestsVersion, load)
defineExpose({ load })

const waiting = (r: PurchaseRequest) => {
  const n = daysBetween(r.asked_on, today)
  return n <= 0 ? 'since today' : `${n} day${n === 1 ? '' : 's'}`
}
const needByText = (r: PurchaseRequest) => {
  const n = daysBetween(today, r.need_by)
  return n < 0 ? `${-n} day${n === -1 ? '' : 's'} ago` : n === 0 ? 'today' : `in ${n} day${n === 1 ? '' : 's'}`
}
const needByCls = (r: PurchaseRequest) => {
  const n = daysBetween(today, r.need_by)
  return n < 0 ? 'font-medium text-red-800' : n <= 5 ? 'font-medium text-orange-800' : 'text-gray-600'
}
const askToArrival = (r: PurchaseRequest) => {
  const n = daysBetween(r.asked_on, r.received_on!)
  return `${n} day${n === 1 ? '' : 's'} from ask to arrival${r.received_on! > r.need_by ? ` — ${daysBetween(r.need_by, r.received_on!)} after it was needed` : ''}`
}

const formOpen = ref(false)
const afterChange = () => {
  requestsVersion.value++
}

const action = ref<{ kind: 'order' | 'receive' | 'decline'; r: PurchaseRequest; date: string; due: string; reason: string } | null>(null)
const actionError = ref('')
const busy = ref(false)
const actionTitle = computed(() => action.value?.kind === 'order' ? 'Mark ordered' : action.value?.kind === 'receive' ? 'Mark received' : 'Decline the request')
const openAction = (kind: 'order' | 'receive' | 'decline', r: PurchaseRequest) => {
  actionError.value = ''
  action.value = { kind, r, date: today, due: '', reason: '' }
}
const submitAction = async () => {
  const a = action.value
  if (!a) return
  busy.value = true
  actionError.value = ''
  try {
    const body = a.kind === 'order' ? { ordered_on: a.date, expected_on: a.due || null } : a.kind === 'receive' ? { received_on: a.date } : { reason: a.reason }
    await $fetch(`/api/supply-requests/${a.r.id}/${a.kind}`, { method: 'POST', body })
    toast.success(a.kind === 'order' ? `Marked ordered: ${a.r.item}.`
      : a.kind === 'receive' ? `Marked received: ${a.r.item}.${a.r.requested_for ? ` It's for ${a.r.requested_for}.` : ''}`
      : `Declined: ${a.r.item}.`)
    action.value = null
    afterChange()
  } catch (err: any) {
    actionError.value = err?.data?.message || err?.message || 'Not saved.'
  } finally {
    busy.value = false
  }
}
</script>
