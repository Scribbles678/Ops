<!-- Somebody was marked Not here and nothing says why: record the call-in, as the Schedule page does. -->
<template>
  <UiModal title="Record a call-in" :busy="saving" @close="emit('close')">
    <form id="call-in-form" class="space-y-4" @submit.prevent="save">
      <p class="-mt-1 text-sm text-gray-600">{{ person.firstName }} {{ person.lastName }} · {{ dayLabel(date) }}</p>
      <p class="text-sm text-gray-900">It counts as an unplanned absence for the whole day, and takes them off that day's schedule.</p>
      <div>
        <label for="call-in-note" class="field-label">Note (optional)</label>
        <input id="call-in-note" v-model="note" class="field" maxlength="2000" />
      </div>
      <label v-if="!person.isContractor" class="flex min-h-[44px] items-center gap-3 text-sm text-gray-900">
        <input v-model="sick" type="checkbox" class="h-5 w-5 flex-none" /> They used protected sick time
      </label>
      <p v-if="failed" role="alert" class="form-error">{{ failed }}</p>
    </form>
    <template #footer>
      <button type="button" class="btn-line" :disabled="saving" @click="emit('close')">Cancel</button>
      <button type="submit" form="call-in-form" class="btn-main" :disabled="saving">{{ saving ? 'Saving…' : 'Record the call-in' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { OverviewEmployee } from '~/utils/employeeOverview'
import { dayLabel } from '~/utils/supplyMath'

const props = defineProps<{ person: OverviewEmployee; date: string }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const toast = useToast()
const note = ref('')
const sick = ref(false)
const saving = ref(false)
const failed = ref('')
const why = (e: any) => e.data?.message || e.message || 'Something went wrong.'

const save = async () => {
  saving.value = true
  failed.value = ''
  try {
    await $fetch('/api/pto', { method: 'POST', body: { employee_id: props.person.id, pto_date: props.date, pto_type: 'call_in', notes: note.value.trim() || null, is_protected_sick: sick.value } })
  } catch (e) {
    failed.value = why(e)
    saving.value = false
    return
  }
  // The call-in is saved from here on: whatever happens next, pressing again would be wrong.
  try {
    const day = await $fetch<{ id: string; employee_id: string }[]>(`/api/schedule/${props.date}`)
    for (const a of day.filter((x) => x.employee_id === props.person.id)) await $fetch(`/api/schedule/assignments/${a.id}`, { method: 'DELETE' })
  } catch (e) {
    toast.error(`The call-in is saved, but they're still on the schedule for ${dayLabel(props.date)}: ${why(e)} Clear them there.`)
  }
  emit('saved')
}
</script>
