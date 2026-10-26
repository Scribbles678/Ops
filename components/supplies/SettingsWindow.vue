<!--
  Supplies → Settings (docs/SUPPLIES.md): the site's weekly count day and the days it
  works (Supervisors and Super Admins change them; the coordinator sees them —
  migrations 034, 039), and the site's own choices for the supply window's dropdowns —
  Unit of measure and Category
  (supply_options, migration 033). Everything saves at once and goes into the change
  log. Renaming an option renames it on every supply that uses it; an option in use
  can't be removed. Opened from the Supplies tab and from the supply window
  (layer="top" there, so it sits above it).
-->
<template>
  <UiModal title="Supply settings" size="lg" :layer="layer" :busy="!!busy" @close="emit('close')">
    <p class="text-sm text-gray-600">
      This site's Supplies settings. Changes save as you make them.
    </p>
    <p v-if="state === 'loading'" class="mt-4 text-sm text-gray-500">Loading…</p>
    <div v-else-if="state === 'error'" role="alert" class="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
      <p class="text-red-700">Couldn't load the lists: {{ loadError }}</p>
      <button type="button" class="mt-2 font-medium text-red-700 underline" @click="load()">Retry</button>
    </div>

    <template v-else>
      <!-- The weekly count day: Supervisors only -->
      <section v-if="countDay" class="mt-5" aria-labelledby="supply-settings-count">
        <h4 id="supply-settings-count" class="text-sm font-semibold text-gray-900">Weekly count</h4>
        <div v-if="countDay.can_edit" class="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-700">
          <label for="supply-count-day">Counts are due every</label>
          <select
            id="supply-count-day"
            :value="countDay.count_weekday"
            :disabled="!!busy"
            class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm"
            @change="saveCountDay(Number(($event.target as HTMLSelectElement).value))"
          >
            <option v-for="(name, i) in WEEKDAY_NAMES" :key="name" :value="i">{{ name }}</option>
          </select>
          <span v-if="busy === 'count-day'" class="text-xs text-gray-500">Saving…</span>
        </div>
        <p v-else class="mt-2 text-sm text-gray-700">
          Counts are due every <span class="font-semibold">{{ countDay.count_day }}</span>. Only a supervisor can change this.
        </p>
        <p class="mt-1 text-xs text-gray-500">
          The next count is due {{ dayLabel(countDay.next_due_date) }}.<template v-if="countDay.can_edit"> A new day starts with its next date on the calendar;
          a count already started keeps its due day.</template>
        </p>
        <p v-if="countDayError" role="alert" class="mt-1 text-sm text-red-700">{{ countDayError }}</p>
      </section>

      <!-- The days the site works: usage, projections and lead times count these (migration 039) -->
      <section v-if="countDay" class="mt-5" aria-labelledby="supply-settings-workdays">
        <h4 id="supply-settings-workdays" class="text-sm font-semibold text-gray-900">Days the site works</h4>
        <fieldset v-if="countDay.can_edit" class="mt-2">
          <legend class="sr-only">Days the site works</legend>
          <div class="flex flex-wrap gap-2">
            <label
              v-for="i in WEEK_ORDER"
              :key="i"
              class="flex min-h-[2.5rem] cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm"
              :class="countDay.work_days.includes(i) ? 'border-blue-600 bg-blue-50 text-blue-900' : 'border-gray-300 bg-white text-gray-700'"
            >
              <input
                type="checkbox"
                :checked="countDay.work_days.includes(i)"
                :disabled="!!busy || (countDay.work_days.length === 1 && countDay.work_days.includes(i))"
                @change="toggleWorkDay(i)"
              />
              {{ WEEKDAY_NAMES[i]!.slice(0, 3) }}
            </label>
          </div>
          <span v-if="busy === 'work-days'" class="text-xs text-gray-500">Saving…</span>
        </fieldset>
        <p v-else class="mt-2 text-sm text-gray-700">
          {{ workDayList }}. Only a supervisor can change this.
        </p>
        <p class="mt-1 text-xs text-gray-500">Supplies are used on these days only: what a count should find, run-out dates, order-by dates and vendor lead times count them.</p>
        <p v-if="workDaysError" role="alert" class="mt-1 text-sm text-red-700">{{ workDaysError }}</p>
      </section>

      <section v-for="k in SUPPLY_OPTION_KINDS" :key="k.key" class="mt-5" :aria-labelledby="`supply-lists-${k.key}`">
        <h4 :id="`supply-lists-${k.key}`" class="text-sm font-semibold text-gray-900">{{ k.plural }}</h4>
        <ul class="mt-2 max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-md border border-gray-200">
          <li v-for="o in supplyOptions[k.key]" :key="o.id" class="flex items-center gap-2 px-3 py-2 text-sm">
            <template v-if="renaming?.id === o.id">
              <input
                v-model="renaming.name"
                type="text"
                :maxlength="k.max"
                :aria-label="`New name for ${o.name}`"
                data-rename
                class="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1"
                @keydown.enter.prevent="saveRename(o)"
                @keydown.esc.stop.prevent="renaming = null"
              />
              <button
                type="button"
                :disabled="!!busy || !renaming.name.trim()"
                class="font-medium text-blue-600 hover:text-blue-900 disabled:opacity-50"
                @click="saveRename(o)"
              >{{ busy === o.id ? 'Saving…' : 'Save' }}</button>
              <button type="button" :disabled="!!busy" class="text-gray-600 hover:text-gray-900" @click="renaming = null">Cancel</button>
            </template>
            <template v-else>
              <span class="min-w-0 flex-1 text-gray-900">{{ o.name }}</span>
              <span class="whitespace-nowrap text-xs text-gray-500">{{ usedText(o.used, k.key) }}</span>
              <button type="button" :disabled="!!busy" class="text-blue-600 hover:text-blue-900 disabled:opacity-50" :aria-label="`Rename ${o.name}`" @click="startRename(o)">Rename</button>
              <button
                type="button"
                :disabled="!!busy || o.used > 0"
                :title="o.used ? `${usedText(o.used, k.key)} — rename it, or change ${o.used === 1 ? 'that one' : 'those'} first` : undefined"
                class="text-red-600 hover:text-red-900 disabled:cursor-not-allowed disabled:opacity-40"
                :aria-label="`Remove ${o.name}`"
                @click="remove(o)"
              >{{ busy === o.id ? 'Removing…' : 'Remove' }}</button>
            </template>
          </li>
          <li v-if="!supplyOptions[k.key].length" class="px-3 py-2 text-sm text-gray-500">None yet.</li>
        </ul>
        <p v-if="renamingIn(k.key)?.used" class="mt-1 text-xs text-gray-500">
          Renaming changes it on the {{ usedText(renamingIn(k.key)!.used, k.key) }} too.
        </p>
        <form class="mt-2 flex gap-2" @submit.prevent="add(k.key)">
          <input
            v-model="adding[k.key]"
            type="text"
            :maxlength="k.max"
            :placeholder="PLACEHOLDER[k.key]"
            :aria-label="`New ${k.label.toLowerCase()}`"
            class="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            :disabled="!!busy || !adding[k.key].trim()"
            class="rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
          >{{ busy === `add-${k.key}` ? 'Adding…' : 'Add' }}</button>
        </form>
        <p v-if="errors[k.key]" role="alert" class="mt-1 text-sm text-red-700">{{ errors[k.key] }}</p>
      </section>
    </template>

    <template #footer>
      <button type="button" :disabled="!!busy" class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50" @click="emit('close')">Done</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import { useSupplyData, type SupplyOption } from '~/composables/useSupplyData'
import { SUPPLY_OPTION_KINDS, type SupplyOptionKind } from '~/utils/supplyOptions'
import { WEEKDAY_NAMES, dayLabel } from '~/utils/supplyMath'

withDefaults(defineProps<{ layer?: 'normal' | 'top' }>(), { layer: 'normal' })
const emit = defineEmits<{
  close: []
  /** An option was renamed, so an open supply or vendor form can follow it. */
  renamed: [{ kind: SupplyOptionKind; from: string; to: string }]
}>()

const { supplyOptions, settingsVersion, loadOptions, loadSupplies, loadVendors } = useSupplyData()
const toast = useToast()
const errorText = (err: any, fallback: string) => err?.data?.message || err?.message || fallback
/** "2 supplies" / "1 vendor" — what each list is used on. */
const usedText = (n: number, kind: SupplyOptionKind) =>
  !n ? 'not used' : kind === 'order_method' ? `${n} vendor${n === 1 ? '' : 's'}` : `${n} suppl${n === 1 ? 'y' : 'ies'}`
const PLACEHOLDER: Record<SupplyOptionKind, string> = { uom: 'New unit, e.g. tube', category: 'New category', order_method: 'New way to order, e.g. Phone' }

interface CountDay { count_weekday: number; count_day: string; next_due_date: string; work_days: number[]; can_edit: boolean }
const countDay = ref<CountDay | null>(null)

// Fresh on every open: the "used by" counts change as supplies are saved.
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const load = async () => {
  state.value = 'loading'
  try {
    const [, settings] = await Promise.all([loadOptions(), $fetch<CountDay>('/api/supply-settings')])
    countDay.value = settings
    state.value = 'ready'
  } catch (err: any) {
    loadError.value = errorText(err, 'unknown error')
    state.value = 'error'
  }
}
onMounted(load)

/** The option id being saved, `add-uom` / `add-category`, or `count-day`; one at a time. */
const busy = ref('')
const countDayError = ref('')

const saveCountDay = async (weekday: number) => {
  if (!countDay.value || weekday === countDay.value.count_weekday) return
  const was = countDay.value.count_weekday
  busy.value = 'count-day'
  countDayError.value = ''
  try {
    countDay.value = await $fetch<CountDay>('/api/supply-settings', { method: 'PUT', body: { count_weekday: weekday } })
    toast.success(`Counts are now due every ${countDay.value.count_day}.`)
    settingsVersion.value++
  } catch (err: any) {
    countDayError.value = errorText(err, 'The count day was not changed.')
    // Put the select back on the saved day.
    countDay.value = { ...countDay.value, count_weekday: was }
  } finally {
    busy.value = ''
  }
}
// ---- Days the site works ------------------------------------------------------------------
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
const workDaysError = ref('')
const workDayList = computed(() => WEEK_ORDER.filter((i) => countDay.value?.work_days.includes(i)).map((i) => WEEKDAY_NAMES[i]).join(', '))
const toggleWorkDay = async (day: number) => {
  if (!countDay.value) return
  const was = countDay.value.work_days
  const next = was.includes(day) ? was.filter((d) => d !== day) : [...was, day]
  if (!next.length) return
  busy.value = 'work-days'
  workDaysError.value = ''
  countDay.value = { ...countDay.value, work_days: next }
  try {
    countDay.value = await $fetch<CountDay>('/api/supply-settings', { method: 'PUT', body: { work_days: next } })
    toast.success('Working days saved.')
    settingsVersion.value++
  } catch (err: any) {
    workDaysError.value = errorText(err, 'The working days were not changed.')
    countDay.value = { ...countDay.value, work_days: was }
  } finally {
    busy.value = ''
  }
}

const errors = reactive<Record<SupplyOptionKind, string>>({ uom: '', category: '', order_method: '' })
const adding = reactive<Record<SupplyOptionKind, string>>({ uom: '', category: '', order_method: '' })

const add = async (kind: SupplyOptionKind) => {
  const name = adding[kind].trim()
  if (!name) return
  busy.value = `add-${kind}`
  errors[kind] = ''
  try {
    await $fetch('/api/supply-options', { method: 'POST', body: { kind, name } })
    adding[kind] = ''
    toast.success(`Added "${name}".`)
    await loadOptions().catch(() => load())
  } catch (err: any) {
    errors[kind] = errorText(err, `"${name}" was not added.`)
  } finally {
    busy.value = ''
  }
}

const renaming = ref<{ id: string; name: string } | null>(null)
const renamingIn = (kind: SupplyOptionKind) => supplyOptions.value[kind].find((o) => o.id === renaming.value?.id)
const startRename = (o: SupplyOption) => {
  errors[o.kind] = ''
  renaming.value = { id: o.id, name: o.name }
  nextTick(() => document.querySelector<HTMLInputElement>('[data-rename]')?.select())
}
const saveRename = async (o: SupplyOption) => {
  const name = renaming.value?.name.trim() ?? ''
  if (!name || busy.value) return
  if (name === o.name) { renaming.value = null; return }
  busy.value = o.id
  errors[o.kind] = ''
  try {
    const r = await $fetch<{ from: string; to: string; kind: SupplyOptionKind; changed: number; changed_text: string }>(
      `/api/supply-options/${o.id}`, { method: 'PUT', body: { name } }
    )
    renaming.value = null
    toast.success(`Renamed "${r.from}" to "${r.to}"${r.changed ? ` on ${r.changed_text}` : ''}.`)
    emit('renamed', { kind: r.kind, from: r.from, to: r.to })
    // The rows that use it now carry the new name.
    await Promise.all([loadOptions(), r.changed ? (r.kind === 'order_method' ? loadVendors() : loadSupplies()) : null]).catch(() => load())
  } catch (err: any) {
    errors[o.kind] = errorText(err, `"${o.name}" was not renamed.`)
  } finally {
    busy.value = ''
  }
}

// An option nothing uses holds no data, so it goes without a confirm; adding it back is one step.
const remove = async (o: SupplyOption) => {
  busy.value = o.id
  errors[o.kind] = ''
  try {
    await $fetch(`/api/supply-options/${o.id}`, { method: 'DELETE' })
    toast.success(`Removed "${o.name}".`)
    await loadOptions().catch(() => load())
  } catch (err: any) {
    errors[o.kind] = errorText(err, `"${o.name}" was not removed.`)
  } finally {
    busy.value = ''
  }
}
</script>
