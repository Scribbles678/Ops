<template>
  <div class="min-h-screen bg-gray-50 py-8">
    <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <NuxtLink to="/" class="btn-secondary mb-3 inline-block">← Back to Home</NuxtLink>
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-2xl font-bold text-gray-900">Purchase requests</h1>
          <p class="mt-1 text-sm text-gray-600">
            Ask {{ coordinators.length ? coordinators.join(' and ') : "the site's supplies coordinator" }} to buy something, follow where it is, and see what's coming in.
          </p>
        </div>
        <button v-if="state === 'ready'" type="button" class="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700" @click="formOpen = true">Request a purchase</button>
      </div>

      <div v-if="state === 'loading'" class="py-12 text-center text-gray-500">Loading…</div>
      <div v-else-if="state === 'error'" role="alert" class="mt-5 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{{ loadError }}</div>

      <template v-else>
        <h2 class="mb-2 mt-6 text-base font-semibold text-gray-900">Your requests</h2>
        <p v-if="!requests.length" class="rounded-lg bg-white p-6 text-center text-sm text-gray-500 shadow">You haven't asked for anything yet.</p>
        <div v-else class="overflow-x-auto rounded-lg bg-white shadow">
          <table class="w-full min-w-[50rem] text-[13px]">
            <thead class="bg-gray-50 text-left text-gray-600">
              <tr>
                <th scope="col" class="px-3.5 py-2.5 font-medium">Item</th>
                <th scope="col" class="px-3.5 py-2.5 text-right font-medium">Qty</th>
                <th scope="col" class="px-3.5 py-2.5 font-medium">For</th>
                <th scope="col" class="px-3.5 py-2.5 font-medium">Needed by</th>
                <th scope="col" class="px-3.5 py-2.5 font-medium">Asked</th>
                <th scope="col" class="px-3.5 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody class="text-gray-700">
              <tr v-for="r in requests" :key="r.id" class="border-t border-gray-100 align-top">
                <td class="px-3.5 py-3">
                  <span class="font-semibold text-gray-900">{{ r.item }}</span>
                  <span class="block max-w-sm text-xs text-gray-600">{{ r.reason }}</span>
                  <a v-if="r.link" :href="r.link" target="_blank" rel="noopener noreferrer" class="text-xs text-blue-600 hover:text-blue-800">Product page ↗</a>
                </td>
                <td class="px-3.5 py-3 text-right">{{ qtyText(r.quantity) }}</td>
                <td class="px-3.5 py-3">{{ r.requested_for || '—' }}</td>
                <td class="whitespace-nowrap px-3.5 py-3">{{ dayLabel(r.need_by) }}</td>
                <td class="whitespace-nowrap px-3.5 py-3">{{ dayLabel(r.asked_on) }}</td>
                <td class="px-3.5 py-3">
                  <span class="whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="STATUS[r.status].cls">{{ STATUS[r.status].label }}</span>
                  <span class="mt-1 block text-xs text-gray-600">{{ statusDetail(r) }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="canUseSupplies(user)" class="mt-3 text-sm text-gray-600">
          Every request at the site is in <NuxtLink to="/supplies?tab=requests" class="font-medium text-blue-600 hover:text-blue-800">Supplies Management → Purchase requests</NuxtLink>.
        </p>

        <!-- Deliveries and requests on the day they're due or came in (read-only) -->
        <SuppliesIncomingCalendar class="mt-8" />
      </template>
    </div>

    <SuppliesRequestFormWindow v-if="formOpen" :coordinators="coordinators" :team="team" @close="formOpen = false" @sent="load" />
  </div>
</template>

<script setup lang="ts">
import type { PurchaseRequest } from '~/composables/useSupplyData'
import { dayLabel } from '~/utils/supplyMath'
import { qtyText } from '~/utils/supplyStatus'
import { canLead, canUseSupplies, homePath } from '~/utils/roles'

/**
 * Purchase requests for Team Leads (docs/SUPPLIES.md phase 6): ask the site's Supplies
 * Coordinator to buy something, follow your own requests, and see what's coming in on a
 * read-only calendar (IncomingCalendar.vue). Supervisors can use it too; they also see
 * every request in Supplies Management. GET /api/supply-requests/mine.
 */
useHead({ title: 'Purchase requests' })
const { user } = useAuth()
if (user.value && !canLead(user.value)) await navigateTo(homePath(user.value))

const STATUS: Record<PurchaseRequest['status'], { label: string; cls: string }> = {
  submitted: { label: 'Submitted', cls: 'bg-blue-100 text-blue-800' },
  ordered: { label: 'Ordered', cls: 'bg-violet-100 text-violet-800' },
  received: { label: 'Received', cls: 'bg-green-100 text-green-800' },
  declined: { label: 'Declined', cls: 'bg-gray-100 text-gray-700' },
}
const statusDetail = (r: PurchaseRequest) => {
  switch (r.status) {
    case 'submitted': return 'Waiting for the coordinator'
    case 'ordered': return `Ordered ${dayLabel(r.ordered_on!)}${r.expected_on ? ` · due ${dayLabel(r.expected_on)}` : ''}`
    case 'received': return `Arrived ${dayLabel(r.received_on!)}`
    default: return `"${r.decline_reason}"`
  }
}

const requests = ref<PurchaseRequest[]>([])
const coordinators = ref<string[]>([])
const team = ref<string | null>(null)
const state = ref<'loading' | 'error' | 'ready'>('loading')
const loadError = ref('')
const formOpen = ref(false)
const load = async () => {
  try {
    const r = await $fetch<{ team: string | null; coordinators: string[]; requests: PurchaseRequest[] }>('/api/supply-requests/mine')
    requests.value = r.requests
    coordinators.value = r.coordinators
    team.value = r.team
    state.value = 'ready'
  } catch (err: any) {
    if (err?.statusCode === 401) return
    loadError.value = err?.data?.message || err?.message || "Couldn't load your requests."
    state.value = 'error'
  }
}
onMounted(load)
</script>
