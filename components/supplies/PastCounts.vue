<!-- The weekly counts before this one, newest first; each opens read-only. One left unfinished when the next started says how far it got. -->
<template>
  <div>
    <template v-if="counts.length && listed">
      <h2 class="mb-2 mt-2 text-base font-semibold text-gray-900">Past counts</h2>
      <div class="panel overflow-hidden">
        <table class="table-std">
          <thead><tr><th class="w-[20%]">Due</th><th class="w-[20%]">Finished</th><th class="w-[25%]">By</th><th class="num w-[13%]">Supplies</th><th class="num w-[13%]">Far off</th><th class="w-[9%]"><span class="sr-only">Open</span></th></tr></thead>
          <tbody>
            <tr v-for="c in shown" :key="c.id">
              <th scope="row">{{ dayLabel(c.due_date) }}</th>
              <td class="max-md:order-1 max-md:basis-full" data-label="Finished"><span v-if="!c.finished_on" class="font-medium text-orange-800">Not finished</span><template v-else>{{ dayLabel(c.finished_on) }} <span :class="isLate(c) ? 'font-medium text-orange-800' : 'text-green-800'">{{ isLate(c) ? 'Late' : 'On time' }}</span></template><span v-if="c.corrected" class="block text-[13px] font-medium text-orange-800">{{ c.corrected }} corrected after the due day</span></td>
              <td class="max-md:order-2" data-label="By">{{ (c.finished_on && c.finished_by_name) || '—' }}</td>
              <td class="num max-md:order-3" data-label="Supplies">{{ c.finished_on ? c.lines : `${c.counted} of ${c.lines}` }}</td>
              <td class="num max-md:order-4" data-label="Far off">{{ c.off }}</td>
              <td class="num fold-side"><button type="button" class="link" :aria-label="`Open the count due ${dayLabel(c.due_date)}`" @click="open(c.id)">Open</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <button v-if="counts.length > SHORT && !all" type="button" class="btn-line mt-3" @click="all = true">Show {{ counts.length - SHORT }} more</button>
    </template>

    <UiModal v-if="viewing" :title="`Count due ${dayLabel(viewing.due_date)}`" size="lg" close-on-backdrop @close="viewing = null">
      <p v-if="!viewing.finished_on" class="text-sm font-medium text-orange-800">Not finished: {{ viewing.lines.filter((l) => l.counted_qty != null).length }} of {{ viewing.lines.length }} counted.</p>
      <p v-else class="text-sm text-gray-700">
        Finished {{ dayLabel(viewing.finished_on) }}{{ viewing.finished_by_name ? ` by ${viewing.finished_by_name}` : '' }}, <span :class="isLate(viewing) ? 'font-medium text-orange-800' : 'text-green-800'">{{ isLate(viewing) ? 'late' : 'on time' }}</span>.
        <template v-if="viewing.late_reason">Reason given: {{ viewing.late_reason }}</template>
      </p>
      <div v-if="corrected.length" class="mt-4">
        <h4 class="text-sm font-semibold text-orange-800">{{ corrected.length }} corrected after the due day</h4>
        <ul class="divide-y divide-gray-200 text-sm">
          <li v-for="l in corrected" :key="l.supply_id" class="py-2">
            <span class="block break-words font-medium text-gray-900">{{ l.supply_name }}</span>
            <span v-for="x in l.changes" :key="x.id" class="block tabular-nums text-gray-900">{{ changeText(x, l.uom) }}<span class="block text-[13px] text-gray-600">{{ x.changed_by_name }}, {{ dayLabel(x.changed_on) }}, {{ timeText(x.changed_at) }}</span></span>
          </li>
        </ul>
      </div>
      <div v-for="g in groups" :key="g.vendor" class="mt-4">
        <h4 class="text-sm font-semibold text-gray-900">{{ g.vendor }}</h4>
        <ul class="divide-y divide-gray-200 text-sm">
          <li v-for="l in g.lines" :key="l.supply_id" class="flex justify-between gap-3 py-2">
            <span class="min-w-0"><span class="block break-words text-gray-900">{{ l.supply_name }}</span><span v-if="l.note" class="block text-[13px] text-gray-600">{{ l.note }}</span></span>
            <span class="shrink-0 text-right tabular-nums"><span class="font-medium">{{ l.counted_qty == null ? 'Not counted' : qtyText(l.counted_qty) }}</span>{{ l.counted_qty == null ? '' : ` ${l.uom}` }}<span v-if="l.counted_qty != null" class="block text-[13px] text-gray-600"><span :class="isFarOff(l.expected_qty, l.counted_qty, l.max_qty) ? 'font-medium text-orange-800' : ''">{{ l.expected_qty == null ? 'first count' : `expected ${qtyText(Math.round(l.expected_qty))}` }}</span></span><span v-if="l.first_counted_on && l.first_counted_on > viewing.on_time_until" class="block text-[13px] font-medium text-orange-800">{{ dayLabel(l.first_counted_on) }}, late</span></span>
          </li>
        </ul>
      </div>
      <template #footer><button type="button" class="btn-line" @click="viewing = null">Close</button></template>
    </UiModal>
  </div>
</template>

<script setup lang="ts">
import type { SupplyCount, SupplyCountChange, SupplyCountLine, SupplyCountSummary } from '~/composables/useSupplyData'
import { dayLabel, isFarOff } from '~/utils/supplyMath'
import { qtyText } from '~/utils/supplyStatus'
import { errorText, timeText } from '~/utils/supplyFormat'

/** listed: show the list. Without it a count linked from the calendar still opens. */
const props = defineProps<{ counts: SupplyCountSummary[]; listed: boolean }>()
const SHORT = 6
const all = ref(false)
const shown = computed(() => (all.value ? props.counts : props.counts.slice(0, SHORT)))
const isLate = (c: { finished_on: string | null; on_time_until: string }) => !!c.finished_on && c.finished_on > c.on_time_until

const toast = useToast()
const viewing = ref<SupplyCount | null>(null)
/** First of all: a count that was on time with numbers put right later should not have to be looked for. */
const corrected = computed(() => (viewing.value?.lines ?? []).filter((l) => l.changes.length))
const changeText = (x: SupplyCountChange, uom: string) => {
  const from = x.from_qty == null ? 'Was empty' : `Was ${qtyText(x.from_qty)}`
  if (x.to_qty == null) return `${from}, cleared`
  return `${from}, ${x.recounted ? 'counted again: ' : 'changed to '}${qtyText(x.to_qty)} ${uom}`
}
const groups = computed(() => {
  const all = viewing.value?.lines ?? []
  const never = all.filter((l) => l.counted_qty == null)
  const out: { vendor: string; lines: SupplyCountLine[] }[] = never.length ? [{ vendor: 'Never counted', lines: never }] : []
  for (const l of all) {
    if (l.counted_qty == null) continue
    if (out.at(-1)?.vendor !== l.vendor_name) out.push({ vendor: l.vendor_name, lines: [] })
    out.at(-1)!.lines.push(l)
  }
  return out
})
const open = async (id: string) => {
  try {
    viewing.value = await $fetch<SupplyCount>(`/api/supply-counts/${id}`)
  } catch (err: any) {
    toast.error(errorText(err, "Couldn't open that count."))
  }
}
defineExpose({ open })
// The calendar links here with ?count=<id>.
const route = useRoute()
const router = useRouter()
watch(() => route.query.count, (id) => {
  if (typeof id !== 'string') return
  if (props.counts.some((c) => c.id === id)) open(id)
  const { count: _done, ...rest } = route.query
  router.replace({ query: rest })
}, { immediate: true })
</script>
