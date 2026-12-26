<!--
  "Request a purchase" (docs/SUPPLIES.md): what's needed, a link to it, how many, the price
  if known, when, who it's for (the requester's name to start) and why. Goes to the site's
  Supplies Coordinator. Opened from the Supplies page header (Supervisors) and the Purchase
  requests page (Team Leads). POST /api/supply-requests.
-->
<template>
  <UiModal title="Request a purchase" size="lg" :busy="busy" @close="emit('close')">
    <p class="mb-4 text-sm text-gray-600">
      From {{ user?.full_name || user?.email }}{{ team ? ` (${team})` : '' }} to {{ coordinators.length ? coordinators.join(' and ') : "the site's supplies coordinator" }}.
    </p>
    <!-- novalidate: what's missing is said in our words, below, not in the browser's bubble. -->
    <form id="request-form" ref="form" class="space-y-4" novalidate @submit.prevent="submit">
      <div>
        <label for="request-item" class="field-label">What do you need?</label>
        <input id="request-item" v-model="f.item" type="text" maxlength="200" data-autofocus class="field" />
      </div>
      <div>
        <label for="request-link" class="field-label">Link to it (optional)</label>
        <!-- Not type="url": that refuses uline.com/x, and the server adds the https:// itself. -->
        <input id="request-link" v-model="f.link" type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="1000" placeholder="uline.com/…" class="field" />
      </div>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div>
          <label for="request-quantity" class="field-label">How many?</label>
          <input id="request-quantity" v-model="f.quantity" type="number" min="0" step="any" inputmode="decimal" class="field" />
        </div>
        <div>
          <label for="request-price" class="field-label">$ each (optional)</label>
          <input id="request-price" v-model="f.price_each" type="number" min="0" step="any" inputmode="decimal" class="field" />
        </div>
        <div class="col-span-2 sm:col-span-1">
          <label for="request-need-by" class="field-label">Needed by</label>
          <input id="request-need-by" v-model="f.need_by" type="date" :min="today" class="field" />
        </div>
      </div>
      <div>
        <label for="request-for" class="field-label">Who is it for?</label>
        <input id="request-for" v-model="f.requested_for" type="text" maxlength="120" class="field" />
      </div>
      <div>
        <label for="request-reason" class="field-label">What's it for?</label>
        <textarea id="request-reason" v-model="f.reason" rows="3" maxlength="1000" class="field"></textarea>
      </div>
      <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" class="btn-line" :disabled="busy" @click="emit('close')">Cancel</button>
      <button type="submit" form="request-form" class="btn-main" :disabled="busy">{{ busy ? 'Sending…' : 'Send request' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { PurchaseRequest } from '~/composables/useSupplyData'
import { errorText, numOrNull } from '~/utils/supplyFormat'
import { toLocalISO } from '~/utils/localDate'

const props = withDefaults(defineProps<{ coordinators?: string[]; team?: string | null }>(), { coordinators: () => [], team: null })
const emit = defineEmits<{ close: []; sent: [PurchaseRequest] }>()
const { user } = useAuth()
const toast = useToast()

const today = toLocalISO(new Date())
// Who it's for starts as the requester; change it when it's for someone else.
const f = reactive({
  item: '', link: '', quantity: 1 as number | string, price_each: '' as number | string, need_by: '', reason: '',
  requested_for: user.value?.full_name || '',
})
const form = ref<HTMLFormElement | null>(null)
const busy = ref(false)
const error = ref('')

// Who it goes to and the team, when the opener didn't pass them.
const coordinators = ref<string[]>(props.coordinators)
const team = ref<string | null>(props.team)
onMounted(async () => {
  if (props.coordinators.length && props.team) return
  try {
    const r = await $fetch<{ team: string | null; coordinators: string[] }>('/api/supply-requests/mine')
    coordinators.value = r.coordinators
    team.value = r.team
  } catch { /* the form still works; the line just says "the site's supplies coordinator" */ }
})

/** The first thing still missing: [its box, what to say]. */
const missing = (): [string, string] | null =>
  !f.item.trim() ? ['request-item', 'Say what you need.']
    : !(Number(f.quantity) > 0) ? ['request-quantity', 'Enter how many.']
    : !f.need_by ? ['request-need-by', 'Pick the day you need it by.']
    : !f.requested_for.trim() ? ['request-for', "Say who it's for."]
    : !f.reason.trim() ? ['request-reason', "Say what it's for."]
    : null

const submit = async () => {
  if (busy.value) return
  const gap = missing()
  if (gap) {
    error.value = gap[1]
    form.value?.querySelector<HTMLElement>(`#${gap[0]}`)?.focus()
    return
  }
  busy.value = true
  error.value = ''
  try {
    const saved = await $fetch<PurchaseRequest>('/api/supply-requests', {
      method: 'POST',
      body: { ...f, quantity: numOrNull(f.quantity), price_each: numOrNull(f.price_each) },
    })
    toast.success(`Request sent: ${saved.item}.`)
    emit('sent', saved)
    emit('close')
  } catch (err: any) {
    error.value = errorText(err, 'The request was not sent.')
  } finally {
    busy.value = false
  }
}
</script>
