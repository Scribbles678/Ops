<!--
  One press logs a note for today. `tag` is what makes repeats countable: free text can't be
  tallied. Hidden until the labels are reworked (SHOW_QUICK_ADD in NotesTab.vue).
-->
<template>
  <div class="bg-gray-50 border border-gray-200 rounded-md p-2.5 mb-3">
    <div class="flex items-center justify-between mb-2">
      <span class="text-xs font-medium text-gray-600 uppercase tracking-wide">Quick add · today</span>
      <span v-if="quickToast" class="text-xs text-gray-600">
        {{ quickToast.label }} logged ·
        <button @click="undoQuick" class="text-blue-600 hover:text-blue-800 underline">Undo</button>
      </span>
    </div>
    <!-- Grouped so praise and concerns don't read as one undifferentiated pile -->
    <div class="space-y-2">
      <div v-for="grp in [{ k: 'positive', label: 'Positive', items: quickPositive },
                          { k: 'concern', label: 'Needs attention', items: quickConcern }]" :key="grp.k">
        <div class="text-xs uppercase tracking-wide text-gray-600 mb-1">{{ grp.label }}</div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="q in grp.items"
            :key="q.tag"
            type="button"
            :disabled="quickSaving === q.tag"
            @click="quickAdd(q)"
            class="px-2.5 py-1 text-xs rounded-full border transition disabled:opacity-50"
            :class="quickButtonClass(q.category)"
            :title="q.body"
          >
            {{ q.label }}
            <span v-if="tagCount(q.tag)" class="ml-1 font-semibold tabular-nums">{{ tagCount(q.tag) }}</span>
          </button>
        </div>
      </div>
    </div>
    <p v-if="quickError" class="text-xs text-red-600 mt-1.5">{{ quickError }}</p>
    <p v-else-if="data.performance.tagCounts.length" class="text-xs text-gray-600 mt-1.5">
      Counts show how many times each has been logged in this period.
    </p>
  </div>
</template>

<script setup lang="ts">
import type { OverviewData } from '~/utils/employeeOverview'

const props = defineProps<{ data: OverviewData }>()
const emit = defineEmits<{ saved: [] }>()

const QUICK_NOTES = [
  { tag: 'early_to_break',  label: 'Early to break',    category: 'concern',  body: 'Left for break early.' },
  { tag: 'late_from_break', label: 'Late from break',   category: 'concern',  body: 'Returned from break late.' },
  { tag: 'late_from_lunch', label: 'Late from lunch',   category: 'concern',  body: 'Returned from lunch late.' },
  { tag: 'not_on_task',     label: 'Not on task',       category: 'concern',  body: 'Observed off task during the shift.' },
  { tag: 'late_start',      label: 'Late start',        category: 'concern',  body: 'Started the shift late.' },

  { tag: 'good_work',       label: 'Good work',         category: 'positive', body: 'Recognised for good work.' },
  { tag: 'helped_out',      label: 'Helped out',        category: 'positive', body: 'Volunteered to help cover work.' },
  { tag: 'good_catch',      label: 'Good catch',        category: 'positive', body: 'Caught an issue before it went out the door.' },
  { tag: 'trained_peer',    label: 'Trained a teammate', category: 'positive', body: 'Helped train or coach a teammate.' },
  { tag: 'stayed_late',     label: 'Stayed late',       category: 'positive', body: 'Stayed past scheduled end to finish the work.' },
  { tag: 'took_initiative', label: 'Took initiative',   category: 'positive', body: 'Took initiative without being asked.' },
  { tag: 'strong_day',      label: 'Strong day',        category: 'positive', body: 'Strong output and focus through the shift.' },
]

const quickPositive = QUICK_NOTES.filter((q) => q.category === 'positive')
const quickConcern = QUICK_NOTES.filter((q) => q.category === 'concern')

const quickSaving = ref('')
const quickError = ref('')
const quickToast = ref<{ id: string; label: string } | null>(null)
let quickToastTimer: any = null

const tagCount = (tag: string) =>
  props.data.performance.tagCounts.find((t: any) => t.tag === tag)?.count ?? 0

const quickButtonClass = (category: string) =>
  category === 'positive'
    ? 'border-green-300 bg-white text-green-800 hover:bg-green-50'
    : 'border-amber-300 bg-white text-amber-800 hover:bg-amber-50'

const quickAdd = async (q: { tag: string; label: string; category: string; body: string }) => {
  quickSaving.value = q.tag
  quickError.value = ''
  try {
    const created = await $fetch<any>('/api/performance/notes', {
      method: 'POST',
      body: {
        employee_id: props.data.employee.id,
        note_date: props.data.today,
        category: q.category,
        body: q.body,
        tag: q.tag,
      },
    })
    // One-click entry is easy to fumble, so offer a short undo window.
    quickToast.value = { id: created.id, label: q.label }
    clearTimeout(quickToastTimer)
    quickToastTimer = setTimeout(() => { quickToast.value = null }, 8000)
    emit('saved')
  } catch (e: any) {
    quickError.value = e.data?.message || e.message || 'Could not log that'
  } finally {
    quickSaving.value = ''
  }
}

const undoQuick = async () => {
  const t = quickToast.value
  if (!t) return
  quickToast.value = null
  clearTimeout(quickToastTimer)
  try {
    await $fetch(`/api/performance/notes/${t.id}`, { method: 'DELETE' })
    emit('saved')
  } catch (e: any) {
    quickError.value = e.data?.message || e.message || 'Could not undo'
  }
}

onBeforeUnmount(() => clearTimeout(quickToastTimer))
</script>
