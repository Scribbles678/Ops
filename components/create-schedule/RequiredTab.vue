<!-- Jobs somebody always gets (docs/SCHEDULE-BUILDER.md, "Phase B" and "What the form refuses"). Edited in place, no windows. -->
<template>
  <UiLoadState v-if="state !== 'ready'" :state="state" :message="problem" @retry="load" />
  <div v-else class="space-y-3">
    <CreateScheduleRequiredForm v-if="editing === 'new'" v-bind="shared" :now="[]" :send="send" @cancel="editing = ''" />
    <section class="panel px-4 py-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-base font-semibold text-gray-900">Required assignments</h2>
          <p class="text-[13px] text-gray-600">Always given to this person, on every day you build.</p>
        </div>
        <button v-if="editing !== 'new'" type="button" :class="list.length ? 'btn-line' : 'btn-main'" @click="editing = 'new'">Add</button>
      </div>
      <p v-if="!list.length" class="mt-3 text-sm text-gray-700">None yet. The builder decides everyone's jobs.</p>
      <ul v-else class="mt-2">
        <li v-for="p in list" :key="p.id" class="border-t border-gray-200 py-2">
          <CreateScheduleRequiredForm v-if="editing === p.id" v-bind="shared" :pref="p" :now="blocksOf(p)" :send="send" @cancel="editing = ''" @remove="ask(p)" />
          <div v-else class="flex items-center justify-between gap-3">
            <div class="min-w-0 text-sm">
              <p class="break-words text-[15px] font-medium text-gray-900">{{ nameOf(p) }}</p>
              <p class="break-words text-gray-700">{{ words(p) }}</p>
            </div>
            <button type="button" class="link text-sm" :aria-label="`Edit ${nameOf(p)}`" @click="editing = p.id">Edit</button>
          </div>
        </li>
      </ul>
    </section>
    <UiConfirmDialog
      v-if="removing"
      :title="`Remove ${nameOf(removing)}’s required assignment?`"
      message="From the next build on, the builder decides their jobs."
      confirm-label="Remove" busy-label="Removing…" danger
      :busy="removeBusy" :error="removeError"
      @confirm="remove" @cancel="removing = null"
    />
  </div>
</template>

<script setup lang="ts">
import { clockRange } from '~/utils/clockText'
import { requiredBlocksOf, shiftParts, type RequiredBlock } from '~/utils/requiredAssignments'

const props = defineProps<{ /** Whose to open, from "Fix it" on the preview. */ person?: string }>()
const emit = defineEmits<{ saved: [] }>()

const { jobFunctions, fetchJobFunctions, error: jobsError } = useJobFunctions()
const { employees, fetchEmployees, error: employeesError } = useEmployees()
const { shifts, fetchShifts, error: shiftsError } = useSchedule()
const { preferredAssignments, error: listError, fetchPreferredAssignments, createPreferredAssignment, updatePreferredAssignment, deletePreferredAssignment } = usePreferredAssignments()
const { changed } = useBuildInputs()
const toast = useToast()

const state = ref<'loading' | 'error' | 'ready'>('loading')
const problem = ref('')
const training = ref<{ employee_id: string; job_function_id: string }[] | null>(null)
/** '' none, 'new', or the id of the one being changed. */
const editing = ref('')

const list = computed(() => preferredAssignments.value)
const nameOf = (p: any) => `${p.employee?.first_name ?? ''} ${p.employee?.last_name ?? ''}`.trim()
const shiftOf = (p: any) => shifts.value.find((s: any) => s.id === p.employee?.shift_id) ?? null
const blocksOf = (p: any): RequiredBlock[] => requiredBlocksOf(p, shiftOf(p))
const jobName = (id: string) => jobFunctions.value.find((j: any) => j.id === id)?.name ?? 'a job that was removed'
/** "X4 before lunch, EM9 after lunch", "coordinator all day", or the times. */
const words = (p: any): string => {
  const parts = shiftParts(shiftOf(p))
  const blocks = blocksOf(p)
  if (!blocks.length) return jobName(p.job_function_id)
  const part = (b: RequiredBlock) => parts.findIndex((x) => x.start === b.start_time.slice(0, 5) && x.end === b.end_time.slice(0, 5))
  if (parts.length && blocks.length === parts.length && blocks.every((b) => part(b) >= 0 && b.job_function_id === blocks[0]!.job_function_id)) return `${jobName(blocks[0]!.job_function_id)} all day`
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  return blocks.map((b) => `${jobName(b.job_function_id)} ${part(b) >= 0 ? parts[part(b)]!.name.toLowerCase() : clockRange(min(b.start_time), min(b.end_time))}`).join(', ')
}
const shared = computed(() => ({
  people: employees.value.filter((e: any) => e.is_active !== false),
  taken: new Set<string>(list.value.map((p: any) => p.employee_id)),
  shifts: shifts.value, jobFunctions: jobFunctions.value, training: training.value,
}))

/** Saves it; what went wrong, or ''. */
const send = async (employee_id: string, blocks: RequiredBlock[]): Promise<string> => {
  const body = { employee_id, job_function_id: blocks[0]!.job_function_id, is_required: true, priority: 0, notes: '', blocks }
  const was = editing.value
  const ok = was === 'new' ? await createPreferredAssignment(body) : await updatePreferredAssignment(was, body)
  if (!ok) return listError.value || "It wasn't saved."
  editing.value = ''
  changed()
  toast.success('Required assignment saved')
  emit('saved')
  return ''
}

const removing = ref<any>(null)
const removeBusy = ref(false)
const removeError = ref('')
const ask = (p: any) => { removeError.value = ''; removing.value = p }
const remove = async () => {
  removeBusy.value = true
  const ok = await deletePreferredAssignment(removing.value.id)
  removeBusy.value = false
  if (!ok) { removeError.value = `It wasn't removed: ${listError.value || 'unknown error'}`; return }
  removing.value = null
  editing.value = ''
  changed()
  emit('saved')
}

const load = async () => {
  state.value = 'loading'
  const [rows] = await Promise.all([
    $fetch<{ employee_id: string; job_function_id: string }[]>('/api/employees/training').catch(() => null),
    fetchPreferredAssignments(), fetchJobFunctions(), fetchEmployees(false), fetchShifts(),
  ])
  training.value = rows
  const missing = [listError.value && 'required assignments', jobsError.value && 'job functions', employeesError.value && 'employees', shiftsError.value && 'shifts'].filter(Boolean)
  if (missing.length) {
    problem.value = `Couldn't load ${missing.join(', ')}. Nothing has been changed.`
    state.value = 'error'
    return
  }
  editing.value = (props.person && list.value.find((p: any) => p.employee_id === props.person)?.id) || ''
  state.value = 'ready'
}
onMounted(load)
</script>
