<!-- Give an attendance point: a half or a whole one, for a day. Opened on a late day, it's filled in already. -->
<template>
  <UiModal title="Give a point" :busy="saving" @close="emit('close')">
    <form id="point-form" class="space-y-4" @submit.prevent="save">
      <p class="-mt-1 text-sm text-gray-600">{{ [`${person.firstName} ${person.lastName}`, about.date && dayLabel(about.date), about.about].filter(Boolean).join(' · ') }}</p>
      <div class="grid grid-cols-2 gap-3" role="group" aria-label="How much">
        <button
          v-for="o in CHOICES" :key="o.points" type="button" :aria-pressed="points === o.points" :data-autofocus="points === o.points ? '' : undefined"
          class="rounded-lg border px-3 py-3 text-center" :class="points === o.points ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-gray-400 bg-white text-gray-900 hover:bg-gray-50'"
          @click="points = o.points"
        ><b class="block text-2xl leading-none">{{ fmtPoints(o.points) }}</b><span class="mt-1 block text-sm font-medium">{{ o.label }}</span></button>
      </div>
      <div v-if="!about.date">
        <label for="point-date" class="field-label">Date</label>
        <input id="point-date" v-model="date" type="date" class="field" required />
      </div>
      <div>
        <label for="point-note" class="field-label">Note (optional)</label>
        <input id="point-note" v-model="note" class="field" maxlength="2000" />
      </div>
      <p v-if="failed" role="alert" class="form-error">{{ failed }}</p>
    </form>
    <template #footer>
      <button type="button" class="btn-line" :disabled="saving" @click="emit('close')">Cancel</button>
      <button type="submit" form="point-form" class="btn-main" :disabled="saving">{{ saving ? 'Saving…' : `Give ${pointsText(points)}` }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import { fmtPoints, pointsText, type OverviewEmployee, type PointFor } from '~/utils/employeeOverview'
import { dayLabel } from '~/utils/supplyMath'

// Mounted for one person and one day: neither changes while it's open.
const props = defineProps<{ person: OverviewEmployee; about: PointFor; today: string }>()
const emit = defineEmits<{ close: []; saved: [] }>()

const CHOICES = [{ points: 0.5, label: 'Half point' }, { points: 1, label: 'Full point' }]
const points = ref(props.about.points ?? 1)
const date = ref(props.about.date ?? props.today)
const note = ref(props.about.about ?? '')
const saving = ref(false)
const failed = ref('')
const save = async () => {
  saving.value = true
  failed.value = ''
  try {
    await $fetch('/api/attendance-points', { method: 'POST', body: { employee_id: props.person.id, point_date: date.value, points: points.value, notes: note.value } })
    emit('saved')
  } catch (e: any) {
    failed.value = e.data?.message || e.message || "The point couldn't be saved."
  } finally {
    saving.value = false
  }
}
</script>
