<!-- Performance notes. A lead is told how many the supervisors wrote, and no more: they're never sent here. -->
<template>
  <div>
    <p v-if="hidden" class="mb-2 mt-1"><UiBadge><EmployeeLockIcon /> {{ countOf(hidden, 'supervisor note') }} hidden</UiBadge></p>
    <p v-if="!notes.length" class="py-1 text-sm text-gray-600">{{ hidden ? 'No other notes in this period.' : 'No notes in this period.' }}</p>
    <ul v-else class="divide-y divide-gray-200">
      <li v-for="n in notes" :key="n.id" class="py-3 text-sm">
        <div class="flex items-start justify-between gap-3">
          <p class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-gray-600">
            <UiBadge :tone="NOTE_CATEGORIES.find((c) => c.key === n.category)?.tone">{{ NOTE_CATEGORIES.find((c) => c.key === n.category)?.label ?? n.category }}</UiBadge>
            {{ dayName(n.note_date) }} · {{ n.author }}{{ n.updated_at !== n.created_at ? ' · edited' : '' }}
            <UiBadge v-if="n.supervisors_only"><EmployeeLockIcon /> Supervisors only</UiBadge>
          </p>
          <button v-if="removable" type="button" class="link flex-none" :aria-label="`Remove the note from ${dayName(n.note_date)}`" @click="emit('remove', n)">Remove</button>
        </div>
        <p class="mt-1 whitespace-pre-wrap break-words text-gray-900">{{ n.body }}</p>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { dayName, NOTE_CATEGORIES, type PerformanceNote } from '~/utils/employeeOverview'
import { countOf } from '~/utils/siteMetricsDisplay'

defineProps<{ notes: PerformanceNote[]; hidden: number; removable?: boolean }>()
const emit = defineEmits<{ remove: [note: PerformanceNote] }>()
</script>
