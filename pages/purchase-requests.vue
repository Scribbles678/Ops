<template>
  <div class="min-h-screen bg-gray-50">
    <div class="mx-auto max-w-7xl px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <UiPageHeader title="Purchase requests" :subtitle="subtitle">
        <!-- Not in the header's actions: those fold into a Menu on a phone, and this is what people come here for. -->
        <template #side>
          <button v-if="state === 'ready'" type="button" class="btn-main shrink-0" @click="formOpen = true">Request a purchase</button>
        </template>
      </UiPageHeader>
      <UiLoadState :state="state" :message="loadError" @retry="load" />

      <template v-if="state === 'ready'">
        <section aria-labelledby="mine-title">
          <h2 id="mine-title" class="mb-2 text-base font-semibold text-gray-900">Your requests</h2>
          <p v-if="!requests.length" class="panel px-4 py-10 text-center text-sm text-gray-600">You haven't asked for anything yet.</p>
          <div v-else class="panel overflow-hidden">
            <table class="table-std">
              <thead><tr><th class="w-[35%]">Item</th><th class="w-[15%]">For</th><th class="w-[15%]">Needed by</th><th class="w-[15%]">Asked</th><th class="w-[20%]">Where it stands</th></tr></thead>
              <tbody>
                <tr v-for="r in shown" :key="r.id">
                  <th scope="row" class="fold-main">
                    <a v-if="r.link" :href="r.link" target="_blank" rel="noopener noreferrer" class="text-blue-700 hover:underline">{{ r.item }}</a>
                    <template v-else>{{ r.item }}</template>
                    <span class="font-normal"> ×&nbsp;{{ qtyText(r.quantity) }}</span>
                    <span class="sub">{{ r.reason }}</span>
                  </th>
                  <td class="max-md:order-2" data-label="For">{{ r.requested_for || '—' }}</td>
                  <td class="max-md:order-3" data-label="Needed by">{{ dayLabel(r.need_by) }}</td>
                  <td class="max-md:order-4" data-label="Asked">{{ dayLabel(r.asked_on) }}</td>
                  <td class="fold-main max-md:order-1">
                    <UiBadge :tone="STATUS[r.status].tone">{{ statusLabel(r) }}</UiBadge>
                    <span class="text-[13px] max-md:ml-2 md:mt-1 md:block" :class="isLate(r) ? 'font-medium text-red-800' : 'text-gray-600'">{{ whereText(r) }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <button v-if="requests.length > limit" type="button" class="btn-line mt-3" @click="limit = requests.length">Show {{ requests.length - limit }} more</button>
          <p v-if="canUseSupplies(user)" class="mt-3 text-sm"><NuxtLink to="/supplies?tab=orders&view=requests" class="link">See every request at the site</NuxtLink></p>
        </section>

        <SuppliesIncomingCalendar class="mt-8" />
      </template>
    </div>

    <SuppliesRequestFormWindow v-if="formOpen" :coordinators="coordinators" :team="team" @close="formOpen = false" @sent="load" />
  </div>
</template>

<script setup lang="ts">
import type { PurchaseRequest } from '~/composables/useSupplyData'
import type { BadgeTone } from '~/components/ui/Badge.vue'
import { dayLabel } from '~/utils/supplyMath'
import { qtyText } from '~/utils/supplyStatus'
import { errorText } from '~/utils/supplyFormat'
import { toLocalISO } from '~/utils/localDate'
import { canLead, canUseSupplies, homePath } from '~/utils/roles'

/**
 * Purchase requests for Team Leads (docs/SUPPLIES.md): ask the site's Supplies Coordinator
 * to buy something, follow your own requests, and see what's coming in on a read-only
 * calendar (IncomingCalendar.vue). Supervisors can use it too; they also see every request
 * in Supplies. GET /api/supply-requests/mine.
 */
useHead({ title: 'Purchase requests' })
const { user } = useAuth()
if (user.value && !canLead(user.value)) await navigateTo(homePath(user.value))

const STATUS: Record<PurchaseRequest['status'], { label: string; tone: BadgeTone }> = {
  submitted: { label: 'New', tone: 'act' },
  ordered: { label: 'Ordered', tone: 'info' },
  received: { label: 'Received', tone: 'good' },
  declined: { label: 'Declined', tone: 'none' },
}
/** Turned down after it was ordered: canceled. */
const statusLabel = (r: PurchaseRequest) => (r.status === 'declined' && r.ordered_on ? 'Canceled' : STATUS[r.status].label)
/** Ordered, and past the day it was expected. */
const isLate = (r: PurchaseRequest) => r.status === 'ordered' && !!r.expected_on && r.expected_on < toLocalISO(new Date())
const whereText = (r: PurchaseRequest) => {
  switch (r.status) {
    case 'submitted': return 'Not ordered yet'
    case 'ordered': return `${r.expected_on ? `Expected ${dayLabel(r.expected_on)}${isLate(r) ? ', not here yet' : ''}` : 'No date yet'} (ordered ${dayLabel(r.ordered_on!)})`
    case 'received': return dayLabel(r.received_on!)
    default: return r.decline_reason ?? ''
  }
}

const mine = ref<PurchaseRequest[]>([])
const coordinators = ref<string[]>([])
const team = ref<string | null>(null)
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const formOpen = ref(false)
const toast = useToast()
const load = async () => {
  if (state.value === 'error') state.value = 'loading'
  try {
    const r = await $fetch<{ team: string | null; coordinators: string[]; requests: PurchaseRequest[] }>('/api/supply-requests/mine')
    mine.value = r.requests
    coordinators.value = r.coordinators
    team.value = r.team
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    // The request just sent is safe; only the list couldn't be read again.
    if (state.value === 'ready') { toast.error(errorText(err, "Couldn't refresh your requests.")); return }
    loadError.value = errorText(err, "Couldn't load your requests.")
    state.value = 'error'
  }
}
onMounted(load)
const subtitle = computed(() => (coordinators.value.length ? `They go to ${coordinators.value.join(' and ')}.` : ''))

const limit = ref(25)
/** The ones still going first, then the rest, each newest first. */
const requests = computed(() => {
  const open = (r: PurchaseRequest) => r.status === 'submitted' || r.status === 'ordered'
  return [...mine.value.filter(open), ...mine.value.filter((r) => !open(r))]
})
const shown = computed(() => requests.value.slice(0, limit.value))
</script>
