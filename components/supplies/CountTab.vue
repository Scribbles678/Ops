<template>
  <section aria-label="Weekly count">
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <template v-if="state === 'ready' && list">
      <!-- The count under way, or this week's just finished -->
      <div v-if="current" ref="sheetTop" class="panel scroll-mt-2">
        <div class="sticky top-0 z-10 rounded-t-lg border-b border-gray-200 bg-white px-4 pb-3 pt-2">
          <div class="flex min-h-[44px] items-center justify-between gap-3">
            <button v-if="!overview" type="button" class="link text-[15px]" @mousedown.prevent @click="pick('')">← All vendors</button>
            <h2 v-else class="text-base font-semibold text-gray-900">{{ current.finished_at ? 'Count complete' : 'Count' }}</h2>
            <span class="flex items-center gap-1 text-sm" :class="isLate ? 'font-medium text-orange-800' : 'text-gray-600'">
              Due {{ dayLabel(current.due_date) }}<template v-if="isLate"> · late</template>
              <UiHelpButton title="How the weekly count works" :how="HELP" />
            </span>
          </div>
          <div class="flex justify-between gap-3 text-[15px]">
            <!-- Straight to any vendor; the native list is the easiest thing to use on a phone -->
            <select v-if="picked" :value="picked.id" aria-label="Vendor" class="-ml-1 min-h-[32px] min-w-0 flex-1 truncate rounded bg-white font-semibold text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600" @change="pick(($event.target as HTMLSelectElement).value)">
              <option v-for="v in vendors" :key="v.id" :value="v.id">{{ v.name }}{{ isDone(v) ? ' ✓' : ` (${v.done} of ${v.total})` }}</option>
            </select>
            <span v-else class="min-w-0 truncate font-semibold text-gray-900">All vendors</span>
            <span class="shrink-0 tabular-nums text-gray-900">{{ shown.done }} of {{ shown.total }}<template v-if="shown.needNote"> · {{ shown.needNote }} to explain</template></span>
          </div>
          <div class="mt-1.5 h-2 rounded-full bg-gray-200" aria-hidden="true">
            <div class="h-2 rounded-full" :class="isDone(shown) ? 'bg-green-700' : 'bg-blue-600'" :style="{ width: `${shown.total ? (shown.done / shown.total) * 100 : 0}%` }"></div>
          </div>
        </div>

        <p v-if="current.finished_at && overview" class="border-b border-gray-200 bg-green-50 px-4 py-2.5 text-sm text-green-900" role="status">
          Every supply was counted by {{ dayLabel(current.finished_on!) }}{{ current.finished_by_name ? `, finished by ${current.finished_by_name}` : '' }}. You can still correct a number until the next count starts.
        </p>
        <p v-if="toOrder.supplies && overview" class="border-b border-gray-200 px-4 py-2.5 text-sm text-gray-800">
          {{ countText(toOrder.supplies, 'supply', 'supplies') }} from {{ countText(toOrder.vendors, 'vendor') }} to order. <NuxtLink :to="{ query: { tab: 'orders', view: 'to-order' } }" class="link">Review and order</NuxtLink>
        </p>

        <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-gray-200 px-4 py-3">
          <input v-model="find" type="search" class="field min-w-0 flex-1 basis-48" placeholder="Find a supply" aria-label="Find a supply" />
          <label class="flex min-h-[44px] items-center gap-2 text-sm text-gray-800 sm:min-h-0"><input v-model="onlyLeft" type="checkbox" class="h-5 w-5 sm:h-4 sm:w-4" /> Only what's left</label>
        </div>

        <!-- Every vendor's progress; the whole row opens it -->
        <ul v-if="overview" class="divide-y divide-gray-200">
          <li v-for="v in shownVendors" :key="v.id">
            <button type="button" class="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600" @click="pick(v.id)">
              <span class="min-w-0 flex-1 break-words text-[15px] font-medium text-gray-900">{{ v.name }}</span>
              <span class="hidden h-2 w-32 rounded-full bg-gray-200 sm:block" aria-hidden="true"><span class="block h-2 rounded-full" :class="isDone(v) ? 'bg-green-700' : 'bg-blue-600'" :style="{ width: `${(v.done / v.total) * 100}%` }"></span></span>
              <span class="w-28 shrink-0 text-right text-sm tabular-nums" :class="isDone(v) ? 'font-medium text-green-800' : v.needNote ? 'font-medium text-orange-800' : 'text-gray-700'">
                {{ isDone(v) ? '✓ ' : '' }}{{ v.done === v.total && v.needNote ? `${v.needNote} to explain` : `${v.done} of ${v.total}` }}
              </span>
              <span aria-hidden="true" class="text-gray-500">›</span>
            </button>
          </li>
          <li v-if="!shownVendors.length" class="px-4 py-6 text-center text-sm text-gray-600">Every vendor is counted.</li>
          <li class="px-4 py-2.5 text-[13px] text-gray-600">Started {{ dayLabel(current.count_date) }}{{ current.started_by_name ? ` by ${current.started_by_name}` : '' }}</li>
        </ul>

        <!-- One vendor's supplies, or what Find matches -->
        <div v-else ref="sheet">
          <template v-for="g in groups" :key="g.id">
            <h3 v-if="!picked" class="bg-gray-50 px-4 py-2 text-sm font-semibold text-gray-900">{{ g.vendor }}</h3>
            <ul class="divide-y divide-gray-200 border-b border-gray-200">
              <SuppliesCountLine v-for="l in g.lines" :key="l.id" :line="l" :today="list.today" :on-time-until="current.on_time_until" :counts="counts" :notes="notes" @next="focusAfter(l.id)" />
            </ul>
          </template>
          <p v-if="!groups.length" class="px-4 py-6 text-center text-sm text-gray-600">{{ onlyLeft && picked && !find.trim() ? `Everything from ${picked.name} is counted.` : 'No supplies match.' }}</p>
        </div>

        <!-- What to do next, and anything the server hasn't got yet -->
        <div
          v-if="!overview || waiting"
          class="sticky bottom-0 z-10 flex min-h-[60px] items-center justify-between gap-3 rounded-b-lg border-t px-4 py-2"
          :class="waiting ? 'border-amber-400 bg-amber-50' : 'border-gray-200 bg-white'"
        >
          <p v-if="waiting" class="text-sm font-medium text-amber-950" role="status">
            {{ waiting }} waiting to save. Kept on this device. <button type="button" class="link" @click="sendAgain">Try now</button>
          </p>
          <span v-else></span>
          <button v-if="nextVendor" type="button" class="btn-main shrink-0" @mousedown.prevent @click="pick(nextVendor.id)">Next vendor</button>
          <button v-else-if="!overview" type="button" class="btn-line shrink-0" @mousedown.prevent @click="pick('')">All vendors</button>
        </div>
      </div>

      <!-- Nothing under way -->
      <div v-else class="panel p-4 sm:p-5">
        <h2 class="text-base font-semibold text-gray-900">{{ canStart ? `This week's count is due ${dayLabel(list.due_date)}` : `The next count is due ${dayLabel(nextDue)}` }}</h2>
        <p class="mt-1 text-sm text-gray-600">{{ canStart ? 'Start it, then count each vendor in turn. Every number saves as you enter it.' : 'This week is done.' }}</p>
        <p v-if="startError" role="alert" class="form-error mt-3">{{ startError }}</p>
        <button v-if="canStart" type="button" class="btn-main mt-3" :disabled="starting" @click="start">{{ starting ? 'Starting…' : 'Start the count' }}</button>
      </div>

      <SuppliesPastCounts :counts="past" class="mt-6" />
    </template>
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type SupplyCount, type SupplyCountLine, type SupplyCountSummary } from '~/composables/useSupplyData'
import { dayLabel, needsVarianceNote, addDaysISO } from '~/utils/supplyMath'
import { countText, errorText } from '~/utils/supplyFormat'

/**
 * Supplies → Count (docs/SUPPLIES.md): the weekly count, a vendor at a time, built for a
 * phone in an aisle — one line per supply with its box always on screen, Enter to the next
 * one, and numbers kept on the device until the server has them. There is no Finish step:
 * the count completes itself when nothing is left, and stays correctable until the next
 * one starts.
 */
const { settingsVersion } = useSupplyData()
const { user } = useAuth()
const toast = useToast()

const HELP = [
  'Every supply is counted once a week. Each number saves as you enter it, and the count finishes itself when nothing is left.',
  'Expected is the last count, plus what was delivered since, less the daily usage for each day the site worked.',
  'When a count is more than 10% from expected, say what happened. It helps explain where stock goes.',
  'Low means at or below the min. Those supplies go on To order by themselves.',
  "Lost the Wi-Fi? Keep counting. The numbers stay on this device and are sent when it's back.",
]

interface CountList { today: string; due_date: string; count_day: string; counts: SupplyCountSummary[] }
const list = ref<CountList | null>(null)
const current = ref<SupplyCount | null>(null)
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
// The latest count shows while it's under way, or while it's this week's (complete but
// still correctable); otherwise the page offers to start this week's.
// Numbers saved so far: an answer asked for before the latest of them is already old, and
// would put an empty box back over a number the server has.
let saves = 0
const load = async (): Promise<void> => {
  const before = saves
  try {
    const l = await $fetch<CountList>('/api/supply-counts')
    const latest = l.counts[0]
    const showing = latest && (!latest.finished_at || latest.due_date >= l.due_date) ? latest : null
    const c = showing ? await $fetch<SupplyCount>(`/api/supply-counts/${showing.id}`) : null
    if (saves !== before && c && c.id === current.value?.id) return
    list.value = l
    current.value = c
    state.value = 'ready'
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

const past = computed(() => (list.value?.counts ?? []).filter((c) => c.finished_at && c.id !== current.value?.id))
const isLate = computed(() => {
  const c = current.value
  return !!c && (c.finished_on ?? list.value!.today) > c.on_time_until
})

// ---- Start --------------------------------------------------------------------------------
const canStart = computed(() => !list.value!.counts[0] || list.value!.counts[0].due_date < list.value!.due_date)
const nextDue = computed(() => addDaysISO(list.value!.due_date, list.value!.due_date > list.value!.today ? 0 : 7))
const starting = ref(false)
const startError = ref('')
const start = async () => {
  starting.value = true
  startError.value = ''
  try {
    await $fetch('/api/supply-counts', { method: 'POST' })
    await load()
  } catch (err: any) {
    startError.value = errorText(err, 'The count was not started.')
  } finally {
    starting.value = false
  }
}

// ---- One box per line, saved on its own and kept on this device until it is (useBoxSave) ----
const lineById = (id: string) => current.value?.lines.find((l) => l.id === id)
type LineSave = Partial<SupplyCountLine> & { id: string; count: Pick<SupplyCount, 'finished_at' | 'finished_on' | 'finished_by_name'> }
/** A save returns the line and where the count now stands: it may have just completed it. */
const applySave = async ({ count: now, ...saved }: LineSave) => {
  saves++
  const l = lineById(saved.id)
  if (l) Object.assign(l, saved)
  const c = current.value
  if (!c) return
  const was = !!c.finished_at
  Object.assign(c, now)
  if (was === !!now.finished_at) return
  if (now.finished_at) toast.success('The count is complete.')
  list.value = await $fetch<CountList>('/api/supply-counts').catch(() => list.value)
}
const saveLine = (id: string, body: Record<string, unknown>) =>
  $fetch<LineSave>(`/api/supply-counts/${current.value!.id}/lines/${id}`, { method: 'PUT', body }).then(applySave)
const keep = () => user.value?.id ?? null
/** The server has something newer: show it. If the whole count has moved on, the box is gone, so say it here. */
const refused = (id: string, err: any): never => {
  if (err?.statusCode === 409) {
    const name = lineById(id)?.supply_name
    // Once the box has settled on its error: only then does it take the newer number (for Undo).
    setTimeout(async () => {
      await load()
      if (lineById(id)) return
      toast.error(`${name ?? 'A supply'}: ${errorText(err, 'not saved')}`)
      counts.forget(id)
      notes.forget(id)
    })
  }
  throw err
}
const counts = useBoxSave<number | null>({
  namespace: 'supply-count', keep,
  label: (id) => `the count for ${lineById(id)?.supply_name ?? 'a supply'}`,
  // How long ago, not when: a tablet's clock can be wrong.
  save: (id, value, info) => saveLine(id, { counted_qty: value, was: info.was, typed_ago: Math.round((Date.now() - new Date(info.typedAt).getTime()) / 1000), ...(info.extra as object | undefined) }).catch((err) => refused(id, err)),
})
const notes = useBoxSave<string | null>({
  namespace: 'supply-count-note', keep,
  label: (id) => `the note for ${lineById(id)?.supply_name ?? 'a supply'}`,
  save: (id, value, info) => saveLine(id, { note: value, was: info.was }).catch((err) => refused(id, err)),
})
// Every time the lines change, not only the count: a supply added meanwhile needs a box too.
watch(() => current.value?.lines, (rows) => {
  for (const l of rows ?? []) {
    counts.init(l.id, l.counted_qty)
    notes.init(l.id, l.note)
  }
}, { immediate: true, flush: 'sync' })
const waiting = computed(() => counts.waiting.value.length + notes.waiting.value.length)
const sendAgain = () => { counts.retryAll(); notes.retryAll() }

// ---- How far along: every vendor, and what's on screen ------------------------------------------
const lines = computed(() => current.value?.lines ?? [])
const toExplain = (l: SupplyCountLine) => needsVarianceNote(l.expected_qty, l.counted_qty, l.max_qty) && !l.note?.trim()
const isLeft = (l: SupplyCountLine) => l.counted_qty == null || toExplain(l)
interface Progress { id: string; name: string; total: number; done: number; needNote: number }
const add = (p: Progress, l: SupplyCountLine) => {
  p.total++
  if (l.counted_qty != null) p.done++
  if (toExplain(l)) p.needNote++
}
const vendors = computed(() => {
  const out = new Map<string, Progress>()
  for (const l of lines.value) {
    if (!out.has(l.vendor_id)) out.set(l.vendor_id, { id: l.vendor_id, name: l.vendor_name, total: 0, done: 0, needNote: 0 })
    add(out.get(l.vendor_id)!, l)
  }
  return [...out.values()]
})
const everyone = computed(() => lines.value.reduce((p, l) => { add(p, l); return p }, { id: '', name: '', total: 0, done: 0, needNote: 0 } as Progress))
const isDone = (p: Progress) => p.done === p.total && !p.needNote
const toOrder = computed(() => {
  const on = lines.value.filter((l) => l.to_order_qty)
  return { supplies: on.length, vendors: new Set(on.map((l) => l.vendor_id)).size }
})

// ---- What the sheet shows: every vendor's progress, one vendor, or what Find matches -------------
const vendorId = ref('')
const find = ref('')
const onlyLeft = ref(false)
const picked = computed(() => vendors.value.find((v) => v.id === vendorId.value) ?? null)
const shown = computed(() => picked.value ?? everyone.value)
const overview = computed(() => !picked.value && !find.value.trim())
const shownVendors = computed(() => (onlyLeft.value ? vendors.value.filter((v) => !isDone(v)) : vendors.value))
// With "Only what's left" on, the lines on screen stay until the vendor or the filter
// changes, so the one just typed in doesn't vanish under the finger.
const staying = ref(new Set<string>())
watch([vendorId, onlyLeft], () => { staying.value = new Set(lines.value.filter(isLeft).map((l) => l.id)) }, { immediate: true })
const groups = computed(() => {
  const q = find.value.trim().toLowerCase()
  const out = new Map<string, { id: string; vendor: string; lines: SupplyCountLine[] }>()
  for (const l of lines.value) {
    if (picked.value && l.vendor_id !== picked.value.id) continue
    if (q && !l.supply_name.toLowerCase().includes(q) && (picked.value || !l.vendor_name.toLowerCase().includes(q))) continue
    if (onlyLeft.value && !isLeft(l) && !staying.value.has(l.id)) continue
    if (!out.has(l.vendor_id)) out.set(l.vendor_id, { id: l.vendor_id, vendor: l.vendor_name, lines: [] })
    out.get(l.vendor_id)!.lines.push(l)
  }
  return [...out.values()]
})
/** The next vendor after this one with something left, wrapping round. */
const nextVendor = computed(() => {
  const i = vendors.value.findIndex((v) => v.id === vendorId.value)
  if (i < 0) return null
  return [...vendors.value.slice(i + 1), ...vendors.value.slice(0, i)].find((v) => !isDone(v)) ?? null
})
const sheetTop = ref<HTMLElement | null>(null)
const sheet = ref<HTMLElement | null>(null)
const boxes = () => [...(sheet.value?.querySelectorAll<HTMLInputElement>('[data-count-box] input') ?? [])]
/** Open a vendor ('' = every vendor), back at the top of the sheet. On a computer the first empty box takes the cursor; on a phone that would only throw the keyboard up. */
const pick = async (id: string) => {
  // The buttons don't take the cursor from a box (so nothing moves under the finger): finish it here.
  ;(document.activeElement as HTMLElement | null)?.blur()
  vendorId.value = id
  find.value = ''
  await nextTick()
  sheetTop.value?.scrollIntoView({ block: 'start' })
  if (id && matchMedia('(pointer: fine)').matches) (boxes().find((b) => !b.value) ?? boxes()[0])?.focus({ preventScroll: true })
}
const focusAfter = async (lineId: string) => {
  await nextTick()
  const all = boxes()
  const next = all[all.findIndex((b) => b.id === `count-${lineId}`) + 1]
  next?.focus()
  next?.select()
  next?.scrollIntoView({ block: 'center' })
}
</script>
