<!--
  Purchase requests (docs/SUPPLIES.md), the Requests view inside Supplies → Orders: what
  to buy, then what's ordered, each by the day it's needed, late ones in red, with what to do next
  beside it, then those closed in the last 30 days and, when asked for, the older ones. The coordinator works them; supervisors can cover. The
  page header has "Request a purchase". GET /api/supply-requests; POST …/:id/order |
  receive | decline; PUT …/:id (the expected day).
-->
<template>
  <section aria-label="Purchase requests">
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <template v-if="state === 'ready'">
      <p v-if="!list.open.length" class="panel px-4 py-10 text-center text-sm text-gray-600">No open requests.</p>
      <template v-for="g in groups" :key="g.title">
      <h2 class="mb-2 mt-6 text-base font-semibold text-gray-900 first:mt-0">{{ g.title }} <span class="font-normal tabular-nums text-gray-600">{{ g.rows.length }}</span></h2>
      <div class="panel overflow-hidden">
        <table class="table-std">
          <thead><tr><th class="w-[31%]">Item</th><th class="w-[15%]">Needed by</th><th class="w-[14%]">For</th><th class="w-[14%]">Asked by</th><th class="w-[26%]"><span class="sr-only">What to do</span></th></tr></thead>
          <tbody>
            <tr v-for="r in g.rows" :key="r.id">
              <th scope="row" class="fold-main">
                <a v-if="r.link" :href="r.link" target="_blank" rel="noopener noreferrer" class="text-blue-700 hover:underline">{{ r.item }}</a>
                <template v-else>{{ r.item }}</template>
                <span class="font-normal"> ×&nbsp;{{ qtyText(r.quantity) }}</span>
                <span class="sub">{{ r.reason }}</span>
                <span v-if="r.price_each != null" class="sub">{{ unitPrice(r.price_each) }} each</span>
              </th>
              <td class="fold-main" data-label="Needed by">
                {{ dayLabel(r.need_by) }}
                <span class="text-[13px] md:block" :class="needBy(r).cls">{{ needBy(r).text }}</span>
              </td>
              <td class="max-md:basis-full" data-label="For">{{ r.requested_for || '—' }}</td>
              <td class="max-md:basis-full" data-label="Asked by">
                {{ r.requested_by_name }}
                <span class="text-[13px] text-gray-600 md:block">{{ ago(r.asked_on) }}{{ r.team_name ? `, ${r.team_name}` : '' }}</span>
              </td>
              <td class="fold-main">
                <p v-if="r.status === 'ordered'" class="text-[13px] md:text-right">
                  <span class="text-sm" :class="r.expected_on && r.expected_on < today ? 'font-medium text-red-800' : r.expected_on ? 'text-gray-900' : 'text-orange-800'">{{ r.expected_on ? `${r.expected_on < today ? 'Was expected' : 'Expected'} ${dayLabel(r.expected_on)}` : 'No date yet' }}</span>
                  <button v-if="!viewOnly" type="button" class="link ml-2" :aria-label="`${r.expected_on ? 'Change' : 'Add'} the expected date: ${r.item}`" @click="openAction('expected', r)">{{ r.expected_on ? 'Change' : 'Add date' }}</button>
                  <span class="block text-gray-600">ordered {{ dayLabel(r.ordered_on!) }}</span>
                </p>
                <div v-if="!viewOnly" class="mt-2 flex flex-wrap justify-end gap-2">
                  <button type="button" class="btn-line max-md:flex-1" :aria-label="`${r.status === 'ordered' ? 'Mark received' : 'Mark ordered'}: ${r.item}`" @click="openAction(r.status === 'ordered' ? 'receive' : 'order', r)">{{ r.status === 'ordered' ? 'Mark received' : 'Mark ordered' }}</button>
                  <button type="button" class="btn-line max-md:flex-1" :aria-label="`${r.status === 'ordered' ? 'Cancel it' : 'Decline'}: ${r.item}`" @click="openAction('decline', r)">{{ r.status === 'ordered' ? 'Cancel it' : 'Decline' }}</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      </template>

      <template v-if="list.closed.length || list.older">
        <h2 class="mb-2 mt-6 text-base font-semibold text-gray-900">{{ showOlder ? 'Closed' : 'Closed in the last 30 days' }}</h2>
        <p v-if="!list.closed.length" class="text-sm text-gray-600">None.</p>
        <ul v-else class="panel divide-y divide-gray-200">
          <li v-for="r in list.closed.slice(0, limit)" :key="r.id" class="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
            <span class="min-w-0 break-words text-gray-900">
              <span class="font-medium">{{ r.item }}</span> ×&nbsp;{{ qtyText(r.quantity) }}{{ r.requested_for ? `, for ${r.requested_for}` : '' }}
              <span class="block text-[13px] text-gray-600">{{ r.status === 'received' ? askToArrival(r) : r.decline_reason }}</span>
              <span class="block text-[13px] text-gray-600">Asked by {{ r.requested_by_name }} {{ dayLabel(r.asked_on) }}</span>
            </span>
            <span class="shrink-0 text-right"><UiBadge :tone="r.status === 'received' ? 'good' : 'none'">{{ r.status === 'received' ? 'Received' : r.ordered_on ? 'Canceled' : 'Declined' }}</UiBadge><span class="mt-1 block text-[13px] text-gray-600">{{ dayLabel((r.received_on ?? r.declined_on)!) }}</span></span>
          </li>
        </ul>
        <button v-if="list.closed.length > limit" type="button" class="btn-line mt-3" @click="limit = list.closed.length">Show {{ list.closed.length - limit }} more</button>
        <button v-else-if="list.older && !showOlder" type="button" class="btn-line mt-3" :disabled="loadingOlder" @click="loadOlder">{{ loadingOlder ? 'Loading…' : `Show ${list.older} older` }}</button>
      </template>
    </template>

    <UiModal v-if="action" :title="words.title" :busy="busy" @close="action = null">
      <form id="request-action" class="space-y-4" novalidate @submit.prevent="submitAction">
        <p class="text-sm text-gray-900"><span class="font-semibold">{{ action.r.item }}</span> ×&nbsp;{{ qtyText(action.r.quantity) }}, asked for by {{ action.r.requested_by_name }}</p>
        <p v-if="action.kind === 'receive' && action.r.requested_for" class="rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
          It's for <span class="font-semibold">{{ action.r.requested_for }}</span>, hand it to them.
        </p>
        <div v-if="action.kind === 'decline'">
          <label for="request-why" class="field-label">Why? {{ action.r.requested_by_name }} sees this.</label>
          <textarea id="request-why" v-model="action.reason" rows="2" maxlength="500" placeholder="Facilities buys these; ask them" class="field"></textarea>
        </div>
        <div v-else-if="action.kind !== 'expected'">
          <label for="request-on" class="field-label">{{ action.kind === 'order' ? 'Ordered on' : 'Arrived on' }}</label>
          <input id="request-on" v-model="action.date" type="date" :max="today" class="field" />
        </div>
        <div v-if="action.kind === 'order' || action.kind === 'expected'">
          <label for="request-expected" class="field-label">Expected <span class="font-normal text-gray-600">(if known)</span></label>
          <input id="request-expected" v-model="action.expected" type="date" :min="action.date" class="field" />
        </div>
        <p v-if="actionError" role="alert" class="form-error">{{ actionError }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn-line" :disabled="busy" @click="action = null">{{ action.kind === 'decline' && action.r.ordered_on ? 'Keep it' : 'Cancel' }}</button>
        <button type="submit" form="request-action" :class="action.kind === 'decline' ? 'btn-danger' : 'btn-main'" :disabled="busy">{{ busy ? 'Saving…' : words.button }}</button>
      </template>
    </UiModal>
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type PurchaseRequest } from '~/composables/useSupplyData'
import { dayLabel, daysBetween } from '~/utils/supplyMath'
import { qtyText } from '~/utils/supplyStatus'
import { countText, errorText, unitPrice } from '~/utils/supplyFormat'
import { toLocalISO } from '~/utils/localDate'

const { requestsVersion } = useSupplyData()
const toast = useToast()
const { viewOnly } = useAuth()

const today = ref(toLocalISO(new Date()))
const list = ref<{ open: PurchaseRequest[]; closed: PurchaseRequest[]; older: number }>({ open: [], closed: [], older: 0 })
const groups = computed(() => [
  { title: 'To buy', rows: list.value.open.filter((r) => r.status === 'submitted') },
  { title: 'Ordered', rows: list.value.open.filter((r) => r.status === 'ordered') },
].filter((g) => g.rows.length))
const OLDER_PAGE = 25
const limit = ref(10)
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
// No watch on requestsVersion: the Orders tab has one, and calls this when it fires.
const load = async () => {
  if (state.value === 'error') state.value = 'loading'
  try {
    list.value = await $fetch('/api/supply-requests', { params: showOlder.value ? { all: 1 } : {} })
    today.value = toLocalISO(new Date())
    state.value = 'ready'
  } catch (err: any) {
    // A refresh that failed leaves the list as it was.
    if (err?.statusCode === 401 || state.value === 'ready') return
    loadError.value = errorText(err, "Couldn't load the requests.")
    state.value = 'error'
  }
}
onMounted(load)
defineExpose({ load })
/** Those closed more than 30 days ago, when asked for. */
const showOlder = ref(false)
const loadingOlder = ref(false)
const loadOlder = async () => {
  loadingOlder.value = true
  try {
    list.value = await $fetch('/api/supply-requests', { params: { all: 1 } })
    showOlder.value = true
    limit.value += OLDER_PAGE
  } catch (err: any) {
    toast.error(errorText(err, "Couldn't load the older ones."))
  } finally {
    loadingOlder.value = false
  }
}

const ago = (iso: string) => {
  const n = daysBetween(iso, today.value)
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`
}
const needBy = (r: PurchaseRequest) => {
  const n = daysBetween(today.value, r.need_by)
  if (n < 0) return { text: `${countText(-n, 'day')} late`, cls: 'font-medium text-red-800' }
  return { text: n === 0 ? 'today' : `in ${countText(n, 'day')}`, cls: n <= 5 ? 'font-medium text-orange-800' : 'text-gray-600' }
}
const askToArrival = (r: PurchaseRequest) => {
  const took = daysBetween(r.asked_on, r.received_on!)
  const late = daysBetween(r.need_by, r.received_on!)
  return `Here ${took > 0 ? `${countText(took, 'day')} after` : 'the day'} it was asked for${late > 0 ? `, ${countText(late, 'day')} late` : ''}`
}

// ---- Ordered, received, declined ------------------------------------------------------------------
type Kind = 'order' | 'expected' | 'receive' | 'decline'
const WORDS: Record<Kind, { title: string; button: string; done: string }> = {
  order: { title: 'Mark ordered', button: 'Mark ordered', done: 'Marked ordered' },
  expected: { title: 'When is it expected?', button: 'Save', done: 'Date saved' },
  receive: { title: 'Mark received', button: 'Mark received', done: 'Marked received' },
  decline: { title: 'Decline this request?', button: 'Decline', done: 'Declined' },
}
const action = ref<{ kind: Kind; r: PurchaseRequest; date: string; expected: string; reason: string } | null>(null)
/** Once it's ordered, turning it down is canceling it. */
const words = computed(() => (action.value?.kind === 'decline' && action.value.r.ordered_on
  ? { title: 'Cancel this request?', button: 'Cancel it', done: 'Canceled' } : WORDS[action.value?.kind ?? 'order']))
const actionError = ref('')
const busy = ref(false)
const openAction = (kind: Kind, r: PurchaseRequest) => {
  actionError.value = ''
  action.value = { kind, r, date: kind === 'expected' ? r.ordered_on! : today.value, expected: kind === 'expected' ? r.expected_on ?? '' : '', reason: '' }
}
const submitAction = async () => {
  const a = action.value
  if (!a || busy.value) return
  if (a.kind === 'decline' && !a.reason.trim()) {
    actionError.value = `Say why, so ${a.r.requested_by_name} knows.`
    document.getElementById('request-why')?.focus()
    return
  }
  busy.value = true
  actionError.value = ''
  try {
    const body = a.kind === 'order' ? { ordered_on: a.date, expected_on: a.expected || null } : a.kind === 'receive' ? { received_on: a.date } : { reason: a.reason }
    const saved = a.kind === 'expected'
      ? await $fetch<PurchaseRequest>(`/api/supply-requests/${a.r.id}`, { method: 'PUT', body: { expected_on: a.expected || null } })
      : await $fetch<PurchaseRequest>(`/api/supply-requests/${a.r.id}/${a.kind}`, { method: 'POST', body })
    // Where it now belongs, at once; the reload that follows brings the rest.
    const open = list.value.open.filter((r) => r.id !== saved.id)
    list.value = a.kind === 'order' || a.kind === 'expected'
      ? { ...list.value, open: list.value.open.map((r) => (r.id === saved.id ? saved : r)) }
      : { ...list.value, open, closed: [saved, ...list.value.closed.filter((r) => r.id !== saved.id)] }
    toast.success(`${words.value.done}: ${a.r.item}.${a.kind === 'receive' && a.r.requested_for ? ` It's for ${a.r.requested_for}.` : ''}`)
    action.value = null
    requestsVersion.value++
  } catch (err: any) {
    actionError.value = errorText(err, 'Not saved.')
    // Someone else got there first: the list behind the window catches up.
    if (err?.statusCode === 409) load()
  } finally {
    busy.value = false
  }
}
</script>
