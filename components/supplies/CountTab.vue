<template>
  <section aria-label="Weekly count" class="max-w-3xl">
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <template v-if="state === 'ready' && current && list">
      <!-- Every supply is counted: what comes next -->
      <div v-if="view === 'done'" ref="top" class="panel scroll-mt-2">
        <div class="px-4 py-4">
          <h2 class="text-lg font-semibold text-gray-900" role="status"><span aria-hidden="true" class="text-green-800">✓</span> This week's count is done</h2>
          <p class="flex items-center gap-1 text-[15px] text-gray-600">
            <span>Finished {{ current.finished_on === list.today ? 'today' : dayLabelLong(current.finished_on!) }}<span v-if="isLate" class="font-medium text-orange-800">, late</span>. Next count: {{ dayLabelLong(list.next_due_date) }}</span>
            <UiHelpButton title="How the weekly count works" :how="HELP" />
          </p>
        </div>
        <template v-if="orders.length">
          <h3 class="border-y border-gray-200 bg-gray-50 px-4 py-2.5 text-sm font-semibold text-gray-900">{{ viewOnly ? 'To order' : 'Now place the orders' }}</h3>
          <ul class="divide-y divide-gray-200">
            <li v-for="o in orders" :key="o.id" class="flex items-center justify-between gap-3 px-4 py-2.5">
              <span class="min-w-0">
                <span class="block break-words text-[15px] font-medium text-gray-900">{{ o.name }}</span>
                <span class="block text-sm text-gray-600">{{ countText(o.supplies, 'supply', 'supplies') }}<template v-if="o.how"> · {{ o.how }}</template></span>
              </span>
              <span class="shrink-0 text-[15px] tabular-nums text-gray-900">{{ o.unpriced === o.supplies ? 'No price' : money(o.total) }}</span>
            </li>
          </ul>
          <div class="border-t border-gray-200 p-4">
            <NuxtLink :to="{ query: { tab: 'orders', view: 'to-order' } }" class="btn-main w-full">{{ viewOnly ? 'See' : 'Order' }} {{ countText(toOrder, 'supply', 'supplies') }}</NuxtLink>
          </div>
        </template>
        <p v-else class="border-t border-gray-200 px-4 py-4 text-[15px] text-gray-700">Nothing left to order.</p>
      </div>

      <!-- One vendor -->
      <div v-else-if="picked" ref="top" class="panel scroll-mt-2">
        <div class="px-4 pt-2">
          <button type="button" class="link min-h-[44px] text-[15px]" @mousedown.prevent @click="pick('')">← This week's count</button>
          <h2 class="break-words text-lg font-semibold text-gray-900">{{ picked.name }}</h2>
          <p class="flex items-center gap-1 text-[15px]" :class="isLate ? 'font-medium text-orange-800' : 'text-gray-600'">{{ dueText }} <UiHelpButton title="How the weekly count works" :how="HELP" /></p>
        </div>
        <!-- Stays in sight while the list scrolls -->
        <div class="sticky top-0 z-10 border-b border-gray-200 bg-white px-4 pb-3 pt-2">
          <p class="text-[15px] tabular-nums text-gray-900">{{ picked.done }} of {{ picked.total }} counted</p>
          <div class="mt-1.5 h-2 rounded-full bg-gray-200" aria-hidden="true"><div class="h-2 rounded-full" :class="isDone(picked) ? 'bg-green-700' : 'bg-blue-600'" :style="{ width: share(picked) }"></div></div>
        </div>
        <ul ref="sheet" class="divide-y divide-gray-200">
          <SuppliesCountLine v-for="l in shownLines" :key="l.supply_id" :line="l" :today="list.today" :counts="counts" :box-key="boxKey(l.supply_id)" @next="focusAfter(l.supply_id)" @asking="questionOpen = $event" />
        </ul>
        <div class="sticky bottom-0 z-10 flex min-h-[60px] items-center justify-between gap-3 rounded-b-lg border-t px-4 py-2" :class="waiting ? 'border-amber-400 bg-amber-50' : 'border-gray-200 bg-white'">
          <p v-if="waiting" class="text-sm font-medium text-amber-950" role="status">{{ waiting }} waiting to save. Kept on this device. <button type="button" class="link" @click="counts.retryAll()">Try now</button></p>
          <p v-else class="text-[15px]" :class="isDone(picked) ? 'font-medium text-green-800' : 'text-gray-700'">{{ isDone(picked) ? '✓ All counted' : `${picked.total - picked.done} left` }}</p>
          <button type="button" class="btn-line shrink-0" @mousedown.prevent @click="pick('')">All vendors</button>
        </div>
      </div>

      <!-- This week's count: the vendors left, in any order -->
      <div v-else ref="top" class="panel scroll-mt-2">
        <div class="px-4 py-4">
          <h2 class="text-lg font-semibold text-gray-900">This week's count</h2>
          <p class="flex items-center gap-1 text-[15px]" :class="isLate ? 'font-medium text-orange-800' : 'text-gray-600'">{{ dueText }} <UiHelpButton title="How the weekly count works" :how="HELP" /></p>
          <template v-if="everyone.total">
            <p class="mt-2 flex justify-between gap-3 text-[15px] tabular-nums text-gray-900">{{ everyone.done }} of {{ everyone.total }} counted <span class="text-gray-600">{{ everyone.total - everyone.done }} left</span></p>
            <div class="mt-1.5 h-2 rounded-full bg-gray-200" aria-hidden="true"><div class="h-2 rounded-full" :class="isDone(everyone) ? 'bg-green-700' : 'bg-blue-600'" :style="{ width: share(everyone) }"></div></div>
          </template>
        </div>
        <p v-if="leftBehind" class="border-t border-gray-200 bg-gray-50 px-4 py-2.5 text-sm text-gray-700">
          {{ leftBehind.text }} <button type="button" class="link" @click="pastCounts?.open(leftBehind.id)">See which</button>
        </p>
        <p v-if="waiting" class="border-t border-amber-400 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-950" role="status">{{ waiting }} waiting to save. Kept on this device. <button type="button" class="link" @click="counts.retryAll()">Try now</button></p>
        <p v-if="!everyone.total" class="border-t border-gray-200 px-4 py-6 text-center text-sm text-gray-600">There are no supplies to count yet. Add them on the Supplies tab.</p>
        <template v-else>
          <div class="px-4 pb-4" :class="leftBehind || waiting ? 'border-t border-gray-200 pt-4' : ''">
            <input v-model="find" type="search" class="field" placeholder="Find a supply" aria-label="Find a supply" />
          </div>

          <!-- Found: counted right here, whichever vendor it's from -->
          <template v-if="finding">
            <h3 class="flex items-center justify-between gap-3 border-y border-gray-200 bg-gray-50 px-4 py-2.5 text-sm font-semibold text-gray-900">
              {{ shownLines.length ? `${countText(shownLines.length, 'supply matches', 'supplies match')}` : 'No supplies match' }}
              <button type="button" class="link" @click="find = ''">Clear</button>
            </h3>
            <ul ref="sheet" class="divide-y divide-gray-200">
              <SuppliesCountLine v-for="l in shownLines" :key="l.supply_id" :line="l" :today="list.today" :counts="counts" :box-key="boxKey(l.supply_id)" show-vendor @next="focusAfter(l.supply_id)" @asking="questionOpen = $event" />
            </ul>
          </template>
          <template v-else>
            <template v-for="part in parts" :key="part.name">
              <h3 v-if="part.name === 'left'" class="border-y border-gray-200 bg-gray-50 px-4 py-2.5 text-sm font-semibold text-gray-900">Left to count</h3>
              <div v-else-if="left.length" class="flex min-h-[52px] items-center justify-between gap-3 rounded-b-lg border-t border-gray-200 bg-gray-50 px-4">
                <p class="text-sm font-medium text-green-800">✓ {{ countText(counted.length, 'vendor') }} counted</p>
                <button type="button" class="link min-h-[44px] text-sm" :aria-expanded="showCounted" :aria-label="`${showCounted ? 'Hide' : 'Show'} the vendors counted`" @click="showCounted = !showCounted">{{ showCounted ? 'Hide' : 'Show' }}</button>
              </div>
              <ul v-if="part.open" class="divide-y divide-gray-200" :class="part.name === 'left' ? '' : 'border-t border-gray-200'">
                <li v-for="v in part.vendors" :key="v.id">
                  <button type="button" class="flex min-h-[52px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600" @click="pick(v.id)">
                    <span class="min-w-0 flex-1 break-words text-[15px] font-medium text-gray-900">{{ v.name }}</span>
                    <span class="shrink-0 text-sm tabular-nums" :class="isDone(v) ? 'font-medium text-green-800' : 'text-gray-700'">{{ isDone(v) ? '✓ ' : '' }}{{ v.done }} of {{ v.total }}</span>
                    <span aria-hidden="true" class="text-gray-500">›</span>
                  </button>
                </li>
              </ul>
            </template>
          </template>
        </template>
      </div>

      <!-- Out of the way while someone is counting a vendor or looking for a supply -->
      <div v-if="!picked && !finding" class="mt-2 flex flex-wrap gap-x-6 px-1">
        <button v-if="current.finished_on" type="button" class="link min-h-[44px] text-[15px]" @click="correcting = !correcting">{{ correcting ? 'Back to what to order' : viewOnly ? 'See the numbers' : 'Correct a number' }}</button>
        <button v-if="past.length" type="button" class="link min-h-[44px] text-[15px]" :aria-expanded="showPast" @click="showPast = !showPast">{{ showPast ? 'Hide past counts' : 'Past counts' }}</button>
      </div>
      <p v-if="corrected && !picked && !finding" class="px-1 text-sm text-gray-700">
        <span class="font-medium text-orange-800">{{ countText(corrected, 'number') }} corrected after the due day.</span> <button type="button" class="link" @click="pastCounts?.open(current.id!)">See which</button>
      </p>
      <SuppliesPastCounts ref="pastCounts" :counts="past" :listed="showPast && !picked && !finding" />
    </template>
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type SupplyCount, type SupplyCountLine, type SupplyCountSummary } from '~/composables/useSupplyData'
import { dayLabel, dayLabelLong, addDaysISO } from '~/utils/supplyMath'
import { countText, errorText, money } from '~/utils/supplyFormat'

/**
 * Supplies → Count (docs/SUPPLIES.md): this week's count, built for a phone in an aisle — one
 * line per supply with its box always on screen, Enter to the next one, and numbers kept on
 * the device until the server has them. Supplies stand in areas that mix vendors, so the page
 * never says what to count next: any vendor, in any order, or Find for a supply at hand.
 * There is no Start and no Finish: the first number starts the count, and it completes itself
 * when nothing is left, then shows what to order. It stays correctable until the next one.
 */
const { settingsVersion } = useSupplyData()
const { user, viewOnly } = useAuth()
const toast = useToast()

const HELP = [
  'Every supply is counted once a week, in any order. Each number saves as you enter it, and the count finishes itself when nothing is left.',
  'Low means at or below the min. Those supplies go on To order by themselves.',
  'The next count starts on its day, even if this one has supplies left. This one is then kept as it was.',
  "Lost the Wi-Fi? Keep counting. The numbers stay on this device and are sent when it's back.",
]

interface CountList { today: string; due_date: string; count_id: string | null; next_due_date: string; counts: SupplyCountSummary[] }
const list = ref<CountList | null>(null)
const current = ref<SupplyCount | null>(null)
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
// Numbers saved so far: an answer asked for before the latest of them is already old, and
// would put an empty box back over a number the server has.
let saves = 0
const load = async (): Promise<void> => {
  const before = saves
  try {
    // This week's first: opening it can finish it (its last supply was taken off).
    const c = await $fetch<SupplyCount>('/api/supply-counts/this-week')
    const l = await $fetch<CountList>('/api/supply-counts')
    if (saves !== before && current.value) return load()
    list.value = l
    current.value = c
    state.value = 'ready'
    sendLeftovers()
  } catch (err: any) {
    if (err?.statusCode === 401) return
    // Mid-count on weak Wi-Fi: keep the sheet, the numbers are safe on the device.
    if (state.value === 'ready') return
    loadError.value = errorText(err, "Couldn't load the counts.")
    state.value = 'error'
  }
}
onMounted(load)
watch(settingsVersion, load)
defineExpose({ load })

const past = computed(() => (list.value?.counts ?? []).filter((c) => c.id !== current.value?.id))
/** On this week's count: numbers changed after its due day. */
const corrected = computed(() => current.value!.lines.filter((l) => l.changes.length).length)
const isLate = computed(() => (current.value!.finished_on ?? list.value!.today) > current.value!.on_time_until)
const dueText = computed(() => {
  const due = current.value!.due_date
  return `Due ${due === list.value!.today ? 'today, ' : ''}${dayLabelLong(due)}${isLate.value ? ', late' : ''}`
})
/** The count before this one, when supplies on it were never counted. */
const leftBehind = computed(() => {
  const last = past.value[0]
  if (!last || last.finished_on || current.value!.finished_on) return null
  const which = last.due_date >= addDaysISO(current.value!.due_date, -7) ? "Last week's count" : `The count due ${dayLabel(last.due_date)}`
  return { id: last.id, text: `${which} ended with ${countText(last.lines - last.counted, 'supply', 'supplies')} not counted.` }
})

// ---- One box per supply, saved on its own and kept on this device until it is (useBoxSave) ----
// A box belongs to one week's count, so a number kept on the device can't land on another's.
const boxKey = (supplyId: string, due = current.value!.due_date) => `${due}/${supplyId}`
const lineOf = (key: string) => current.value?.lines.find((l) => l.supply_id === key.split('/')[1])
const isThisWeeks = (key: string) => key.split('/')[0] === current.value?.due_date
type LineSave = Partial<SupplyCountLine> & { count: Pick<SupplyCount, 'finished_at' | 'finished_on' | 'finished_by_name'> }
/** A save returns the line and where the count now stands: it may have just completed it. */
const applySave = (key: string, { count: now, ...saved }: LineSave) => {
  saves++
  const c = current.value
  if (!c || !isThisWeeks(key)) return load()
  const [wasStarted, wasDone] = [c.id, c.finished_on]
  const l = lineOf(key)
  if (l) Object.assign(l, saved)
  Object.assign(c, now)
  // The first number started the count, or the last one finished it: the rest of the page follows.
  if (!wasStarted || !!wasDone !== !!now.finished_on) load()
  if (!wasDone && now.finished_on) { correcting.value = false; pick('') }
}
const keep = () => user.value?.id ?? null
/** The server has something newer: show it. If the whole count has moved on, the box is gone, so say it here. */
const refused = (key: string, err: any): never => {
  if (err?.statusCode === 409) {
    const name = lineOf(key)?.supply_name
    // Once the box has settled on its error: only then does it take the newer number (for Undo).
    setTimeout(async () => {
      await load()
      if (isThisWeeks(key) && lineOf(key)) return
      toast.error(`${name ?? 'A supply'}: ${errorText(err, 'not saved')}`)
      counts.forget(key)
    })
  }
  throw err
}
const counts = useBoxSave<number | null>({
  namespace: 'supply-count', keep,
  label: (key) => `the count for ${lineOf(key)?.supply_name ?? 'a supply'}`,
  // How long ago, not when: a tablet's clock can be wrong.
  save: (key, value, info) => $fetch<LineSave>(`/api/supply-counts/due/${key}`, { method: 'PUT', body: {
    counted_qty: value, was: info.was, typed_ago: Math.round((Date.now() - new Date(info.typedAt).getTime()) / 1000), ...(info.extra as object | undefined),
  } }).then((saved) => { applySave(key, saved) }, (err) => refused(key, err)),
})
// Every time the lines change, not only the count: a supply added meanwhile needs a box too.
watch(() => current.value?.lines, (rows) => {
  for (const l of rows ?? []) counts.init(boxKey(l.supply_id), l.counted_qty)
}, { immediate: true, flush: 'sync' })
const waiting = computed(() => counts.waiting.value.length)
/** Typed for last week's count and never sent: it still goes there, while this week's hasn't started. */
const sendLeftovers = () => {
  for (const key of counts.keptKeys()) if (key.includes('/') && !isThisWeeks(key) && !counts.has(key)) counts.init(key, null)
}

// ---- How far along: every vendor, and what's on screen ------------------------------------------
const lines = computed(() => current.value?.lines ?? [])
interface Progress { id: string; name: string; total: number; done: number }
const add = (p: Progress, l: SupplyCountLine) => {
  p.total++
  if (l.counted_qty != null) p.done++
}
const vendors = computed(() => {
  const out = new Map<string, Progress>()
  for (const l of lines.value) {
    if (!out.has(l.vendor_id)) out.set(l.vendor_id, { id: l.vendor_id, name: l.vendor_name, total: 0, done: 0 })
    add(out.get(l.vendor_id)!, l)
  }
  return [...out.values()]
})
const everyone = computed(() => lines.value.reduce((p, l) => { add(p, l); return p }, { id: '', name: '', total: 0, done: 0 } as Progress))
const isDone = (p: Progress) => p.done === p.total
const share = (p: Progress) => `${p.total ? (p.done / p.total) * 100 : 0}%`
const left = computed(() => vendors.value.filter((v) => !isDone(v)))
const counted = computed(() => vendors.value.filter(isDone))

// ---- What this count put on To order, by vendor -------------------------------------------------
const orders = computed(() => {
  const out = new Map<string, { id: string; name: string; how: string | null; supplies: number; total: number; unpriced: number }>()
  for (const l of lines.value) {
    if (!l.to_order_qty) continue
    const o = out.get(l.vendor_id) ?? { id: l.vendor_id, name: l.vendor_name, how: l.order_method, supplies: 0, total: 0, unpriced: 0 }
    o.supplies++
    if (l.price == null) o.unpriced++
    else o.total += l.price * l.to_order_qty
    out.set(l.vendor_id, o)
  }
  return [...out.values()]
})
const toOrder = computed(() => orders.value.reduce((n, o) => n + o.supplies, 0))

// ---- What's on screen: the vendors, one of them, what Find matches, or what to order ------------
const vendorId = ref('')
const find = ref('')
const showCounted = ref(false)
/** What's left, then what's counted: folded away until asked for, or until it's all there is. */
const parts = computed(() => [
  { name: 'left', vendors: left.value, open: true },
  { name: 'counted', vendors: counted.value, open: showCounted.value || !left.value.length },
].filter((p) => p.vendors.length))
const showPast = ref(false)
const correcting = ref(false)
const pastCounts = ref<{ open: (id: string) => void } | null>(null)
const picked = computed(() => vendors.value.find((v) => v.id === vendorId.value) ?? null)
const finding = computed(() => !picked.value && !!find.value.trim())
const view = computed(() => (current.value?.finished_on && !picked.value && !correcting.value ? 'done' : 'count'))
const shownLines = computed(() => {
  if (picked.value) return lines.value.filter((l) => l.vendor_id === picked.value!.id)
  const q = find.value.trim().toLowerCase()
  return lines.value.filter((l) => `${l.supply_name}\n${l.vendor_name}`.toLowerCase().includes(q))
})
const top = ref<HTMLElement | null>(null)
const sheet = ref<HTMLElement | null>(null)
const questionOpen = ref(false)
const boxes = () => [...(sheet.value?.querySelectorAll<HTMLInputElement>('[data-count-box] input') ?? [])]
/** Open a vendor ('' = the whole count), back at the top of the sheet. On a computer the first empty box takes the cursor; on a phone that would only throw the keyboard up. */
const pick = async (id: string) => {
  // The buttons don't take the cursor from a box (so nothing moves under the finger): finish it here.
  ;(document.activeElement as HTMLElement | null)?.blur()
  // "Typo, or counted again?" came up: leaving now would drop the number unsaved.
  if (questionOpen.value) return
  vendorId.value = id
  find.value = ''
  await nextTick()
  top.value?.scrollIntoView({ block: 'start' })
  if (id && matchMedia('(pointer: fine)').matches) (boxes().find((b) => !b.value) ?? boxes()[0])?.focus({ preventScroll: true })
}
const focusAfter = async (supplyId: string) => {
  await nextTick()
  const all = boxes()
  const next = all[all.findIndex((b) => b.id === `count-${supplyId}`) + 1]
  next?.focus()
  next?.select()
  next?.scrollIntoView({ block: 'center' })
}
</script>
