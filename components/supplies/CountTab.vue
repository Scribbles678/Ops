<template>
  <section class="space-y-6" aria-labelledby="count-title">
    <div v-if="state === 'loading'" class="rounded-lg bg-white p-6 text-center text-gray-500 shadow">Loading counts…</div>
    <div v-else-if="state === 'error'" role="alert" class="rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
      <p class="text-red-700">Couldn't load the counts: {{ loadError }}</p>
      <button type="button" class="mt-2 font-medium text-red-700 underline" @click="load()">Retry</button>
    </div>

    <template v-else>
      <!-- A count in progress -->
      <div v-if="current" class="rounded-lg bg-white p-6 shadow">
        <div class="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 id="count-title" class="text-lg font-semibold text-gray-900">Weekly count · due {{ dayLabel(current.due_date) }}</h2>
            <p class="mt-1 text-sm text-gray-500">
              Counts are due every {{ list!.count_day }}<button v-if="canChangeDay" type="button" class="ml-1 text-blue-600 underline hover:text-blue-800" @click="settingsOpen = true">change</button>.
              Started {{ dayLabel(current.count_date) }} by {{ current.started_by_name || 'someone' }}. Each number saves as you enter it.
              Expected = last count + deliveries since − daily usage × working days.
            </p>
          </div>
          <div class="min-w-[16rem]">
            <div class="flex justify-between text-sm text-gray-700">
              <span class="font-semibold">{{ countedLines }} of {{ current.lines.length }} counted</span>
              <span>{{ current.lines.length - countedLines }} to go<template v-if="missingNotes"> · {{ missingNotes }} need{{ missingNotes === 1 ? 's' : '' }} a note</template></span>
            </div>
            <div class="mt-1.5 h-2 rounded-full bg-blue-100">
              <div class="h-2 rounded-full" :class="current.finished_at ? 'bg-emerald-600' : 'bg-blue-600'" :style="{ width: `${current.lines.length ? (countedLines / current.lines.length) * 100 : 0}%` }"></div>
            </div>
          </div>
        </div>

        <!-- No Finish step: the count completes itself (server/utils/supplyCounts.ts settleCount) -->
        <p v-if="current.finished_at" role="status" class="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span class="font-semibold">Complete</span> — every supply counted{{ isLateCount(current) ? '' : ' on time' }},
          {{ dayLabel(current.finished_on!) }}<template v-if="current.finished_by_name"> by {{ current.finished_by_name }}</template><span v-if="isLateCount(current)" class="font-medium text-orange-800"> (late — due {{ dayLabel(current.due_date) }})</span>.
          A number can still be corrected until the next count starts; every change is kept.
        </p>
        <p v-else class="mb-4 text-sm text-gray-500">
          The count completes on its own once every supply is counted and each one more than 10% from expected has a note.
        </p>
        <p v-if="toOrderSoFar.supplies" role="status" class="mb-4 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <span class="font-semibold">To order so far:</span> {{ toOrderSoFar.supplies }} suppl{{ toOrderSoFar.supplies === 1 ? 'y' : 'ies' }}
          from {{ toOrderSoFar.vendors }} vendor{{ toOrderSoFar.vendors === 1 ? '' : 's' }}, counted at or below min.
          <NuxtLink to="/supplies?tab=orders" class="font-medium underline hover:text-blue-700">Review and place them on the Orders tab</NuxtLink>
        </p>

        <!-- Pick a vendor (each says how far along it is), find a supply, or hide what's counted -->
        <div ref="sheetTop" class="mb-4 flex scroll-mt-4 flex-wrap items-end gap-3">
          <label class="flex min-w-[16rem] flex-col gap-1 text-xs text-gray-600">Vendor
            <select id="count-vendor" v-model="vendorId" class="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900">
              <option value="">All vendors · {{ countedLines }} of {{ lines.length }} counted</option>
              <option v-for="v in vendorStats" :key="v.id" :value="v.id">{{ v.name }} · {{ v.done }} of {{ v.total }} counted{{ vendorLeft(v) ? '' : ' ✓' }}</option>
            </select>
          </label>
          <label class="flex w-full max-w-xs flex-col gap-1 text-xs text-gray-600">Find a supply
            <input v-model="find" type="search" :placeholder="picked ? 'Supply name' : 'Supply or vendor name'" class="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900" />
          </label>
          <label class="flex items-center gap-2 py-2 text-sm text-gray-700" title="Hides supplies already counted; one that still needs a note stays">
            <input id="count-only-left" v-model="onlyLeft" type="checkbox" class="h-4 w-4 rounded border-gray-300" />
            Only not counted
          </label>
        </div>

        <!-- All vendors, nothing searched: how far along each vendor is -->
        <div v-if="overview" class="relative overflow-x-auto rounded-lg border border-gray-200">
          <table class="min-w-full text-sm">
            <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
              <tr>
                <th scope="col" class="px-4 py-2">Vendor</th>
                <th scope="col" class="px-4 py-2">Counted this week</th>
                <th scope="col" class="px-4 py-2"><span class="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="v in shownVendors" :key="v.id">
                <td class="px-4 py-3 font-medium text-gray-900">{{ v.name }}</td>
                <td class="px-4 py-3">
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span class="w-24 whitespace-nowrap" :class="vendorLeft(v) ? 'text-gray-700' : 'font-medium text-emerald-700'">{{ vendorLeft(v) ? '' : '✓ ' }}{{ v.done }} of {{ v.total }}</span>
                    <div class="h-2 w-40 rounded-full bg-gray-100" aria-hidden="true">
                      <div class="h-2 rounded-full" :class="vendorLeft(v) ? 'bg-blue-600' : 'bg-emerald-600'" :style="{ width: share(v.done, v.total) }"></div>
                    </div>
                    <span v-if="v.needNote" class="text-xs font-medium text-orange-800">{{ v.needNote }} need{{ v.needNote === 1 ? 's' : '' }} a note</span>
                  </div>
                </td>
                <td class="px-4 py-3 text-right">
                  <button
                    type="button"
                    class="rounded-md border px-3 py-1.5 text-sm font-medium"
                    :class="vendorLeft(v) ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700' : 'border-gray-300 text-gray-700 hover:bg-gray-50'"
                    :aria-label="`${vendorLeft(v) ? 'Count' : 'View'} ${v.name}`"
                    @click="pick(v.id)"
                  >{{ vendorLeft(v) ? 'Count' : 'View' }}</button>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="!shownVendors.length" class="px-4 py-4 text-center text-gray-500">Every vendor is counted.</p>
        </div>

        <!-- One vendor's supplies, or what Find matches across vendors -->
        <template v-else>
          <div v-for="group in groups" :key="group.id" class="mb-4 overflow-hidden rounded-lg border border-gray-200">
            <div class="flex items-center justify-between bg-gray-50 px-4 py-2 text-sm">
              <span class="font-semibold text-gray-900">{{ group.vendor }}</span>
              <span :class="vendorLeft(statOf(group.id)) ? 'text-gray-600' : 'text-emerald-700'">{{ statOf(group.id).done }} of {{ statOf(group.id).total }} counted</span>
            </div>
            <div class="overflow-x-auto">
              <!-- Fixed widths, so the columns line up from one vendor's table to the next -->
              <table class="w-full min-w-[46rem] table-fixed text-sm">
                <thead class="text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  <tr>
                    <th scope="col" class="w-[30%] px-4 py-2">Supply</th>
                    <th scope="col" class="w-[11%] px-4 py-2 text-right">Expected</th>
                    <th scope="col" class="w-[17%] px-4 py-2">Counted</th>
                    <th scope="col" class="w-[12%] px-4 py-2 text-right">Difference</th>
                    <th scope="col" class="w-[30%] px-4 py-2">Note</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-gray-100">
                  <template v-for="l in group.lines" :key="l.id">
                    <tr class="align-top" :class="needsNote(l) && !l.note ? 'bg-amber-50' : ''">
                      <td class="px-4 py-2">
                        <span class="font-medium text-gray-900">{{ l.supply_name }}</span>
                        <span class="block text-xs text-gray-500">min {{ qty(l.min_qty) }} · max {{ qty(l.max_qty) }} · {{ l.uom }}</span>
                      </td>
                      <td class="whitespace-nowrap px-4 py-2 text-right">{{ l.expected_qty == null ? '—' : qty(l.expected_qty) }}</td>
                      <td class="px-4 py-2">
                        <input
                          :id="`count-${l.id}`"
                          type="number"
                          min="0"
                          step="any"
                          inputmode="decimal"
                          :value="typing[l.id] ?? countText(l.id)"
                          :aria-label="`Counted, ${l.supply_name}`"
                          :aria-invalid="counts.stateOf(l.id) === 'error' || undefined"
                          class="w-24 rounded border border-gray-300 px-2 py-1 text-right focus:outline-none focus:ring-1 focus:ring-blue-500"
                          @input="onInput(l.id, $event)"
                          @change="commitCount(l, $event)"
                          @blur="onBlur(l.id)"
                        />
                        <button
                          v-if="l.case_pack"
                          type="button"
                          class="ml-2 text-xs text-blue-600 hover:text-blue-800"
                          :aria-expanded="packsFor === l.id"
                          @click="togglePacks(l)"
                        >In packs</button>
                        <div class="mt-1 max-w-[10rem]">
                          <UiSaveStatus
                            :state="counts.stateOf(l.id)"
                            :message="counts.messageOf(l.id)"
                            :label="`Count for ${l.supply_name}`"
                            :retryable="counts.retryableOf(l.id)"
                            undoable
                            @retry="counts.retry(l.id)"
                            @undo="undoCount(l.id)"
                          />
                        </div>
                        <div v-if="l.counted_qty != null" class="mt-1 flex flex-wrap gap-1">
                          <span
                            v-if="l.first_counted_on"
                            class="inline-block rounded-full px-2 text-[11px] font-semibold"
                            :class="lineOnTime(l) ? 'bg-emerald-100 text-emerald-800' : 'bg-orange-100 text-orange-800'"
                            :title="`Counted ${dayLabel(l.first_counted_on)}; due ${dayLabel(current.due_date)}`"
                          >{{ lineOnTime(l) ? 'On time' : 'Late' }}</span>
                          <span v-if="l.counted_qty < l.min_qty" class="inline-block rounded-full bg-orange-100 px-2 text-[11px] font-semibold text-orange-800">Below min</span>
                          <span v-else-if="l.counted_qty > l.max_qty" class="inline-block rounded-full bg-gray-100 px-2 text-[11px] font-semibold text-gray-700">Over max</span>
                          <NuxtLink
                            v-if="l.to_order_qty"
                            to="/supplies?tab=orders"
                            class="inline-block rounded-full bg-blue-100 px-2 text-[11px] font-semibold text-blue-800 hover:bg-blue-200"
                            title="On the Orders tab's To order list"
                          >To order: {{ orderQtyText(l.to_order_qty, l) }}</NuxtLink>
                        </div>
                      </td>
                      <td class="whitespace-nowrap px-4 py-2 text-right" :class="needsNote(l) ? 'font-semibold text-orange-800' : 'text-gray-700'">
                        {{ difference(l) }}
                      </td>
                      <td class="px-4 py-2">
                        <template v-if="needsNote(l) || l.note">
                          <label :for="`note-${l.id}`" class="block text-xs" :class="needsNote(l) && !l.note ? 'font-medium text-orange-800' : 'text-gray-500'">
                            {{ needsNote(l) ? 'More than 10% off: why?' : 'Note' }}
                          </label>
                          <input
                            :id="`note-${l.id}`"
                            type="text"
                            maxlength="500"
                            :value="notes.draftOf(l.id) ?? ''"
                            class="w-full rounded border border-gray-300 px-2 py-1 text-sm"
                            @input="notes.setDraft(l.id, ($event.target as HTMLInputElement).value)"
                            @change="commitNote(l)"
                          />
                          <div class="mt-1"><UiSaveStatus :state="notes.stateOf(l.id)" :message="notes.messageOf(l.id)" :label="`Note for ${l.supply_name}`" :retryable="notes.retryableOf(l.id)" @retry="notes.retry(l.id)" /></div>
                        </template>
                      </td>
                    </tr>
                    <!-- Count in packs: pallets + cases + loose, added up into the box (supplies with a case size) -->
                    <tr v-if="packsFor === l.id" class="bg-blue-50/50">
                      <td colspan="5" class="px-4 pb-3 pt-1">
                        <div class="flex flex-wrap items-end gap-3 text-xs text-gray-700" role="group" :aria-label="`Count ${l.supply_name} in packs`">
                          <label v-if="l.pallet_cases" class="flex flex-col gap-1">Pallets <span class="text-gray-500">× {{ qty(palletSize(l)) }} {{ l.uom }}</span>
                            <input v-model="packs.pallets" type="number" min="0" step="1" inputmode="numeric" class="w-20 rounded border border-gray-300 px-2 py-1 text-right text-sm" />
                          </label>
                          <label class="flex flex-col gap-1">Cases <span class="text-gray-500">× {{ qty(l.case_pack!) }} {{ l.uom }}</span>
                            <input v-model="packs.cases" type="number" min="0" step="1" inputmode="numeric" class="w-20 rounded border border-gray-300 px-2 py-1 text-right text-sm" />
                          </label>
                          <label class="flex flex-col gap-1">Loose <span class="text-gray-500">{{ l.uom }}</span>
                            <input v-model="packs.loose" type="number" min="0" step="any" inputmode="decimal" class="w-20 rounded border border-gray-300 px-2 py-1 text-right text-sm" />
                          </label>
                          <p class="pb-1.5 text-sm font-semibold text-gray-900">= {{ packsValue(l) == null ? '—' : `${qty(packsValue(l)!)} ${l.uom}` }}</p>
                          <div class="flex gap-2 pb-0.5">
                            <button type="button" :disabled="packsValue(l) == null" class="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50" @click="usePacks(l)">Use {{ packsValue(l) == null ? '' : qty(packsValue(l)!) }}</button>
                            <button type="button" class="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50" @click="packsFor = null">Cancel</button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  </template>
                </tbody>
              </table>
            </div>
          </div>
          <p v-if="!groups.length" class="py-4 text-center text-gray-500">{{ emptyText }}</p>
          <div v-if="picked" class="flex flex-wrap items-center justify-between gap-3">
            <button type="button" class="text-sm text-blue-600 hover:text-blue-800" @click="pick('')">← All vendors</button>
            <button
              v-if="nextVendor"
              type="button"
              class="rounded-md border border-blue-600 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50"
              @click="pick(nextVendor.id)"
            >Next: {{ nextVendor.name }} · {{ nextVendor.done }} of {{ nextVendor.total }} counted →</button>
          </div>
        </template>
      </div>

      <!-- No count for this week yet -->
      <div v-else class="rounded-lg bg-white p-6 shadow">
        <h2 id="count-title" class="text-lg font-semibold text-gray-900">Weekly count</h2>
        <p class="mt-2 text-sm text-gray-700">
          Counts are due every {{ list!.count_day }}<button v-if="canChangeDay" type="button" class="ml-1 text-blue-600 underline hover:text-blue-800" @click="settingsOpen = true">change</button>.
          This week's is due <span class="font-semibold">{{ dayLabel(list!.due_date) }}</span><span v-if="list!.today > list!.due_date" class="font-medium text-orange-800"> and hasn't been started</span>.
        </p>
        <p v-if="startError" role="alert" class="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ startError }}</p>
        <button
          type="button"
          :disabled="starting"
          class="mt-3 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          @click="start"
        >{{ starting ? 'Starting…' : "Start this week's count" }}</button>
        <p class="mt-2 text-xs text-gray-500">It lists every active supply, with what each is expected to be. A supply added while it's under way joins it.</p>
      </div>

      <!-- Past counts -->
      <div class="rounded-lg bg-white p-6 shadow">
        <h2 class="text-lg font-semibold text-gray-900">Past counts</h2>
        <p v-if="!finished.length" class="mt-2 text-sm text-gray-500">None yet.</p>
        <div v-else class="relative mt-3 overflow-x-auto">
          <table class="min-w-full divide-y divide-gray-200 text-sm">
            <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
              <tr>
                <th scope="col" class="px-4 py-2">Due</th>
                <th scope="col" class="px-4 py-2">Completed</th>
                <th scope="col" class="px-4 py-2">By</th>
                <th scope="col" class="px-4 py-2">On time?</th>
                <th scope="col" class="px-4 py-2 text-right">Supplies</th>
                <th scope="col" class="px-4 py-2 text-right">&gt;10% off</th>
                <th scope="col" class="px-4 py-2"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-gray-100">
              <tr v-for="c in finished" :key="c.id" :class="isLateCount(c) ? 'bg-orange-50' : ''">
                <td class="whitespace-nowrap px-4 py-2">{{ dayLabel(c.due_date) }}</td>
                <td class="whitespace-nowrap px-4 py-2">{{ dayLabel(c.finished_on!) }}</td>
                <td class="whitespace-nowrap px-4 py-2">{{ c.finished_by_name || '—' }}</td>
                <td class="px-4 py-2">
                  <span v-if="!isLateCount(c)" class="text-emerald-700">On time</span>
                  <span v-else class="text-orange-800"><span class="font-medium">Late</span><template v-if="c.late_reason"> — "{{ c.late_reason }}"</template></span>
                </td>
                <td class="whitespace-nowrap px-4 py-2 text-right">{{ c.lines }}</td>
                <td class="whitespace-nowrap px-4 py-2 text-right">{{ c.off }}</td>
                <td class="whitespace-nowrap px-4 py-2 text-right"><button type="button" class="text-blue-600 hover:text-blue-900" @click="view(c)">View</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- The count day lives in Supplies → Settings; opened here too for Supervisors -->
    <SuppliesSettingsWindow v-if="settingsOpen" @close="settingsOpen = false" />

    <!-- A finished count, read-only -->
    <UiModal v-if="viewing" :title="`Count due ${dayLabel(viewing.due_date)}`" size="lg" @close="viewing = null">
      <p class="text-sm text-gray-600">
        Completed {{ dayLabel(viewing.finished_on!) }} by {{ viewing.finished_by_name || 'someone' }}<span v-if="isLateCount(viewing)" class="text-orange-800"> — late<template v-if="viewing.late_reason">: "{{ viewing.late_reason }}"</template></span>.
      </p>
      <div class="mt-3 max-h-[60vh] overflow-y-auto">
        <table class="min-w-full text-sm">
          <thead class="sticky top-0 bg-white text-left text-xs font-medium uppercase tracking-wider text-gray-500">
            <tr><th class="py-1 pr-3">Supply</th><th class="py-1 pr-3 text-right">Expected</th><th class="py-1 pr-3 text-right">Counted</th><th class="py-1 pr-3">Counted on</th><th class="py-1">Note</th></tr>
          </thead>
          <tbody v-for="g in viewingGroups" :key="g.id" class="divide-y divide-gray-100">
            <tr><th scope="colgroup" colspan="5" class="bg-gray-50 px-2 py-1 text-left text-xs font-semibold text-gray-700">{{ g.vendor }}</th></tr>
            <tr v-for="l in g.lines" :key="l.id" :class="needsNote(l) ? 'bg-amber-50' : ''">
              <td class="py-1 pr-3">{{ l.supply_name }}</td>
              <td class="py-1 pr-3 text-right">{{ l.expected_qty == null ? '—' : qty(l.expected_qty) }}</td>
              <td class="py-1 pr-3 text-right">{{ l.counted_qty == null ? '—' : qty(l.counted_qty) }}</td>
              <td class="whitespace-nowrap py-1 pr-3" :class="l.first_counted_on && l.first_counted_on > viewing.due_date ? 'text-orange-800' : 'text-gray-600'">
                {{ l.first_counted_on ? dayLabel(l.first_counted_on) : '—' }}<template v-if="l.first_counted_on && l.first_counted_on > viewing.due_date"> (late)</template>
              </td>
              <td class="py-1 text-gray-600">{{ l.note || '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <template #footer>
        <button type="button" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="viewing = null">Close</button>
      </template>
    </UiModal>
  </section>
</template>

<script setup lang="ts">
import { useSupplyData, type SupplyCount, type SupplyCountLine, type SupplyCountSummary } from '~/composables/useSupplyData'
import { dayLabel, needsVarianceNote, orderQtyText, packsTotal } from '~/utils/supplyMath'
import { canManageTeam } from '~/utils/roles'

/**
 * Supplies → Weekly count (docs/SUPPLIES.md). Start this week's count, enter each
 * supply as it's counted (saves on its own, like Team Setup's boxes; each line then shows
 * On time or Late against the due day) and explain anything more than 10% from
 * expected. The sheet opens on every vendor's progress; pick one (or Find) to count its
 * supplies, then Next to the next vendor with something left. There is no Finish step:
 * the count completes itself when nothing is left, and stays correctable until the next
 * count starts. Past counts are listed below.
 */
const { settingsVersion } = useSupplyData()
const { user } = useAuth()
const canChangeDay = computed(() => canManageTeam(user.value))
const settingsOpen = ref(false)
const toast = useToast()
const errorText = (err: any, fallback: string) => err?.data?.message || err?.message || fallback
const qty = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

interface CountList { today: string; due_date: string; count_day: string; counts: SupplyCountSummary[] }
const list = ref<CountList | null>(null)
const current = ref<SupplyCount | null>(null)
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')

// The sheet shows the latest count while it's under way, or while it's this week's (complete
// but still correctable); otherwise the page offers to start this week's.
const load = async () => {
  try {
    list.value = await $fetch<CountList>('/api/supply-counts')
    const latest = list.value.counts[0]
    const showing = latest && (!latest.finished_at || latest.due_date >= list.value.due_date) ? latest : null
    current.value = showing ? await $fetch<SupplyCount>(`/api/supply-counts/${showing.id}`) : null
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    if (state.value === 'ready') toast.error(`Couldn't refresh the counts: ${errorText(err, 'unknown error')}`)
    else {
      loadError.value = errorText(err, 'unknown error')
      state.value = 'error'
    }
  }
}
onMounted(load)
// A Supervisor changed the count day (Settings): this week's due date may have moved.
watch(settingsVersion, () => load())

const finished = computed(() => (list.value?.counts ?? []).filter((c) => c.finished_at && c.id !== current.value?.id))
const isLateCount = (c: { finished_on: string | null; due_date: string }) => !!c.finished_on && c.finished_on > c.due_date
/** A line is on time when it was first counted on or before the due day. */
const lineOnTime = (l: SupplyCountLine) => !!l.first_counted_on && !!current.value && l.first_counted_on <= current.value.due_date

// ---- Start --------------------------------------------------------------------------------
const starting = ref(false)
const startError = ref('')
const start = async () => {
  starting.value = true
  startError.value = ''
  try {
    current.value = await $fetch<SupplyCount>('/api/supply-counts', { method: 'POST' })
    list.value = await $fetch<CountList>('/api/supply-counts')
    toast.success('Count started.')
  } catch (err: any) {
    startError.value = errorText(err, 'The count was not started.')
  } finally {
    starting.value = false
  }
}

// ---- Entering counts: one box per line, saved on its own (useBoxSave) -----------------------
const lineById = (id: string) => current.value?.lines.find((l) => l.id === id)
type LineSave = Partial<SupplyCountLine> & { id: string; count: Pick<SupplyCount, 'finished_at' | 'finished_on' | 'finished_by_name'> }
/** A save returns the line and where the count now stands — it may have just completed it. */
const applySave = async ({ count, ...saved }: LineSave) => {
  const l = lineById(saved.id)
  if (l) Object.assign(l, saved)
  const c = current.value
  if (!c) return
  const was = !!c.finished_at
  Object.assign(c, count)
  if (was === !!count.finished_at) return
  if (count.finished_at) toast.success(`The count due ${dayLabel(c.due_date)} is complete.`)
  list.value = await $fetch<CountList>('/api/supply-counts').catch(() => list.value)
}
const saveLine = (id: string, body: Record<string, unknown>) =>
  $fetch<LineSave>(`/api/supply-counts/${current.value!.id}/lines/${id}`, { method: 'PUT', body }).then(applySave)
const counts = useBoxSave<number | null>({
  namespace: 'supply-count',
  label: (id) => `the count for ${lineById(id)?.supply_name ?? 'a supply'}`,
  save: (id, value) => saveLine(id, { counted_qty: value }),
})
const notes = useBoxSave<string | null>({
  namespace: 'supply-count-note',
  label: (id) => `the note for ${lineById(id)?.supply_name ?? 'a supply'}`,
  save: (id, value) => saveLine(id, { note: value }),
})
watch(() => current.value?.id, () => {
  for (const l of current.value?.lines ?? []) {
    counts.init(l.id, l.counted_qty)
    notes.init(l.id, l.note)
  }
}, { immediate: true })

const countText = (id: string) => {
  const v = counts.draftOf(id)
  return v == null ? '' : String(v)
}
// What's in a box while it's typed in, so a neighbour's "Saved" repaint can't wipe it.
const typing = reactive<Record<string, string>>({})
const onInput = (id: string, e: Event) => { typing[id] = (e.target as HTMLInputElement).value }
const onBlur = (id: string) => { delete typing[id] }
const twoPlaces = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6

const commitCount = (l: SupplyCountLine, e: Event) => {
  const el = e.target as HTMLInputElement
  delete typing[l.id]
  if (onlyLeft.value) keep.add(l.id)
  const raw = el.value.trim()
  const value = raw === '' || el.validity.badInput ? null : Number(raw)
  counts.setDraft(l.id, value)
  if (el.validity.badInput) return counts.invalid(l.id, 'Enter a number')
  if (value != null && value < 0) return counts.invalid(l.id, "Can't be below 0")
  if (value != null && !twoPlaces(value)) return counts.invalid(l.id, 'At most 2 decimal places')
  counts.commit(l.id)
}
// ---- Count in packs: pallets + cases + loose, added up (supplyMath packsTotal) ------------------
const packsFor = ref<string | null>(null)
const packs = reactive({ pallets: '' as number | string, cases: '' as number | string, loose: '' as number | string })
const togglePacks = (l: SupplyCountLine) => {
  packsFor.value = packsFor.value === l.id ? null : l.id
  Object.assign(packs, { pallets: '', cases: '', loose: '' })
}
const palletSize = (l: SupplyCountLine) => (l.case_pack ?? 0) * (l.pallet_cases ?? 0)
/** The total, or null while nothing (or something below 0) is entered. */
const packsValue = (l: SupplyCountLine) => {
  const n = (v: number | string) => (v === '' || v === null ? 0 : Number(v))
  const parts = [n(packs.pallets), n(packs.cases), n(packs.loose)]
  if (parts.some((x) => !Number.isFinite(x) || x < 0) || [packs.pallets, packs.cases, packs.loose].every((v) => v === '' || v === null)) return null
  return packsTotal(l, { pallets: parts[0], cases: parts[1], loose: parts[2] })
}
const usePacks = (l: SupplyCountLine) => {
  const value = packsValue(l)
  if (value == null) return
  delete typing[l.id]
  if (onlyLeft.value) keep.add(l.id)
  counts.setDraft(l.id, value)
  counts.commit(l.id)
  packsFor.value = null
}

/** What this count has put on To order so far (the Orders tab has the list). */
const toOrderSoFar = computed(() => {
  const on = lines.value.filter((l) => l.to_order_qty)
  return { supplies: on.length, vendors: new Set(on.map((l) => l.vendor_id)).size }
})

const commitNote = (l: SupplyCountLine) => {
  if (onlyLeft.value) keep.add(l.id)
  notes.commit(l.id)
}
const undoCount = (id: string) => {
  counts.undo(id)
  const el = document.getElementById(`count-${id}`) as HTMLInputElement | null
  if (el) el.value = countText(id)
}

// ---- What the count shows so far ------------------------------------------------------------
const needsNote = (l: SupplyCountLine) => needsVarianceNote(l.expected_qty, l.counted_qty)
/** Still to do: not counted, or more than 10% off with no note. */
const isLeft = (l: SupplyCountLine) => l.counted_qty == null || (needsNote(l) && !l.note?.trim())
const difference = (l: SupplyCountLine) => {
  if (l.expected_qty == null || l.counted_qty == null) return '—'
  const d = Math.round((l.counted_qty - l.expected_qty) * 100) / 100
  return d === 0 ? '0' : `${d > 0 ? '+' : '−'}${qty(Math.abs(d))}`
}
const lines = computed(() => current.value?.lines ?? [])
const countedLines = computed(() => lines.value.filter((l) => l.counted_qty != null).length)
const missingNotes = computed(() => lines.value.filter((l) => needsNote(l) && !l.note?.trim()).length)
const share = (part: number, whole: number) => `${whole ? (part / whole) * 100 : 0}%`

// ---- Which supplies the sheet shows: every vendor's progress, one vendor, or what Find matches ----
interface VendorProgress { id: string; name: string; total: number; done: number; needNote: number }
/** Each vendor on the count, in the sheet's order (vendor name), with how far along it is. */
const vendorStats = computed(() => {
  const out = new Map<string, VendorProgress>()
  for (const l of lines.value) {
    let v = out.get(l.vendor_id)
    if (!v) out.set(l.vendor_id, (v = { id: l.vendor_id, name: l.vendor_name, total: 0, done: 0, needNote: 0 }))
    v.total++
    if (l.counted_qty != null) v.done++
    if (needsNote(l) && !l.note?.trim()) v.needNote++
  }
  return [...out.values()]
})
const vendorLeft = (v: VendorProgress) => v.done < v.total || v.needNote > 0
const statOf = (id: string) => vendorStats.value.find((v) => v.id === id)!

const vendorId = ref('')
const find = ref('')
const onlyLeft = ref(false)
const picked = computed(() => vendorStats.value.find((v) => v.id === vendorId.value) ?? null)
// A vendor no longer on the count (its last supply moved or came off) falls back to All.
watch(vendorStats, (list) => { if (vendorId.value && !list.some((v) => v.id === vendorId.value)) vendorId.value = '' })
/** All vendors and nothing searched: the progress table, not the supplies. */
const overview = computed(() => !picked.value && !find.value.trim())
const shownVendors = computed(() => (onlyLeft.value ? vendorStats.value.filter(vendorLeft) : vendorStats.value))

// With "Only not counted" on, a line saved here stays in view (so the box being typed in
// doesn't vanish) until the vendor or the filter changes.
const keep = reactive(new Set<string>())
watch([vendorId, onlyLeft], () => keep.clear())

const groups = computed(() => {
  const q = find.value.trim().toLowerCase()
  const out: { id: string; vendor: string; lines: SupplyCountLine[] }[] = []
  for (const l of lines.value) {
    if (picked.value && l.vendor_id !== picked.value.id) continue
    if (q && !l.supply_name.toLowerCase().includes(q) && (picked.value || !l.vendor_name.toLowerCase().includes(q))) continue
    if (onlyLeft.value && !isLeft(l) && !keep.has(l.id)) continue
    let g = out.find((x) => x.id === l.vendor_id)
    if (!g) out.push((g = { id: l.vendor_id, vendor: l.vendor_name, lines: [] }))
    g.lines.push(l)
  }
  return out
})
const emptyText = computed(() =>
  onlyLeft.value && picked.value && !find.value.trim() ? `Everything from ${picked.value.name} is counted.` : 'No supplies match.'
)
/** The next vendor after this one with something left to do, wrapping round. */
const nextVendor = computed(() => {
  const list = vendorStats.value
  const i = list.findIndex((v) => v.id === vendorId.value)
  if (i < 0) return null
  for (let k = 1; k < list.length; k++) {
    const v = list[(i + k) % list.length]!
    if (vendorLeft(v)) return v
  }
  return null
})
const sheetTop = ref<HTMLElement | null>(null)
/** Open a vendor ('' = All vendors) from a button, back at the top of the sheet. */
const pick = async (id: string) => {
  vendorId.value = id
  find.value = ''
  await nextTick()
  sheetTop.value?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

// ---- A past count -------------------------------------------------------------------------------
const viewing = ref<SupplyCount | null>(null)
/** Its lines under each vendor (they come sorted vendor, then supply). */
const viewingGroups = computed(() => {
  const out: { id: string; vendor: string; lines: SupplyCountLine[] }[] = []
  for (const l of viewing.value?.lines ?? []) {
    const g = out.at(-1)
    if (g?.id === l.vendor_id) g.lines.push(l)
    else out.push({ id: l.vendor_id, vendor: l.vendor_name, lines: [l] })
  }
  return out
})
const view = async (c: { id: string }) => {
  try {
    viewing.value = await $fetch<SupplyCount>(`/api/supply-counts/${c.id}`)
  } catch (err: any) {
    toast.error(`Couldn't open that count: ${errorText(err, 'unknown error')}`)
  }
}

// The calendar's "Open this count" links here with ?count=<id>: a past count opens in
// its window; the one on the sheet is already in view.
const route = useRoute()
const router = useRouter()
const openFromQuery = async () => {
  const id = route.query.count
  if (typeof id !== 'string' || state.value !== 'ready') return
  if (id !== current.value?.id) await view({ id })
  const { count: _done, ...rest } = route.query
  router.replace({ query: rest })
}
watch(() => [route.query.count, state.value], openFromQuery)
</script>
