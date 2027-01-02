<template>
  <section aria-label="Orders">
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <template v-if="state === 'ready'">
      <div class="mb-4 flex flex-wrap items-center gap-2 sm:justify-between">
        <UiSegments v-model="view" :options="VIEWS" label="Orders views" />
        <!-- On a phone a row of its own, so it doesn't pass for a fifth view -->
        <button v-if="!viewOnly && (view === 'to-order' || view === 'on-the-way')" type="button" class="btn-line max-sm:w-full" @click="creating = true">New order</button>
      </div>
      <SuppliesTooLate v-if="view === 'to-order' || view === 'on-the-way'" :orders="toOrder.too_late" :today="today" @open="openOrder" />
      <SuppliesToOrder v-if="view === 'to-order'" :lines="toOrder.lines" :week="toOrder.week" :soon="toOrder.runs_out_soon" :today="today" @open="showOrder($event)" @changed="toOrder = { ...toOrder, ...$event }" @placed="onPlaced" @stale="load" />
      <SuppliesOrderList v-else-if="view === 'on-the-way'" :orders="onTheWay" :today="today" :first-out="toOrder.first_out" @open="showOrder" @add-po="showOrder($event, true)" @receive="receiving = $event" @saved="onSaved" />
      <SuppliesRequestsTab v-else-if="view === 'requests'" ref="requestsTab" />
      <template v-else>
        <UiLoadState :state="pastState" :message="pastError" @retry="loadPast" />
        <SuppliesOrderList v-if="pastState === 'ready'" :orders="past" :today="today" past @open="showOrder" />
      </template>
    </template>

    <SuppliesNewOrderWindow v-if="creating" :today="today" @close="creating = false" @saved="onCreated" />
    <SuppliesOrderWindow v-if="opened" :key="opened.id" :order="opened" :today="today" :add-po="addingPo" @close="opened = null" @receive="receiving = $event; opened = null" @saved="onSaved" @stale="load" />
    <SuppliesReceiveWindow v-if="receiving" :order="receiving" :today="today" @close="receiving = null" @saved="onReceived" @stale="load" />
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type SupplyOrder, type SupplyToOrder, type ToOrderList } from '~/composables/useSupplyData'
import { errorText } from '~/utils/supplyFormat'

/**
 * Supplies → Orders (docs/SUPPLIES.md): what to order (built by the weekly count), what's
 * on the way, the purchase requests, and what's finished. Nothing is ever deleted: an
 * order that won't arrive is canceled with a reason, a delivery typed wrong is corrected.
 */
const { requestsVersion } = useSupplyData()
const { viewOnly } = useAuth()
const toast = useToast()

const toOrder = ref<ToOrderList>({ lines: [], week: { count: null, due: '', orders: [], vendors: 0, ordered: 0, overdue: false }, runs_out_soon: [], too_late: [], first_out: {} })
const open = ref<SupplyOrder[]>([])
const openRequests = ref<number | null>(null)
const today = ref('')
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const requestsTab = ref<{ load?: () => unknown } | null>(null)
const load = async () => {
  try {
    const [o, list, reqs] = await Promise.all([
      $fetch<{ today: string; orders: SupplyOrder[] }>('/api/supply-orders'),
      $fetch<ToOrderList>('/api/supply-order-suggestions'),
      $fetch<{ open: unknown[] }>('/api/supply-requests').catch(() => null),
    ])
    today.value = o.today
    open.value = o.orders
    await followWindows()
    toOrder.value = list
    openRequests.value = reqs?.open.length ?? null
    if (view.value === 'history') loadPast()
    requestsTab.value?.load?.()
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    if (state.value === 'ready') { toast.error(errorText(err, "Couldn't refresh the orders.")); return }
    loadError.value = errorText(err, "Couldn't load the orders.")
    state.value = 'error'
  }
}
defineExpose({ load })
onMounted(load)
watch(requestsVersion, load)

/** Late first, then by the day they should land, as on the Overview. */
const onTheWay = computed(() => [...open.value].sort((a, b) =>
  Number(b.overdue) - Number(a.overdue) || (a.eta ?? '9999').localeCompare(b.eta ?? '9999')))

// ---- Which view: in the address, so a link or Back lands on it --------------------------------------
const route = useRoute()
const router = useRouter()
const VIEWS = computed(() => [
  { key: 'to-order', label: 'To order', count: toOrder.value.lines.filter((l) => !l.dismissed_at).length },
  { key: 'on-the-way', label: 'On the way', count: open.value.length },
  { key: 'requests', label: 'Requests', count: openRequests.value },
  { key: 'history', label: 'History' },
])
const view = computed({
  get: () => {
    const v = route.query.tab === 'orders' ? String(route.query.view ?? '') : last.value
    if (VIEWS.value.some((x) => x.key === v)) return v
    return toOrder.value.lines.length || !open.value.length ? 'to-order' : 'on-the-way'
  },
  set: (v: string) => router.replace({ query: { tab: 'orders', view: v } }),
})
const last = ref('')
watch(view, (v) => { last.value = v; if (v === 'history') loadPast() })

// ---- Finished orders, read when they're asked for ---------------------------------------------------
const past = ref<SupplyOrder[]>([])
const pastState = ref<'loading' | 'error' | 'ready'>('loading')
const pastError = ref('')
const loadPast = async () => {
  try {
    past.value = (await $fetch<{ orders: SupplyOrder[] }>('/api/supply-orders', { params: { past: 1 } })).orders
    pastState.value = 'ready'
  } catch (err: any) {
    pastError.value = errorText(err, "Couldn't load the finished orders.")
    pastState.value = 'error'
  }
}

// ---- The windows ---------------------------------------------------------------------------------------
const creating = ref(false)
const opened = ref<SupplyOrder | null>(null)
const receiving = ref<SupplyOrder | null>(null)
/** Opened from "Add PO": the window starts on that box. */
const addingPo = ref(false)
const showOrder = (o: SupplyOrder, po = false) => { addingPo.value = po; opened.value = o }
const openOrder = (id: string) => { const o = open.value.find((x) => x.id === id); if (o) showOrder(o) }
const isOpen = (o: SupplyOrder) => o.status === 'open' || o.status === 'partial'
/** An order as it now is: into the right list, and into its window if that's open. */
const put = (o: SupplyOrder) => {
  open.value = isOpen(o) ? [o, ...open.value.filter((x) => x.id !== o.id)] : open.value.filter((x) => x.id !== o.id)
  past.value = isOpen(o) ? past.value.filter((x) => x.id !== o.id) : past.value.some((x) => x.id === o.id) ? past.value.map((x) => (x.id === o.id ? o : x)) : [o, ...past.value]
  if (opened.value?.id === o.id) opened.value = o
}
/** After a reload, an order open in a window shows what it is now — finished or canceled by someone else included. */
const followWindows = async () => {
  for (const w of [opened, receiving]) {
    if (!w.value) continue
    const id = w.value.id
    if (!open.value.some((x) => x.id === id)) await loadPast()
    const now = open.value.find((x) => x.id === id) ?? past.value.find((x) => x.id === id)
    if (w.value?.id === id && now) w.value = now
    if (w === receiving && now && !isOpen(now)) {
      receiving.value = null
      opened.value = now
    }
  }
}
const refreshToOrder = async () => { toOrder.value = await $fetch<ToOrderList>('/api/supply-order-suggestions').catch(() => toOrder.value) }
const onSaved = (o: SupplyOrder) => { put(o); refreshToOrder() }
const onPlaced = (o: SupplyOrder, lines: SupplyToOrder[]) => { put(o); toOrder.value = { ...toOrder.value, lines, week: { ...toOrder.value.week, orders: [o, ...toOrder.value.week.orders] } }; refreshToOrder() }
const onCreated = (o: SupplyOrder) => {
  creating.value = false
  onSaved(o)
  toast.success(`The ${o.vendor_name} order is on the way.`)
}
const onReceived = (o: SupplyOrder) => {
  receiving.value = null
  onSaved(o)
  toast.success(isOpen(o) ? 'Delivery recorded. The rest stays on the way.' : `The ${o.vendor_name} order is all here.`)
}
</script>
