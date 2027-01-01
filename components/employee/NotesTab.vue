<!-- Performance notes and the form to write one. The draft is the page's, kept per person, so a half-written note never ends up on somebody else. -->
<template>
  <div class="grid items-start gap-4 lg:grid-cols-2">
    <section class="panel p-4">
      <div class="flex items-baseline justify-between gap-3">
        <h3 class="text-base font-semibold text-gray-900">Performance notes</h3>
        <button type="button" class="link text-sm lg:hidden" @click="emit('write')">Write a note</button>
      </div>
      <EmployeeNoteList :notes="data.performance.notes" :hidden="data.performance.hiddenNotes" removable @remove="emit('remove', removal($event))" />
    </section>

    <section class="panel p-4">
      <h3 class="mb-3 text-base font-semibold text-gray-900">Write a note about {{ who }}</h3>
      <EmployeeQuickNotes v-if="SHOW_QUICK_ADD" :data="data" @saved="emit('saved')" />
      <form class="space-y-3" @submit.prevent="save">
        <UiSegments v-model="draft.category" :options="[...NOTE_CATEGORIES]" label="What kind of note" />
        <div>
          <label for="note-body" class="field-label">Note</label>
          <textarea id="note-body" v-model="draft.body" class="field" rows="4" maxlength="5000" required></textarea>
        </div>
        <div class="sm:w-44">
          <label for="note-date" class="field-label">Date</label>
          <input id="note-date" v-model="draft.date" type="date" class="field" required />
        </div>
        <p v-if="failed" role="alert" class="form-error">{{ failed }}</p>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <p class="min-w-0 flex-1 text-[13px] text-gray-600"><template v-if="canManageTeam(user)"><EmployeeLockIcon /> Team leads won't see what you write, only that there is a note.</template><template v-else>Supervisors and other team leads can read this.</template></p>
          <button type="submit" class="btn-main" :disabled="saving">{{ saving ? 'Saving…' : 'Save note' }}</button>
        </div>
      </form>
    </section>
  </div>
</template>

<script setup lang="ts">
import { dayName, NOTE_CATEGORIES, type NoteDraft, type OverviewData, type PerformanceNote, type Removal } from '~/utils/employeeOverview'
import { canManageTeam } from '~/utils/roles'

/** One-press notes (QuickNotes.vue), hidden until their labels are reworked (Michael, Sep 2026). */
const SHOW_QUICK_ADD = false

const props = defineProps<{ data: OverviewData; draft: NoteDraft }>()
const emit = defineEmits<{ write: []; saved: []; remove: [what: Removal] }>()
const { user } = useAuth()
const toast = useToast()
const who = computed(() => `${props.data.employee.firstName} ${props.data.employee.lastName}`)

const saving = ref(false)
const failed = ref('')
watch(() => props.data.employee.id, () => { failed.value = '' })
const save = async () => {
  const { draft, data } = props // theirs, whoever is on screen by the time it's saved
  saving.value = true
  failed.value = ''
  try {
    await $fetch('/api/performance/notes', { method: 'POST', body: { employee_id: data.employee.id, note_date: draft.date, category: draft.category, body: draft.body } })
    draft.body = ''
    toast.success(`Note about ${data.employee.firstName} ${data.employee.lastName} saved.`)
    emit('saved')
  } catch (e: any) {
    const why = e.data?.message || e.message || "The note couldn't be saved."
    if (props.data.employee.id === data.employee.id) failed.value = why
    else toast.error(`The note about ${data.employee.firstName} ${data.employee.lastName} wasn't saved: ${why}`)
  } finally {
    saving.value = false
  }
}
const removal = (n: PerformanceNote): Removal => ({
  title: 'Remove this note?', message: 'Notes cannot be brought back once removed.',
  detail: n.body, sub: `${dayName(n.note_date)}, ${n.author}`, url: `/api/performance/notes/${n.id}`,
})
</script>
