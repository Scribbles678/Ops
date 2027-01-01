<!--
  Supplies → Settings (docs/SUPPLIES.md): the site's weekly count day, the days it works and
  the days it's closed, and what one bar of the battery on Stock stands for (Supervisors and
  up change them; the coordinator sees them), and the site's own dropdown lists: units, categories and ways to order. Everything saves at once
  and goes into the change log. Renaming a list entry renames it wherever it's used; one in
  use can't be removed. Opened from the Supplies header, and from the supply and vendor
  windows (layer="top" there, so it sits above them).
-->
<template>
  <UiModal title="Settings" size="lg" :layer="layer" :busy="!!busy" @close="emit('close')">
    <UiLoadState :state="state" :message="loadError" @retry="load" />
    <div v-if="state === 'ready' && settings" ref="body" class="space-y-5">
      <p v-if="!settings.can_edit" class="text-sm text-gray-700">
        Counts are due every {{ settings.count_day }}, next on {{ dayLabel(settings.next_due_date) }}. The site works {{ workDayNames }}. Each battery bar on Stock is {{ weeksText(settings.weeks_per_bar) }} of stock. Only a supervisor can change these or the closed days.
      </p>
      <template v-else>
        <div>
          <label for="supply-count-day" class="field-label">Counts are due every</label>
          <select id="supply-count-day" class="field sm:w-44" :value="site.draftOf('count_weekday')" @change="saveSite('count_weekday', ($event.target as HTMLSelectElement).value)">
            <option v-for="i in WEEK" :key="i" :value="String(i)">{{ WEEKDAY_NAMES[i] }}</option>
          </select>
          <p class="mt-1 text-[13px] text-gray-600">The next count is due {{ dayLabel(settings.next_due_date) }}. One already started keeps its day.</p>
          <UiSaveStatus v-if="site.stateOf('count_weekday') !== 'idle'" :state="site.stateOf('count_weekday')" :message="site.messageOf('count_weekday')" label="Count day" :retryable="site.retryableOf('count_weekday')" undoable @retry="site.retry('count_weekday')" @undo="site.undo('count_weekday')" />
        </div>

        <fieldset>
          <legend class="field-label">The site works on</legend>
          <div class="flex flex-wrap gap-1.5">
            <label
              v-for="i in WEEK"
              :key="i"
              class="flex min-h-[44px] cursor-pointer items-center gap-1 rounded-lg border px-2 text-sm font-medium focus-within:ring-2 focus-within:ring-blue-600 sm:min-h-[36px]"
              :class="workDays.includes(i) ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-gray-400 bg-white text-gray-800'"
            >
              <input type="checkbox" class="h-4 w-4" :checked="workDays.includes(i)" @change="toggleWorkDay(i, $event.target as HTMLInputElement)" />
              {{ WEEKDAY_NAMES[i]!.slice(0, 3) }}
            </label>
          </div>
          <p class="mt-1 text-[13px] text-gray-600">Supplies are only used on these days.</p>
          <UiSaveStatus v-if="site.stateOf('work_days') !== 'idle'" :state="site.stateOf('work_days')" :message="site.messageOf('work_days')" label="Working days" :retryable="site.retryableOf('work_days')" undoable @retry="site.retry('work_days')" @undo="site.undo('work_days')" />
        </fieldset>

        <div>
          <label for="supply-bar-weeks" class="field-label">Each battery bar on Stock is</label>
          <select id="supply-bar-weeks" class="field sm:w-44" :value="site.draftOf('weeks_per_bar')" @change="saveSite('weeks_per_bar', ($event.target as HTMLSelectElement).value)">
            <option v-for="n in BAR_WEEKS" :key="n" :value="String(n)">{{ capital(weeksText(n)) }}</option>
          </select>
          <p class="mt-1 text-[13px] text-gray-600">A full battery, {{ BATTERY_BARS }} bars, is {{ weeksText(Number(site.draftOf('weeks_per_bar')) * BATTERY_BARS) }} of stock or more. Orange is {{ weeksText(Number(site.draftOf('weeks_per_bar')) * LOW_BARS.orange) }} or less, red is {{ weeksText(Number(site.draftOf('weeks_per_bar')) * LOW_BARS.red) }} or less.</p>
          <UiSaveStatus v-if="site.stateOf('weeks_per_bar') !== 'idle'" :state="site.stateOf('weeks_per_bar')" :message="site.messageOf('weeks_per_bar')" label="Battery bar" :retryable="site.retryableOf('weeks_per_bar')" undoable @retry="site.retry('weeks_per_bar')" @undo="site.undo('weeks_per_bar')" />
        </div>
      </template>

      <!-- The longer lists, one open at a time -->
      <div class="panel divide-y divide-gray-200 overflow-hidden">
        <section>
          <h4>
            <button type="button" class="flex min-h-[52px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600" :aria-expanded="opened === 'closed'" @click="toggle('closed')">
              <span class="min-w-0 flex-1"><span class="block text-sm font-semibold text-gray-900">Closed days</span><span class="block text-[13px] text-gray-600">{{ nextClosed ? `Next: ${closedLabel(nextClosed.day)}, ${nextClosed.name}` : 'Holidays and shutdowns' }}</span></span>
              <span aria-hidden="true" class="text-gray-500" :class="opened === 'closed' ? 'rotate-90' : ''">›</span>
            </button>
          </h4>
          <div v-if="opened === 'closed'" class="px-4 pb-4">
            <p class="text-sm text-gray-700">Nothing is used and no count is late on a closed day, and Site Metrics counts nobody as absent.</p>
            <ul v-if="settings.closed_days.length" class="mt-2 divide-y divide-gray-200">
              <li v-for="d in settings.closed_days" :key="d.day" class="flex items-center gap-3 py-1.5 text-sm">
                <span class="min-w-0 flex-1 break-words text-gray-900">{{ closedLabel(d.day) }}<span class="block text-[13px] text-gray-600">{{ d.name }}</span></span>
                <button v-if="settings.can_edit" type="button" class="link" :aria-label="`Remove ${d.name}, ${closedLabel(d.day)}`" @click="removeClosed(d)">{{ busy === d.day ? 'Removing…' : 'Remove' }}</button>
              </li>
            </ul>
            <p v-else class="mt-2 text-sm text-gray-600">None yet.</p>
            <form v-if="settings.can_edit" class="mt-3 grid grid-cols-1 items-end gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]" novalidate @submit.prevent="addClosed">
              <div><label for="closed-day" class="field-label">Day</label><input id="closed-day" v-model="closing.day" type="date" class="field" /></div>
              <div><label for="closed-name" class="field-label">Name</label><input id="closed-name" v-model="closing.name" type="text" maxlength="60" placeholder="Thanksgiving" class="field" /></div>
              <button type="submit" class="btn-line">{{ busy === 'add-closed' ? 'Adding…' : 'Add' }}</button>
            </form>
            <p v-if="errors.closed" role="alert" class="form-error mt-2">{{ errors.closed }}</p>
          </div>
        </section>

        <section v-for="k in LISTS" :key="k.key">
          <h4>
            <button type="button" class="flex min-h-[52px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600" :aria-expanded="opened === k.key" @click="toggle(k.key)">
              <span class="min-w-0 flex-1"><span class="block text-sm font-semibold text-gray-900">{{ k.title }}</span><span class="block text-[13px] text-gray-600">{{ k.about }}</span></span>
              <span class="text-sm tabular-nums text-gray-600">{{ supplyOptions[k.key].length }}</span>
              <span aria-hidden="true" class="text-gray-500" :class="opened === k.key ? 'rotate-90' : ''">›</span>
            </button>
          </h4>
          <div v-if="opened === k.key" class="px-4 pb-4">
            <ul class="divide-y divide-gray-200">
              <li v-for="o in supplyOptions[k.key]" :key="o.id" class="flex flex-wrap items-center gap-x-3 gap-y-2 py-1.5 text-sm">
                <template v-if="renaming?.id === o.id">
                  <input v-model="renaming.name" type="text" :maxlength="k.max" :aria-label="`New name for ${o.name}`" data-rename class="field min-w-0 flex-1 basis-40" @keydown.enter.prevent="saveRename(o)" @keydown.esc.stop.prevent="stopRename(o)" />
                  <button type="button" class="btn-line" @click="saveRename(o)">{{ busy === o.id ? 'Saving…' : 'Save' }}</button>
                  <button type="button" class="link" @click="stopRename(o)">Cancel</button>
                  <p v-if="o.used" class="basis-full text-[13px] text-gray-600">This changes it on {{ usedText(o) }} too.</p>
                </template>
                <template v-else>
                  <span class="min-w-0 flex-1 break-words text-gray-900">{{ o.name }}<span v-if="o.used" class="block text-[13px] text-gray-600">used on {{ usedText(o) }}</span></span>
                  <button type="button" class="link" :data-option="o.id" :aria-label="`Rename ${o.name}`" @click="startRename(o)">Rename</button>
                  <button v-if="!o.used" type="button" class="link" :aria-label="`Remove ${o.name}`" @click="remove(o)">{{ busy === o.id ? 'Removing…' : 'Remove' }}</button>
                </template>
              </li>
              <li v-if="!supplyOptions[k.key].length" class="py-1.5 text-sm text-gray-600">None yet.</li>
            </ul>
            <form class="mt-2 flex gap-2" @submit.prevent="add(k.key)">
              <input v-model="adding[k.key]" type="text" :data-add="k.key" :maxlength="k.max" :placeholder="k.example" :aria-label="`Add to ${k.title}`" class="field flex-1" />
              <button type="submit" class="btn-line">{{ busy === `add-${k.key}` ? 'Adding…' : 'Add' }}</button>
            </form>
            <p class="mt-1 text-[13px] text-gray-600">Only one that isn't used can be removed.</p>
            <p v-if="errors[k.key]" role="alert" class="form-error mt-2">{{ errors[k.key] }}</p>
          </div>
        </section>
      </div>
    </div>

    <template #footer>
      <!-- Here, not a toast: on a phone those cover this window's buttons. -->
      <p class="min-w-0 flex-1 break-words text-sm font-medium text-green-800" role="status">{{ said }}</p>
      <button type="button" class="btn-main" :disabled="!!busy" @click="emit('close')">Done</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import { useSupplyData, type SupplyOption } from '~/composables/useSupplyData'
import { SUPPLY_OPTION_KINDS, type SupplyOptionKind } from '~/utils/supplyOptions'
import { BAR_WEEKS, BATTERY_BARS, LOW_BARS, WEEKDAY_NAMES, dayLabel, weeksText } from '~/utils/supplyMath'
import { countText, errorText } from '~/utils/supplyFormat'
import { toLocalISO } from '~/utils/localDate'

withDefaults(defineProps<{ layer?: 'normal' | 'top' }>(), { layer: 'normal' })
const emit = defineEmits<{
  close: []
  /** An entry was renamed, so an open supply or vendor form can follow it. */
  renamed: [{ kind: SupplyOptionKind; from: string; to: string }]
}>()

const { supplyOptions, settingsVersion, loadOptions, loadSupplies, loadVendors } = useSupplyData()

interface ClosedDay { day: string; name: string }
interface Settings { count_weekday: number; count_day: string; next_due_date: string; work_days: number[]; weeks_per_bar: number; closed_days: ClosedDay[]; can_edit: boolean }
const settings = ref<Settings | null>(null)

// Fresh on every open: what uses each entry changes as supplies are saved.
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const load = async () => {
  state.value = 'loading'
  try {
    const [, got] = await Promise.all([loadOptions(), $fetch<Settings>('/api/supply-settings')])
    settings.value = got
    site.init('count_weekday', String(got.count_weekday))
    site.init('work_days', daysKey(got.work_days))
    site.init('weeks_per_bar', String(got.weeks_per_bar))
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    loadError.value = errorText(err, "Couldn't load the settings.")
    state.value = 'error'
  }
}
onMounted(load)

/** One change at a time, so an older reply can't put back what a newer one changed. */
let last: Promise<unknown> = Promise.resolve()
const put = (body: Record<string, unknown>) => {
  const next = last.catch(() => {}).then(async () => {
    settings.value = await $fetch<Settings>('/api/supply-settings', { method: 'PUT', body })
    settingsVersion.value++
  })
  last = next
  return next
}

// ---- The count day, the working days and the battery: they save on their own (useBoxSave) ----------------------
const WEEK = [1, 2, 3, 4, 5, 6, 0]
const daysKey = (days: number[]) => WEEK.filter((i) => days.includes(i)).join()
type SiteBox = 'count_weekday' | 'work_days' | 'weeks_per_bar'
const BOX_LABEL: Record<SiteBox, string> = { count_weekday: 'the count day', work_days: 'the working days', weeks_per_bar: 'the battery bar' }
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1)
const site = useBoxSave<string>({
  namespace: 'supply-settings',
  label: (key) => BOX_LABEL[key as SiteBox],
  save: (key, value) => put({ [key]: key === 'work_days' ? value.split(',').map(Number) : Number(value) }),
})
const saveSite = (key: SiteBox, value: string) => {
  site.setDraft(key, value)
  site.commit(key)
}
const workDays = computed(() => (site.draftOf('work_days') ?? '').split(',').map(Number))
const workDayNames = computed(() => WEEK.filter((i) => settings.value?.work_days.includes(i)).map((i) => WEEKDAY_NAMES[i]).join(', '))
const toggleWorkDay = (day: number, box: HTMLInputElement) => {
  const next = box.checked ? [...workDays.value, day] : workDays.value.filter((d) => d !== day)
  if (next.length) return saveSite('work_days', daysKey(next))
  box.checked = true
  site.invalid('work_days', 'Keep at least one day.')
}

// ---- The longer lists -------------------------------------------------------------------------------
type Part = 'closed' | SupplyOptionKind
const TITLES: Record<SupplyOptionKind, { title: string; about: string; example: string }> = {
  uom: { title: 'Units', about: 'What supplies are counted and sold in', example: 'tube' },
  category: { title: 'Categories', about: 'How supplies are grouped', example: 'New category' },
  order_method: { title: 'Ways to order', about: 'How each vendor takes orders', example: 'Phone' },
}
const LISTS = SUPPLY_OPTION_KINDS.map((k) => ({ ...k, ...TITLES[k.key] }))
const opened = ref<Part | ''>('')
const toggle = (part: Part) => {
  opened.value = opened.value === part ? '' : part
  errors[part] = ''
  renaming.value = null
}
const errors = reactive<Record<Part, string>>({ closed: '', uom: '', category: '', order_method: '' })

/**
 * What's being saved: an entry's id, a closed day, `add-…`. Nothing is disabled meanwhile,
 * because a disabled control drops the keyboard's place; a second press just does nothing.
 */
const busy = ref('')
/** What the last change did. */
const said = ref('')
const body = ref<HTMLElement | null>(null)
/** `focus` is where the keyboard goes after, when the control just used is gone from the screen. */
const run = async (what: string, part: Part, fallback: string, work: () => Promise<unknown>, focus: string) => {
  if (busy.value) return
  busy.value = what
  errors[part] = said.value = ''
  try {
    await work()
    await nextTick()
    body.value?.querySelector<HTMLElement>(focus)?.focus()
  } catch (err: any) {
    errors[part] = errorText(err, fallback)
  } finally {
    busy.value = ''
  }
}

// ---- Closed days --------------------------------------------------------------------------------------
const today = toLocalISO(new Date())
/** "Fri, Jan 1", with the year when it isn't this one. */
const closedLabel = (day: string) => dayLabel(day) + (day.slice(0, 4) === today.slice(0, 4) ? '' : `, ${day.slice(0, 4)}`)
const nextClosed = computed(() => settings.value?.closed_days.find((d) => d.day >= today) ?? null)
const closing = reactive({ day: '', name: '' })
const addClosed = () => run('add-closed', 'closed', 'The closed day was not added.', async () => {
  await put({ add_closed_day: { ...closing } })
  said.value = `Added ${closing.name.trim()}, ${closedLabel(closing.day)}.`
  Object.assign(closing, { day: '', name: '' })
}, '#closed-day')
// No confirm: adding it back is one step.
const removeClosed = (d: ClosedDay) => run(d.day, 'closed', `${d.name} was not removed.`, async () => {
  await put({ remove_closed_day: d.day })
  said.value = `Removed ${d.name}.`
}, '#closed-day')

// ---- Units, categories, ways to order ----------------------------------------------------------------
/** "2 supplies" / "1 vendor": what an entry is used on. */
const usedText = (o: SupplyOption) => (o.kind === 'order_method' ? countText(o.used, 'vendor') : countText(o.used, 'supply', 'supplies'))
const adding = reactive<Record<SupplyOptionKind, string>>({ uom: '', category: '', order_method: '' })
const add = (kind: SupplyOptionKind) => {
  const name = adding[kind].trim()
  if (!name) return
  return run(`add-${kind}`, kind, `"${name}" was not added.`, async () => {
    await $fetch('/api/supply-options', { method: 'POST', body: { kind, name } })
    adding[kind] = ''
    said.value = `Added "${name}".`
    settingsVersion.value++
    await loadOptions().catch(load)
  }, `[data-add="${kind}"]`)
}

const renaming = ref<{ id: string; name: string } | null>(null)
const startRename = (o: SupplyOption) => {
  errors[o.kind] = ''
  renaming.value = { id: o.id, name: o.name }
  nextTick(() => body.value?.querySelector<HTMLInputElement>('[data-rename]')?.select())
}
const stopRename = (o: SupplyOption) => {
  renaming.value = null
  nextTick(() => body.value?.querySelector<HTMLElement>(`[data-option="${o.id}"]`)?.focus())
}
const saveRename = (o: SupplyOption) => {
  const name = renaming.value?.name.trim() ?? ''
  if (!name) return
  if (name === o.name) return stopRename(o)
  return run(o.id, o.kind, `"${o.name}" was not renamed.`, async () => {
    const r = await $fetch<{ from: string; to: string; kind: SupplyOptionKind; changed: number; changed_text: string }>(
      `/api/supply-options/${o.id}`, { method: 'PUT', body: { name } }
    )
    renaming.value = null
    said.value = `Renamed "${r.from}" to "${r.to}"${r.changed ? ` on ${r.changed_text}` : ''}.`
    emit('renamed', { kind: r.kind, from: r.from, to: r.to })
    settingsVersion.value++
    // The rows that use it now carry the new name.
    await Promise.all([loadOptions(), r.changed ? (r.kind === 'order_method' ? loadVendors() : loadSupplies()) : null]).catch(load)
  }, `[data-option="${o.id}"]`)
}
// An entry nothing uses holds no data, so it goes without a confirm; adding it back is one step.
const remove = (o: SupplyOption) => run(o.id, o.kind, `"${o.name}" was not removed.`, async () => {
  await $fetch(`/api/supply-options/${o.id}`, { method: 'DELETE' })
  said.value = `Removed "${o.name}".`
  settingsVersion.value++
  await loadOptions().catch(load)
}, `[data-add="${o.kind}"]`)
</script>
