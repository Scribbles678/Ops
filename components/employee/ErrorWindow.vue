<!-- One picking error, typed in. A whole Excel log goes through Upload errors. -->
<template>
  <UiModal title="Log an error" size="lg" :busy="saving" @close="emit('close')">
    <form id="error-form" class="grid gap-4 sm:grid-cols-2" @submit.prevent="save">
      <p class="-mt-1 text-sm text-gray-600 sm:col-span-2">{{ person.firstName }} {{ person.lastName }}</p>
      <div>
        <label for="error-date" class="field-label">Date</label>
        <input id="error-date" v-model="form.error_date" type="date" class="field" required />
      </div>
      <div>
        <label for="error-job" class="field-label">Job</label>
        <select id="error-job" v-model="form.job_function_id" class="field">
          <option value="">Not sure</option>
          <option v-for="f in jobFunctions" :key="f.id" :value="f.id">{{ f.name }}</option>
        </select>
      </div>
      <div>
        <label for="error-count" class="field-label">How many</label>
        <input id="error-count" v-model.number="form.error_count" type="number" inputmode="numeric" min="1" class="field" required />
      </div>
      <div>
        <label for="error-type" class="field-label">What kind (optional)</label>
        <input id="error-type" v-model="form.error_type" list="error-types" class="field" />
        <datalist id="error-types"><option v-for="t in ERROR_TYPES" :key="t" :value="t"></option></datalist>
      </div>
      <div class="sm:col-span-2">
        <label for="error-note" class="field-label">Note (optional)</label>
        <input id="error-note" v-model="form.notes" class="field" />
      </div>
      <p v-if="failed" role="alert" class="form-error sm:col-span-2">{{ failed }}</p>
    </form>
    <template #footer>
      <button type="button" class="btn-line" :disabled="saving" @click="emit('close')">Cancel</button>
      <button type="submit" form="error-form" class="btn-main" :disabled="saving">{{ saving ? 'Saving…' : 'Log the error' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { OverviewEmployee } from '~/utils/employeeOverview'

const ERROR_TYPES = ['wrong item', 'wrong quantity', 'wrong location', 'damaged', 'mislabeled', 'short pick']
const props = defineProps<{ person: OverviewEmployee; jobFunctions: { id: string; name: string }[]; today: string }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const form = ref({ error_date: props.today, job_function_id: '', error_count: 1, error_type: '', notes: '' })
const saving = ref(false)
const failed = ref('')
const save = async () => {
  saving.value = true
  failed.value = ''
  try {
    await $fetch('/api/performance/errors', { method: 'POST', body: { employee_id: props.person.id, ...form.value } })
    emit('saved')
  } catch (e: any) {
    failed.value = e.data?.message || e.message || "The error couldn't be saved."
  } finally {
    saving.value = false
  }
}
</script>
