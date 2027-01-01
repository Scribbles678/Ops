<template>
  <div :class="look ? '' : 'shift-grouped-schedule'">
    <!-- The new page's look (docs/SCHEDULE-PAGE.md): same lines, drawn by DayTimeline. -->
    <ScheduleDayTimeline
      v-if="look"
      :sections="sections"
      :colors="look"
      :color-of="getJobFunctionColor"
      :ink-on="getTextColor"
      :can-take-attendance="canTakeAttendance"
      @toggle="toggleShift"
      @take-attendance="emit('takeAttendance', $event)"
      @assign="openFromTimeline"
      @time-off="emit('addPTO', $event)"
      @call-in="emit('addCallIn', $event)"
      @swap="emit('addShiftSwap', $event)"
      @clear="emit('clearEmployee', $event)"
    />
    <!-- Each Shift Group -->
    <div
      v-for="shift in look ? [] : shiftsWithEmployees"
      :key="shift.id"
      class="shift-group mb-3"
      style="width: 100%"
    >
      <!-- Shift Header: opens and closes the shift. An empty one starts closed. -->
      <div class="shift-header flex flex-wrap items-center gap-x-3 gap-y-1 pr-3"
        :class="isOpen(shift) ? 'mb-3' : ''">
        <button
          type="button"
          class="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 sm:min-h-[36px]"
          :aria-expanded="isOpen(shift)"
          @click="toggleShift(shift)"
        >
          <svg class="h-4 w-4 flex-none text-gray-600" :class="isOpen(shift) ? 'rotate-90' : ''" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          <h2 class="text-lg font-bold text-gray-800">{{ shift.name }}</h2>
          <span class="text-sm text-gray-600">{{ shiftNote(shift) }}</span>
        </button>
        <span v-if="attendanceNote?.[shift.id]" class="text-sm text-gray-700">{{ attendanceNote[shift.id] }}</span>
        <button v-if="canTakeAttendance && shift.employees.length" type="button" class="btn-line" @click="emit('takeAttendance', shift)">{{ attendanceNote?.[shift.id] ? 'Attendance' : 'Take attendance' }}</button>
      </div>

      <template v-if="isOpen(shift)">
      <!-- Time Block Headers -->
      <div class="time-blocks-header-grid">
        <div class="employee-name-header">Staff</div>
        <div 
          class="time-header-grid relative"
          :style="{ gridTemplateColumns: getGridTemplateColumns(shift) }"
        >
          <!-- Render all time block cells for alignment (but empty) -->
          <div
            v-for="timeBlock in getShiftTimeBlocks(shift)"
            :key="`header-cell-${shift.id}-${timeBlock.time}`"
            class="time-block-header-cell"
            :class="{ 'hidden': timeBlock.isBreakTime && !timeBlock.isBreakStart }"
            :style="timeBlock.isBreakTime && timeBlock.isBreakStart ? { gridColumn: `span ${timeBlock.breakSpan}` } : {}"
          ></div>
          
          <!-- Render hourly markers that span the full hour (4 columns) -->
          <div
            v-for="(marker, index) in getHourlyMarkers(shift)"
            :key="`hour-marker-${shift.id}-${marker.time}`"
            class="time-hour-marker"
            :style="{ gridColumn: `${marker.startIndex + 1} / span ${marker.span}` }"
          >
            {{ formatTimeForDisplay(marker.time) }}
          </div>
        </div>
      </div>

      <!-- Employee Rows for this Shift -->
      <div class="shift-employees">
        <div 
          v-for="employee in shift.employees" 
          :key="employee.id" 
          class="employee-row odd:bg-white even:bg-gray-50/40"
        >
          <!-- Employee name -->
          <div class="employee-name flex items-center justify-between gap-2">
            <span class="whitespace-nowrap truncate flex-1" :title="`${employee.last_name}, ${employee.first_name}`">{{ employee.last_name }}, {{ employee.first_name }}</span>
            <div v-if="!readOnly" class="flex items-center gap-1 flex-shrink-0">
              <!-- On a leave of absence: off all day, nothing to add here (Team Setup changes the leave). -->
              <span
                v-if="leaveRecord(employee.id)"
                class="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-violet-100 text-violet-800 border border-violet-200"
                :title="`On leave of absence ${leaveSpan({ start_date: leaveRecord(employee.id).leave_start, end_date: leaveRecord(employee.id).leave_end })}. Change it on Team Setup → Employees.`"
              >Leave</span>
              <template v-else>
                <span v-if="hasPTO(employee.id)" class="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-red-100 text-red-700 border border-red-200">PTO</span>
                <span v-if="hasCallIn(employee.id)" class="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-orange-100 text-orange-700 border border-orange-200">CI</span>
                <button @click="emit('addPTO', employee)" class="px-1.5 py-0.5 text-[10px] rounded-md border border-gray-300 text-gray-700 hover:bg-gray-100 transition-colors duration-150 shadow-sm">PTO</button>
                <button @click="emit('addShiftSwap', employee)" class="px-1.5 py-0.5 text-[10px] rounded-md border border-blue-300 text-blue-700 hover:bg-blue-100 transition-colors duration-150 shadow-sm">SS</button>
                <button @click="emit('addCallIn', employee)" class="px-1.5 py-0.5 text-[10px] rounded-md border border-orange-300 text-orange-700 hover:bg-orange-100 transition-colors duration-150 shadow-sm">CI</button>
              </template>
            </div>
          </div>

          <!-- Grid row background cells for alignment and interaction -->
          <div class="relative flex-1 min-w-0">
            <div
              class="grid"
              :style="{ gridTemplateColumns: getGridTemplateColumns(shift) }"
            >
              <div 
                v-for="timeBlock in getShiftTimeBlocks(shift)" 
                :key="`cell-${employee.id}-${shift.id}-${timeBlock.time}`"
                class="time-block-content select-none"
                :class="{ 'hidden': timeBlock.isBreakTime && !timeBlock.isBreakStart }"
                :style="timeBlock.isBreakTime && timeBlock.isBreakStart ? { gridColumn: `span ${timeBlock.breakSpan}` } : {}"
              >
                <div class="assignment-cell-full">
                  <div 
                    v-if="!timeBlock.isBreakTime || !timeBlock.isBreakStart"
                    @click="!readOnly && openAssignmentModal(employee, timeBlock, shift)"
                    class="bg-white transition-colors duration-150 rounded-sm"
                    :class="readOnly ? 'assignment-readonly-full' : 'assignment-clickable-full hover:bg-blue-50'"
                  >
                    <!-- Empty background cell; assignments are rendered as overlay spans -->
                  </div>
                  <div 
                    v-else
                    class="break-cell-full rounded-lg border text-white flex items-center justify-center"
                    style="background: linear-gradient(135deg, #374151 0%, #1f2937 100%); border-color: rgba(0, 0, 0, 0.2); box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.1);"
                  >
                    {{ timeBlock.breakType }}
                  </div>
                </div>
              </div>
            </div>

            <!-- Assignment overlay spans (single element per contiguous range) -->
            <div 
              class="pointer-events-none absolute inset-0 grid"
              :style="{ gridTemplateColumns: getGridTemplateColumns(shift) }"
            >
              <div
                v-for="range in getEmployeeAssignmentRanges(employee.id, shift)"
                :key="`range-${employee.id}-${shift.id}-${range.start}-${range.end}-${range.label}`"
                class="rounded-lg border flex items-center justify-start px-1.5 text-[10px] font-medium overflow-hidden transition-all duration-200"
                :style="{
                  gridColumn: `${range.start} / ${range.end}`,
                  backgroundColor: getJobFunctionColor(range.label),
                  color: getTextColor(getJobFunctionColor(range.label)),
                  boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)',
                  borderColor: 'rgba(0, 0, 0, 0.1)'
                }"
              >
                <span class="truncate">{{ range.label }}</span>
              </div>

            </div>

            <!-- Time off: the hours they're out, greyed out OVER the row. It's see-through,
                 so an assignment that clashes with the absence still shows underneath. -->
            <div
              v-if="getAbsenceRanges(employee.id, shift).length"
              class="pointer-events-none absolute inset-0 grid"
              :style="{ gridTemplateColumns: getGridTemplateColumns(shift) }"
            >
              <div
                v-for="absence in getAbsenceRanges(employee.id, shift)"
                :key="`absence-${employee.id}-${shift.id}-${absence.start}-${absence.end}`"
                class="absence-span"
                :style="{ gridColumn: `${absence.start} / ${absence.end}` }"
                :title="absence.label"
              >
                <span class="absence-label">{{ absence.label }}</span>
              </div>
            </div>
          </div>
        </div>
        
        <!-- Show break times even if no employees are assigned to this shift -->
        <div v-if="shift.employees.length === 0" class="no-employees-message min-w-max">
          <div class="employee-name text-gray-500 italic">
            No employees assigned to this shift
          </div>
          <div 
            v-for="timeBlock in getShiftTimeBlocks(shift)" 
            :key="timeBlock.time"
            class="time-block-content"
            :class="{ 'hidden': timeBlock.isBreakTime && !timeBlock.isBreakStart }"
            :style="timeBlock.isBreakTime && timeBlock.isBreakStart ? { gridColumn: `span ${timeBlock.breakSpan}` } : {}"
          >
            <div class="assignment-cell-full">
              <div 
                v-if="timeBlock.isBreakTime && timeBlock.isBreakStart"
                class="break-cell-full"
                style="background-color: #000000"
              >
                {{ timeBlock.breakType }}
              </div>
              <div 
                v-else
                class="empty-cell-full"
                style="background-color: #ffffff"
              >
                <!-- Empty cell for non-break times -->
              </div>
            </div>
          </div>
        </div>
      </div>
      </template>
    </div>

    <!-- The same window for the new look: the block that was pressed, in the app's own window. -->
    <UiModal v-if="showAssignmentModal && look" :title="timelineTitle" @close="closeAssignmentModal">
      <p v-if="inactiveJobInSlot" class="mb-3 text-sm text-orange-900">{{ inactiveJobInSlot }} is inactive, so it can't be assigned again. Pick another job for this time, or remove it.</p>
      <p v-if="!availableJobFunctions.length" class="mb-3 text-sm text-orange-900">{{ selectedEmployee?.first_name }} isn't trained on any job yet. Add training in Team Setup, Employees &amp; Training.</p>
      <template v-else>
        <p id="assign-jobs" class="field-label">Jobs {{ selectedEmployee?.first_name }} is trained for</p>
        <div class="grid grid-cols-2 gap-2" role="group" aria-labelledby="assign-jobs">
          <button
            v-for="job in availableJobFunctions"
            :key="job.id"
            type="button"
            :aria-pressed="selectedJobFunction?.id === job.id"
            class="flex min-h-[44px] min-w-0 flex-wrap items-center gap-x-2 rounded-lg border px-3 py-1 text-left text-sm font-medium text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            :class="selectedJobFunction?.id === job.id ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600' : 'border-gray-400 bg-white hover:bg-gray-50'"
            @click="selectJobFunction(job)"
          >
            <span class="h-3 w-3 flex-none rounded-sm border border-black/25" :style="{ backgroundColor: job.color_code }" />
            <span class="min-w-0 break-words">{{ job.name }}</span>
            <UiBadge v-if="pinOn(job.id)" :tone="pinOn(job.id).is_required ? 'act' : 'info'">{{ pinOn(job.id).is_required ? 'Required' : 'Preferred' }}</UiBadge>
          </button>
        </div>
      </template>
      <div v-if="selectedJobFunction?.id === 'meter-group'" class="mt-3">
        <label for="assign-meter" class="field-label">Meter number</label>
        <select v-if="allIndividualMeters.length" id="assign-meter" v-model="selectedMeterNumber" class="field">
          <option value="" disabled>Pick one</option>
          <option v-for="meter in allIndividualMeters" :key="meter.id" :value="meter.id">{{ meter.name }}</option>
        </select>
        <p v-else class="text-sm text-orange-900">No meter number is set up and active. Add "Meter 1", "Meter 2" and so on in Team Setup, Job Functions.</p>
      </div>
      <div class="mt-4 grid grid-cols-2 gap-3">
        <div><label for="assign-from" class="field-label">From</label><input id="assign-from" v-model="assignmentStartTime" type="time" step="900" class="field" /></div>
        <div><label for="assign-to" class="field-label">To</label><input id="assign-to" v-model="assignmentEndTime" type="time" step="900" class="field" /></div>
      </div>
      <p v-if="modalError" role="alert" class="form-error mt-3">{{ modalError }}</p>
      <template #footer>
        <button v-if="pressedBlock" type="button" class="link mr-auto !text-red-700" @click="removeAssignment">Remove this job</button>
        <span v-else-if="!selectedJobFunction && availableJobFunctions.length" class="mr-auto text-sm text-gray-600">Pick a job.</span>
        <button type="button" class="btn-line" @click="closeAssignmentModal">Cancel</button>
        <button type="button" class="btn-main" :disabled="!selectedJobFunction || !assignmentStartTime || !assignmentEndTime" @click="saveAssignment">Done</button>
      </template>
    </UiModal>

    <!-- Assignment Modal -->
    <div v-if="showAssignmentModal && !look" class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div class="bg-white rounded-lg p-4 w-full mx-4 max-w-2xl max-h-[90vh] overflow-y-auto">
        <h3 class="text-lg font-bold mb-2">
          Assign Task to {{ selectedEmployee?.last_name }}, {{ selectedEmployee?.first_name }}
        </h3>
        <p class="text-sm text-gray-600 mb-3">
          <template v-if="selectedTimeBlock && selectedShift">
            {{ formatTimeOfDay(timeToMinutes(selectedTimeBlock.time)) }}
            · {{ selectedShift.name }} shift runs
            {{ formatTimeOfDay(shiftBounds(selectedShift).start) }}–{{ formatTimeOfDay(shiftBounds(selectedShift).end) }}
          </template>
        </p>
        
        <!-- Job Function Selection -->
        <div class="space-y-2 mb-4">
          <label class="block text-xs font-medium text-gray-700">Select Job Function:</label>
          <p v-if="inactiveJobInSlot" class="text-xs text-amber-700">
            {{ inactiveJobInSlot }} is inactive, so it can't be assigned again. Pick an active job to replace it here, or remove it.
          </p>
          <p v-if="availableJobFunctions.length === 0 && trainingByEmployee && Object.keys(trainingByEmployee).length > 0" class="text-sm text-amber-600 py-2">
            No trained job functions. Assign training in Team Setup → Employees & Training first.
          </p>
          <div v-else class="grid grid-cols-2 gap-1.5">
            <button
              v-for="jobFunction in availableJobFunctions"
              :key="jobFunction.id"
              @click="selectJobFunction(jobFunction)"
              class="p-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition text-left"
              :class="{ 'bg-blue-600 border-blue-700 text-white': selectedJobFunction?.id === jobFunction.id }"
            >
              <div class="flex items-center justify-between">
                <div class="flex items-center space-x-2">
                  <div 
                    class="w-3 h-3 rounded border border-gray-300" 
                    :style="{ backgroundColor: jobFunction.color_code }"
                  ></div>
                  <span class="text-xs font-medium">{{ jobFunction.name }}</span>
                </div>
                <div v-if="selectedEmployee && preferredAssignmentsMap?.[selectedEmployee.id]?.[jobFunction.id]" class="flex items-center space-x-1">
                  <span 
                    v-if="props.preferredAssignmentsMap[selectedEmployee.id][jobFunction.id].is_required"
                    class="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-red-100 text-red-700 border border-red-200"
                    title="Required assignment"
                  >
                    Required
                  </span>
                  <span 
                    v-else
                    class="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-blue-100 text-blue-700 border border-blue-200"
                    title="Preferred assignment"
                  >
                    Preferred
                  </span>
                  <span 
                    v-if="(props.preferredAssignmentsMap[selectedEmployee.id][jobFunction.id].priority || 0) > 0"
                    class="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-purple-100 text-purple-700 border border-purple-200"
                    :title="`Priority: ${props.preferredAssignmentsMap[selectedEmployee.id][jobFunction.id].priority}`"
                  >
                    P{{ props.preferredAssignmentsMap[selectedEmployee.id][jobFunction.id].priority }}
                  </span>
                </div>
              </div>
            </button>
          </div>
        </div>

        <!-- Meter Number Selection (only show when Meter is selected) -->
        <div v-if="selectedJobFunction?.id === 'meter-group' || selectedJobFunction?.name === 'Meter'" class="space-y-2 mb-4">
          <label class="block text-xs font-medium text-gray-700">Select Meter Number:</label>
          <div v-if="allIndividualMeters.length > 0" class="grid grid-cols-4 gap-1.5">
            <button
              v-for="meter in allIndividualMeters"
              :key="meter.id"
              @click="selectMeterNumber(meter)"
              class="p-1.5 border border-gray-300 rounded-lg hover:bg-gray-50 transition text-center"
              :class="{ 'bg-blue-600 border-blue-700 text-white': selectedMeterNumber === meter.id }"
            >
              <span class="text-xs font-medium">{{ meter.name }}</span>
            </button>
          </div>
          <p v-else-if="allMetersInactive" class="text-xs text-amber-700 py-2">
            Every meter number is inactive. Reactivate one in Team Setup → Job Functions to assign Meter.
          </p>
          <!-- It used to offer 20 made-up "Meter 1–20" buttons here; Save matches by
               name, so picking one saved nothing. -->
          <p v-else class="text-xs text-amber-700 py-2">
            No meter numbers are set up. Add them in Team Setup → Job Functions, named
            "Meter 1", "Meter 2" and so on, to assign Meter.
          </p>
        </div>
        

        <!-- Time Range Selection -->
        <div class="space-y-2 mb-4">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-medium text-gray-700 mb-1">Start Time:</label>
              <input 
                v-model="assignmentStartTime" 
                type="time" 
                class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-700 mb-1">End Time:</label>
              <input 
                v-model="assignmentEndTime" 
                type="time" 
                class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        <p v-if="modalError" class="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {{ modalError }}
        </p>

        <!-- Action Buttons -->
        <div class="flex items-center justify-between space-x-2">
          <button
            @click="clearAllForEmployee"
            class="px-3 py-1.5 text-sm border border-red-300 text-red-700 rounded-lg hover:bg-red-50"
            title="Wipe every job-function assignment for this employee on this day"
          >
            Clear All Functions
          </button>
          <div class="flex justify-end space-x-2">
          <button
            @click="closeAssignmentModal"
            class="px-3 py-1.5 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            v-if="getAssignment(selectedEmployee?.id, selectedTimeBlock?.time)"
            @click="removeAssignment"
            class="px-3 py-1.5 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700"
          >
            Remove Assignment
          </button>
          <button
            v-if="selectedJobFunction && assignmentStartTime && assignmentEndTime && (selectedJobFunction.id !== 'meter-group' || selectedMeterNumber || selectedJobFunction.name === 'Meter')"
            @click="saveAssignment"
            class="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            {{ getAssignment(selectedEmployee?.id, selectedTimeBlock?.time) ? 'Update Assignment' : 'Assign Task' }}
          </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { describePto, formatTimeOfDay, ptoTimeLabel } from '~/utils/ptoDisplay'
import { leaveSpan } from '~/utils/leaveDisplay'
import type { DayHeadcount } from '~/utils/dayHeadcount'
import { clock } from '~/utils/jobCoverage'
import type { Stretch, TimelineSection } from '~/components/schedule/DayTimeline.vue'

const BLOCK_WIDTH = 24

// The page passes inactive job functions too, so a day's rows on a deactivated job
// still draw and save back untouched. Everything the assign popup offers comes from
// the active ones: a new assignment never uses an inactive job.
const activeJobFunctions = computed(() => props.jobFunctions.filter((jf: any) => jf.is_active !== false))

/** A meter number ("Meter 3"), as the builder and the training trigger read it. A job
 *  that merely starts with "Meter " ("Meter Room") is an ordinary job. */
const METER_N = /^Meter [0-9]+$/
const isMeterNumber = (jf: any) => !!jf?.name && METER_N.test(jf.name)

// Optimize meter job functions with computed property to avoid repeated filtering
const allIndividualMeters = computed(() => activeJobFunctions.value.filter(isMeterNumber))

// Meter numbers exist but none is active: say so, rather than "none are set up".
const allMetersInactive = computed(() =>
  allIndividualMeters.value.length === 0 && props.jobFunctions.some(isMeterNumber)
)

/** The inactive job in the clicked slot, if any: it can't be picked, so the popup says why. */
const inactiveJobInSlot = computed((): string => {
  if (!selectedEmployee.value || !selectedTimeBlock.value) return ''
  const name = getAssignment(selectedEmployee.value.id, selectedTimeBlock.value.time)
  const jf = name ? props.jobFunctions.find((j: any) => j.name === name) : null
  return jf?.is_active === false ? jf.name : ''
})

// Props
const props = defineProps<{
  employees: any[]
  scheduleAssignments: any[]
  jobFunctions: any[]
  shifts: any[]
  scheduleAssignmentsData?: Record<string, any>
  trainingByEmployee?: Record<string, string[]>
  ptoByEmployeeId?: Record<string, any[]>
  shiftSwapsByEmployeeId?: Record<string, any>
  preferredAssignmentsMap?: Record<string, Record<string, any>>
  /** View only accounts: nothing to press, and time off reads "Off" with its hours. */
  readOnly?: boolean
  /** Who is here and off, for the numbers beside each shift (utils/dayHeadcount.ts). */
  count: DayHeadcount
  /** Shift id → "12 of 13 here", once attendance was taken. */
  attendanceNote?: Record<string, string>
  /** Today only, Team Lead and up. */
  canTakeAttendance?: boolean
  /** The new page's look, drawn by DayTimeline: bright job colors or soft ones. Without it, the grid. */
  look?: 'bright' | 'soft'
}>()

// ---- Opening and closing shifts --------------------------------------------------------------
// Remembered on this device for shifts with people. A shift nobody is on always starts closed,
// so it opens by itself the day someone swaps into it.
const { user } = useAuth()
const openKey = `schedule:shifts:${user.value?.team_id ?? ''}`
const chosen = ref<Record<string, boolean>>({})
const opened = ref<Record<string, boolean>>({})
onMounted(() => { try { chosen.value = JSON.parse(localStorage.getItem(openKey) ?? '{}') ?? {} } catch { /* nothing remembered */ } })
const isOpen = (shift: any): boolean => (shift.employees.length ? chosen.value[shift.id] ?? true : opened.value[shift.id] ?? false)
const toggleShift = (shift: any) => {
  const next = !isOpen(shift)
  if (!shift.employees.length) { opened.value = { ...opened.value, [shift.id]: next }; return }
  chosen.value = { ...chosen.value, [shift.id]: next }
  try { localStorage.setItem(openKey, JSON.stringify(chosen.value)) } catch { /* not remembered, still works */ }
}
const shiftNote = (shift: any): string => {
  if (!shift.employees.length) return 'Nobody today'
  const on = (list: { shiftId: string | null }[]) => list.filter((p) => p.shiftId === shift.id).length
  const off = on(props.count.offToday) + on(props.count.onLeave)
  return `${on(props.count.here)} here${off ? ` · ${off} off` : ''}`
}

// Emits
const emit = defineEmits<{
  addAssignment: [employeeId: string, timeSlot: string]
  addPTO: [employee: any]
  addShiftSwap: [employee: any]
  addCallIn: [employee: any]
  clearEmployee: [employee: any]
  takeAttendance: [shift: any]
}>()

// Use the passed scheduleAssignmentsData directly instead of local state
const scheduleData = computed(() => props.scheduleAssignmentsData || {})

// Assignment modal state
const showAssignmentModal = ref(false)
const selectedEmployee = ref<any>(null)
const selectedTimeBlock = ref<any>(null)
const selectedShift = ref<any>(null)
const selectedJobFunction = ref<any>(null)
const assignmentStartTime = ref('')
const assignmentEndTime = ref('')
const selectedMeterNumber = ref('')
/** Why "Assign Task" was refused, shown inside the popup (these used to be alert() boxes). */
const modalError = ref('')

/** A shift's start and end in minutes, with the same fallbacks the grid draws with. */
const shiftBounds = (shift: any) => ({
  start: timeToMinutes(String(shift?.start_time || '06:00').substring(0, 5)),
  end: timeToMinutes(String(shift?.end_time || '14:30').substring(0, 5)),
})


// Group employees by their assigned shifts
const shiftsWithEmployees = computed(() => {
  return props.shifts.map(shift => {
    // Get employees for this shift:
    // 1. Employees who are swapped TO this shift for today
    // 2. Employees whose shift_id matches this shift AND they don't have a swap
    const employeesForShift = props.employees.filter(employee => {
      // Check if employee has a shift swap
      const swap = props.shiftSwapsByEmployeeId?.[employee.id]
      
      if (swap) {
        // If employee has a swap, only show them in the swapped shift
        return swap.swapped_shift_id === shift.id
      } else {
        // If no swap, show them in their normal shift
        return employee.shift_id === shift.id
      }
    })
    
    return {
      ...shift,
      employees: employeesForShift
    }
  })
})

// Available job functions for the selected employee - filtered by training, optimized for performance
// Prioritizes preferred/required assignments
const availableJobFunctions = computed(() => {
  if (!selectedEmployee.value) return []
  
  const trainedIds = props.trainingByEmployee?.[selectedEmployee.value.id] ?? []
  const hasTraining = trainedIds.length > 0
  const hasTrainingDataLoaded = Object.keys(props.trainingByEmployee || {}).length > 0
  
  // When we have training data, filter to only show job functions the employee is trained for.
  // Active Meter jobs only, or training on an inactive one would offer Meter with nothing to pick.
  const meterParent = activeJobFunctions.value.find((jf: any) => jf.name === 'Meter')
  const meterParentId = meterParent?.id
  const meterNIds = activeJobFunctions.value.filter(isMeterNumber).map((jf: any) => jf.id)
  
  const isTrainedForMeter = hasTraining && (
    (meterParentId && trainedIds.includes(meterParentId)) ||
    meterNIds.some((id: string) => trainedIds.includes(id))
  )
  
  let nonMeterFunctions = props.jobFunctions.filter((jf: any) =>
    jf.is_active && !isMeterNumber(jf) && jf.name !== 'Meter'
  )
  
  if (hasTrainingDataLoaded) {
    nonMeterFunctions = nonMeterFunctions.filter((jf: any) => trainedIds.includes(jf.id))
  }
  
  // Add grouped meter entry if employee is trained for Meter (or any Meter N)
  const meterEntry = {
    id: 'meter-group',
    name: 'Meter',
    color_code: '#87CEEB',
    productivity_rate: 150,
    unit_of_measure: 'boxes/hour',
    is_active: true,
    sort_order: 3,
    isGroup: true
  }
  
  const allFunctions = [...nonMeterFunctions]
  if (isTrainedForMeter || !hasTrainingDataLoaded) {
    allFunctions.push(meterEntry)
  }
  
  // Sort by preferred assignment priority, then by sort_order
  return allFunctions.sort((a, b) => {
    const employeeId = selectedEmployee.value?.id
    if (!employeeId) return a.sort_order - b.sort_order
    
    // Check if either has a preferred assignment
    const prefA = props.preferredAssignmentsMap?.[employeeId]?.[a.id]
    const prefB = props.preferredAssignmentsMap?.[employeeId]?.[b.id]
    
    // Required assignments come first
    if (prefA?.is_required && !prefB?.is_required) return -1
    if (!prefA?.is_required && prefB?.is_required) return 1
    
    // Then sort by priority (higher priority first)
    if (prefA && prefB) {
      const priorityDiff = (prefB.priority || 0) - (prefA.priority || 0)
      if (priorityDiff !== 0) return priorityDiff
    }
    if (prefA && !prefB) return -1
    if (!prefA && prefB) return 1
    
    // Fallback to sort_order
    return a.sort_order - b.sort_order
  })
})

// The job function in one 15-minute slot, or ''. Called for every cell on every
// render — it used to log each call, ~17,000 console lines per page load.
const getAssignment = (employeeId: string, timeSlot: string): string =>
  scheduleData.value[employeeId]?.[timeSlot]?.assignment || ''

// Get until time for employee at specific time
const getUntil = (employeeId: string, timeSlot: string, segment: number = 1) => {
  const employeeData = scheduleData.value[employeeId]
  if (!employeeData || !employeeData[timeSlot]) return ''
  
  if (segment === 1) {
    return employeeData[timeSlot].until || ''
  } else {
    return employeeData[timeSlot].until2 || ''
  }
}

// Update assignment
const updateAssignment = (employeeId: string, timeSlot: string, value: string, segment: number = 1) => {
  if (!scheduleData.value[employeeId]) {
    scheduleData.value[employeeId] = {}
  }
  if (!scheduleData.value[employeeId][timeSlot]) {
    scheduleData.value[employeeId][timeSlot] = {}
  }
  
  if (segment === 1) {
    scheduleData.value[employeeId][timeSlot].assignment = value
  } else {
    scheduleData.value[employeeId][timeSlot].assignment2 = value
  }
}

// Update until time
const updateUntil = (employeeId: string, timeSlot: string, value: string, segment: number = 1) => {
  if (!scheduleData.value[employeeId]) {
    scheduleData.value[employeeId] = {}
  }
  if (!scheduleData.value[employeeId][timeSlot]) {
    scheduleData.value[employeeId][timeSlot] = {}
  }
  
  if (segment === 1) {
    scheduleData.value[employeeId][timeSlot].until = value
  } else {
    scheduleData.value[employeeId][timeSlot].until2 = value
  }
}

// Get job function color
const getJobFunctionColor = (jobFunctionName: string) => {
  if (!jobFunctionName) return '#ffffff'
  
  // Handle normalized names (e.g., "LUNCH" should match "Lunch")
  const normalizedName = jobFunctionName === 'LUNCH' ? 'Lunch' :
                         jobFunctionName === 'BREAK' ? 'Break' :
                         jobFunctionName === 'BREAK 1' ? 'Break 1' :
                         jobFunctionName === 'BREAK 2' ? 'Break 2' :
                         jobFunctionName
  
  const jobFunction = props.jobFunctions.find(jf => 
    jf.name === normalizedName || 
    jf.name.toLowerCase() === normalizedName.toLowerCase()
  )
  
  // Special handling for LUNCH/BREAK if not found
  if (!jobFunction) {
    if (jobFunctionName === 'LUNCH') return '#000000' // Black for lunch
    if (jobFunctionName === 'BREAK' || jobFunctionName.startsWith('BREAK')) return '#000000' // Black for breaks
  }
  
  return jobFunction?.color_code || '#ffffff'
}

// Get appropriate text color based on background luminance
const getTextColor = (hex: string): string => {
  if (!hex || hex === '#ffffff' || hex === '#FFFFFF') return '#000000'
  if (hex === '#000000' || hex === '#000') return '#ffffff'
  
  // Convert hex to RGB
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  
  // Calculate relative luminance (per WCAG)
  // L = 0.299*R + 0.587*G + 0.114*B
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  
  // Use white text on dark backgrounds (luminance < 0.5), black on light
  return luminance > 0.5 ? '#000000' : '#ffffff'
}

// Grid helpers
const getGridTemplateColumns = (shift: any) => {
  const cols = getShiftTimeBlocks(shift).length
  // Fixed column width for crisp alignment and predictable wrapping
  return `repeat(${cols}, minmax(${BLOCK_WIDTH}px, 1fr))`
}

// Build contiguous assignment ranges to render a single span per block
const getEmployeeAssignmentRanges = (employeeId: string, shift: any) => {
  const blocks = getShiftTimeBlocks(shift)
  const ranges: Array<{ start: number; end: number; label: string }> = []

  let currentLabel = ''
  let currentStart = -1
  let currentEnd = -1

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    if (!b) continue
    
    const label = getAssignment(employeeId, b.time) || ''

    if (!b.isBreakTime && label) {
      if (currentLabel === '') {
        currentLabel = label
        currentStart = i + 1 // 1-based start
        currentEnd = i + 2
      } else if (label !== currentLabel) {
        ranges.push({ start: currentStart, end: currentEnd, label: currentLabel })
        currentLabel = label
        currentStart = i + 1
        currentEnd = i + 2
      } else {
        currentEnd = i + 2
      }
    } else {
      if (currentLabel !== '') {
        ranges.push({ start: currentStart, end: currentEnd, label: currentLabel })
        currentLabel = ''
        currentStart = -1
        currentEnd = -1
      }
    }
  }

  if (currentLabel !== '') {
    ranges.push({ start: currentStart, end: currentEnd === -1 ? blocks.length + 1 : currentEnd, label: currentLabel })
  }

  return ranges
}

// PTO helpers
const hasPTO = (employeeId: string) => {
  const recs = props.ptoByEmployeeId?.[employeeId]
  if (!Array.isArray(recs) || recs.length === 0) return false
  return recs.some((r: any) => r.pto_type !== 'call_in' && r.pto_type !== 'leave')
}

/** Their leave-of-absence day row (server/utils/leave.ts), when they're on leave today. */
const leaveRecord = (employeeId: string): any =>
  props.ptoByEmployeeId?.[employeeId]?.find((r: any) => r.pto_type === 'leave') ?? null

const hasCallIn = (employeeId: string) => {
  const recs = props.ptoByEmployeeId?.[employeeId]
  if (!Array.isArray(recs) || recs.length === 0) return false
  return recs.some((r: any) => r.pto_type === 'call_in')
}

/**
 * Time off to shade on one row: a span per pto_days record, in this shift's grid
 * columns. Read through describePto (utils/ptoDisplay.ts), the one place that
 * knows arrive-late is stored from midnight and leave-early to midnight. A
 * 15-minute column the absence only partly covers is shaded whole — the same
 * rule the assign popup's overlap check uses.
 */
const getAbsenceRanges = (employeeId: string, shift: any) => {
  const records = props.ptoByEmployeeId?.[employeeId] || []
  if (records.length === 0) return []
  const blocks = getShiftTimeBlocks(shift)
  const ranges: Array<{ start: number; end: number; label: string }> = []
  for (const record of records) {
    const d = describePto(record)
    if (!d) continue
    let first = -1
    let last = -1
    blocks.forEach((b, i) => {
      const m = timeToMinutes(b.time)
      if (m + 15 > d.startMin && m < d.endMin) {
        if (first < 0) first = i
        last = i
      }
    })
    if (first < 0) continue // entirely outside this shift's hours
    ranges.push({ start: first + 1, end: last + 2, label: absenceLabel(record, d.allDay) })
  }
  return ranges
}

/** "PTO", "Call-in", "Arrives 9:38 AM", "Leaves 4:02 PM", "PTO 8:00 AM – 10:00 AM". */
const absenceLabel = (record: any, allDay: boolean): string => {
  if (props.readOnly) {
    const d = describePto(record)
    if (allDay || !d) return 'Off'
    // The server gives plain hours; one running to the end of the day stops at 11:59 PM.
    const [from, to] = [formatTimeOfDay(d.startMin), formatTimeOfDay(d.endMin)]
    return d.startMin === 0 ? `Off until ${to}` : d.endMin >= 23 * 60 + 59 ? `Off from ${from}` : `Off ${from} – ${to}`
  }
  if (record.pto_type === 'call_in') return 'Call-in'
  if (record.pto_type === 'leave') return 'On leave'
  if (allDay) return 'PTO'
  const when = ptoTimeLabel(record)
  if (when.startsWith('arrives') || when.startsWith('leaves')) return when.charAt(0).toUpperCase() + when.slice(1)
  return `PTO ${when}`
}

const isOverlappingPTO = (employeeId: string, startMinutes: number, endMinutes: number) => {
  if (!props.ptoByEmployeeId) return false
  const records = props.ptoByEmployeeId[employeeId] || []
  for (const r of records) {
    // Full day
    if (!r.start_time && !r.end_time) return true
    const s = r.start_time ? timeToMinutes(String(r.start_time).substring(0,5)) : 0
    const e = r.end_time ? timeToMinutes(String(r.end_time).substring(0,5)) : 24 * 60
    if (!(endMinutes <= s || startMinutes >= e)) return true
  }
  return false
}

// Generate time blocks for a specific shift
const getShiftTimeBlocks = (shift: any) => {
  const startTime = shift.start_time || '06:00'
  const endTime = shift.end_time || '14:30'
  
  // console.log(`\n=== Generating time blocks for shift: ${shift.name} ===`)
  // console.log(`Start time: ${startTime}, End time: ${endTime}`)
  // console.log(`Break times: Break1(${shift.break_1_start}-${shift.break_1_end}), Break2(${shift.break_2_start}-${shift.break_2_end}), Lunch(${shift.lunch_start}-${shift.lunch_end})`)
  
  // Convert start time to minutes
  const startMinutes = timeToMinutes(startTime)
  const endMinutes = timeToMinutes(endTime)
  
  const timeBlocks = []
  let currentMinutes = startMinutes
  
  // Generate time blocks every 15 minutes from start to end
  const parse = (value: any): number | null => {
    if (!value) return null
    const str = String(value).substring(0, 5)
    return timeToMinutes(str)
  }

  const buildRange = (start: any, end: any, type: 'BREAK' | 'LUNCH') => {
    const s = parse(start)
    const e = parse(end)
    if (s === null || e === null || e <= s) return null
    return { start: s, end: e, type }
  }

  const breakRanges = [
    buildRange(shift.break_1_start, shift.break_1_end, 'BREAK'),
    buildRange(shift.break_2_start, shift.break_2_end, 'BREAK'),
    buildRange(shift.lunch_start, shift.lunch_end, 'LUNCH')
  ].filter(Boolean) as Array<{ start: number; end: number; type: 'BREAK' | 'LUNCH' }>

  while (currentMinutes < endMinutes) {
    const timeString = minutesToTime(currentMinutes)
    const displayTime = formatTimeForDisplay(timeString)

    const range = breakRanges.find(r => currentMinutes >= r.start && currentMinutes < r.end)
    const isBreak = !!range
    const isStart = range ? currentMinutes === range.start : false
    const span = range ? Math.max(1, Math.round((range.end - range.start) / 15)) : 1

    timeBlocks.push({
      time: timeString,
      display: displayTime,
      isBreakTime: isBreak,
      breakType: range ? (range.type === 'LUNCH' ? 'Lunch' : 'Break') : '',
      isBreakStart: isStart,
      breakSpan: span
    })

    currentMinutes += 15
  }
  
  // console.log(`Generated ${timeBlocks.length} time blocks`)
  return timeBlocks
}

// Convert time to minutes
const timeToMinutes = (time: string): number => {
  const parts = time.split(':').map(Number)
  const hours = parts[0] || 0
  const minutes = parts[1] || 0
  return hours * 60 + minutes
}

// Convert minutes to time string
const minutesToTime = (minutes: number): string => {
  const hours = Math.floor(minutes / 60)
  const mins = minutes % 60
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`
}

// Format time for display - only show hourly labels
const formatTimeForDisplay = (time: string): string => {
  const parts = time.split(':').map(Number)
  const hours = parts[0] ?? 0
  const minutes = parts[1] ?? 0
  
  // Only show time labels for hourly slots (when minutes === 0)
  if (minutes === 0 && hours !== undefined) {
    const period = hours >= 12 ? 'PM' : 'AM'
    const displayHours = hours > 12 ? hours - 12 : (hours === 0 ? 12 : hours)
    return `${displayHours} ${period}`
  }
  
  // Return empty string for non-hourly slots (handled by v-if in template)
  return ''
}

// Get hourly markers for a shift to create spanning headers
const getHourlyMarkers = (shift: any) => {
  const blocks = getShiftTimeBlocks(shift)
  const hourlyMarkers: Array<{ time: string; startIndex: number; span: number }> = []
  
  blocks.forEach((block, index) => {
    if (isHourlyMarker(block.time)) {
      // Calculate span: typically 4 blocks (1 hour = 4 x 15 minutes)
      // But check if this is the last hour - may be less than 4
      let span = 4
      if (index + 4 > blocks.length) {
        span = blocks.length - index
      }
      
      hourlyMarkers.push({
        time: block.time,
        startIndex: index, // 0-based for CSS grid-column
        span: span
      })
    }
  })
  
  return hourlyMarkers
}

// Check if a time block is an hourly marker for enhanced styling
const isHourlyMarker = (time: string): boolean => {
  const parts = time.split(':').map(Number)
  const minutes = parts[1] ?? 0
  return minutes === 0
}


// ---- The new look (DayTimeline.vue) -----------------------------------------------------------
/** What the grid draws, as stretches of 15-minute steps: same blocks, breaks and time off. */
const sections = computed<TimelineSection[]>(() => (props.look ? shiftsWithEmployees.value : []).map((shift) => {
  const blocks = getShiftTimeBlocks(shift)
  const { start, end } = shiftBounds(shift)
  return {
    shift, start, end, steps: blocks.length, open: isOpen(shift), note: shiftNote(shift), attendance: props.attendanceNote?.[shift.id] ?? '',
    hours: blocks.flatMap((b, at) => (isHourlyMarker(b.time) ? [{ at, hour: b.display.split(' ')[0]!, half: b.display.split(' ')[1]! }] : [])),
    pauses: blocks.flatMap((b, i) => (b.isBreakStart ? [{ from: i, to: i + b.breakSpan, label: b.breakType === 'Lunch' ? 'Lunch' : '' }] : [])),
    rows: shift.employees.map((person: any) => {
      const away = getAbsenceRanges(person.id, shift).map((a) => ({ from: a.start - 1, to: a.end - 1, label: a.label }))
      const empty: Stretch[] = []
      blocks.forEach((b, i) => {
        if (b.isBreakTime || getAssignment(person.id, b.time) || away.some((a) => a.from <= i && i < a.to)) return
        const last = empty[empty.length - 1]
        if (last?.to === i) last.to = i + 1
        else empty.push({ from: i, to: i + 1 })
      })
      const leave = leaveRecord(person.id)
      return {
        person, away, empty,
        jobs: getEmployeeAssignmentRanges(person.id, shift).map((r) => ({ from: r.start - 1, to: r.end - 1, label: r.label })),
        leave: leave ? `On leave of absence ${leaveSpan({ start_date: leave.leave_start, end_date: leave.leave_end })}. Change it in Team Setup, Employees.` : '',
      }
    }),
  }
}))

/** The block that opened the window, so Done can shorten it and Remove takes just that one. */
const pressedBlock = ref<(Stretch & { label: string }) | null>(null)
const timelineTitle = computed(() => {
  if (!selectedEmployee.value || !selectedTimeBlock.value) return ''
  const who = `${selectedEmployee.value.last_name}, ${selectedEmployee.value.first_name}`, from = timeToMinutes(selectedTimeBlock.value.time)
  const was = pressedBlock.value
  return was ? `${who}: ${was.label}, ${clock(from)} to ${clock(from + (was.to - was.from) * 15)}` : `${who}: ${clock(from)}`
})
const pinOn = (jobId: string): any => props.preferredAssignmentsMap?.[selectedEmployee.value?.id]?.[jobId]

const openFromTimeline = (person: any, shift: any, from: number, to: number, existing: boolean) => {
  const blocks = getShiftTimeBlocks(shift)
  openAssignmentModal(person, blocks[from], shift)
  // The stretch as it's drawn. A slot's own `until` goes stale once part of its block was given another job.
  assignmentEndTime.value = minutesToTime(Math.min(timeToMinutes(blocks[from]!.time) + (to - from) * 15, shiftBounds(shift).end))
  const label = getAssignment(person.id, blocks[from]!.time)
  pressedBlock.value = existing ? { from, to, label } : null
  const meter = allIndividualMeters.value.find((m: any) => m.name === label)
  const group = meter && availableJobFunctions.value.find((j: any) => j.id === 'meter-group')
  if (group) { selectedJobFunction.value = group; selectedMeterNumber.value = meter.id }
}

/** Empty a drawn block, and a break beside it that a hand-made block left the job's name on. */
const clearBlock = (employeeId: string, shift: any, { from, to, label }: Stretch & { label: string }) => {
  const blocks = getShiftTimeBlocks(shift)
  const runsOn = (i: number) => blocks[i]?.isBreakTime && getAssignment(employeeId, blocks[i]!.time) === label
  while (runsOn(from - 1)) from--
  while (runsOn(to)) to++
  for (const b of blocks.slice(from, to)) { updateAssignment(employeeId, b.time, ''); updateUntil(employeeId, b.time, '') }
}

// Modal functions
const openAssignmentModal = (employee: any, timeBlock: any, shift: any) => {
  selectedEmployee.value = employee
  selectedTimeBlock.value = timeBlock
  selectedShift.value = shift
  selectedJobFunction.value = null
  modalError.value = ''

  // Default to an hour from the clicked slot — but never past the end of their shift.
  assignmentStartTime.value = timeBlock.time
  assignmentEndTime.value = minutesToTime(Math.min(timeToMinutes(timeBlock.time) + 60, shiftBounds(shift).end))

  // If there's an existing assignment, populate the form
  const existingAssignment = getAssignment(employee.id, timeBlock.time)
  if (existingAssignment) {
    // Find the job function by name. Only an active one is preselected: "Update
    // Assignment" with an inactive one would stretch it over new time.
    const jobFunction = props.jobFunctions.find(jf => jf.name === existingAssignment)
    if (jobFunction && jobFunction.is_active !== false) {
      selectedJobFunction.value = jobFunction
    }
    
    // Get the existing end time
    const existingUntil = getUntil(employee.id, timeBlock.time)
    if (existingUntil) {
      assignmentEndTime.value = existingUntil
    }
  }
  
  showAssignmentModal.value = true
}

const closeAssignmentModal = () => {
  showAssignmentModal.value = false
  selectedEmployee.value = null
  selectedTimeBlock.value = null
  selectedShift.value = null
  selectedJobFunction.value = null
  assignmentStartTime.value = ''
  assignmentEndTime.value = ''
  selectedMeterNumber.value = ''
  modalError.value = ''
  pressedBlock.value = null
}

// Hard reset: wipe every assignment for this employee on this day. The parent
// deletes them directly and reloads (works even if the staged grid is in a bad state).
const clearAllForEmployee = () => {
  const emp = selectedEmployee.value
  if (!emp) return
  emit('clearEmployee', emp)
  closeAssignmentModal()
}

const selectJobFunction = (jobFunction: any) => {
  selectedJobFunction.value = jobFunction
  // Clear meter number when selecting a non-meter job function
  if (jobFunction.id !== 'meter-group') {
    selectedMeterNumber.value = ''
  }
}

const selectMeterNumber = (meter: any) => {
  selectedMeterNumber.value = meter.id
}

const saveAssignment = () => {
  if (!selectedEmployee.value || !selectedTimeBlock.value || !selectedJobFunction.value || !assignmentStartTime.value || !assignmentEndTime.value) return
  
  modalError.value = ''

  // For meter assignments, require meter number selection
  if ((selectedJobFunction.value.id === 'meter-group' || selectedJobFunction.value.name === 'Meter') && !selectedMeterNumber.value) {
    modalError.value = 'Pick a meter number.'
    return
  }

  // Snap to 15-minute increments to ensure perfect alignment
  const roundToQuarter = (mins: number) => Math.round(mins / 15) * 15
  const startMinutes = roundToQuarter(timeToMinutes(assignmentStartTime.value))
  const endMinutes = roundToQuarter(timeToMinutes(assignmentEndTime.value))
  if (endMinutes <= startMinutes) {
    modalError.value = 'The end time must be after the start time.'
    return
  }
  // The grid only draws someone's own shift, so time outside it would be saved but
  // never shown — the default end used to run an hour past the last slot.
  const bounds = shiftBounds(selectedShift.value)
  if (startMinutes < bounds.start || endMinutes > bounds.end) {
    modalError.value =
      `${selectedEmployee.value.first_name}'s shift runs ${formatTimeOfDay(bounds.start)}–${formatTimeOfDay(bounds.end)}. ` +
      'Keep the assignment inside it, or give them a shift swap for different hours.'
    return
  }
  // PTO overlap check
  if (leaveRecord(selectedEmployee.value.id)) {
    modalError.value = "They're on leave of absence today. Change the leave on Team Setup → Employees if they're back."
    return
  }
  if (props.ptoByEmployeeId && isOverlappingPTO(selectedEmployee.value.id, startMinutes, endMinutes)) {
    modalError.value = 'They have time off during this time. Change the times, or remove the time off first.'
    return
  }
  
  // Clear any existing assignments for this employee in this time range
  clearAssignmentsInRange(selectedEmployee.value.id, startMinutes, endMinutes)
  
  // Determine the job function name to use
  let jobFunctionName = selectedJobFunction.value.name
  if (selectedJobFunction.value.id === 'meter-group' || selectedJobFunction.value.name === 'Meter') {
    // Find the specific meter job function
    const meterJobFunction = props.jobFunctions.find(m => m.id === selectedMeterNumber.value)
    jobFunctionName = meterJobFunction ? meterJobFunction.name : 'Meter'
  }
  
  // The same job with other times: the block itself moves or shortens. Another job for part of
  // it leaves the rest as it was.
  if (pressedBlock.value && pressedBlock.value.label === jobFunctionName) clearBlock(selectedEmployee.value.id, selectedShift.value, pressedBlock.value)

  // Create assignments for each 15-minute block in the time range
  let currentMinutes = startMinutes
  while (currentMinutes < endMinutes) {
    const timeSlot = minutesToTime(currentMinutes)
    updateAssignment(selectedEmployee.value.id, timeSlot, jobFunctionName)
    updateUntil(selectedEmployee.value.id, timeSlot, assignmentEndTime.value)
    currentMinutes += 15
  }
  
  // Emit event to parent component
  emit('addAssignment', selectedEmployee.value.id, selectedTimeBlock.value.time)
  
  closeAssignmentModal()
}

/**
 * Remove the clicked function wherever it carries on across a break or lunch —
 * e.g. coordinator 7:00–8:45, break, coordinator 9:00–11:30 goes as one.
 *
 * Break slots are stepped over whatever they hold, and the walk stops at the first
 * working slot with anything else in it. Only slots holding the removed function
 * are cleared, so a neighbouring block is never trimmed. That includes break slots
 * carrying it: a hand-made block that runs through a break keeps its label there,
 * and the old walk stopped at the break and left it behind — Save then turned it
 * into a stray row starting at the break.
 */
const removeAssignment = () => {
  const emp = selectedEmployee.value
  const shift = selectedShift.value
  const clicked = selectedTimeBlock.value
  if (!emp || !shift || !clicked) return
  if (pressedBlock.value) {
    clearBlock(emp.id, shift, pressedBlock.value)
    closeAssignmentModal()
    return
  }

  const label = getAssignment(emp.id, clicked.time)
  if (!label) {
    closeAssignmentModal()
    return
  }

  const blocks = getShiftTimeBlocks(shift)
  const at = blocks.findIndex((b) => b.time === clicked.time)
  if (at < 0) {
    closeAssignmentModal()
    return
  }
  const continues = (i: number) => blocks[i]!.isBreakTime || getAssignment(emp.id, blocks[i]!.time) === label
  let first = at
  let last = at
  while (first > 0 && continues(first - 1)) first--
  while (last < blocks.length - 1 && continues(last + 1)) last++

  for (let i = first; i <= last; i++) {
    const time = blocks[i]!.time
    if (getAssignment(emp.id, time) === label) {
      updateAssignment(emp.id, time, '')
      updateUntil(emp.id, time, '')
    }
  }

  closeAssignmentModal()
}

// Helper function to clear assignments in a time range
const clearAssignmentsInRange = (employeeId: string, startMinutes: number, endMinutes: number) => {
  let currentMinutes = startMinutes
  while (currentMinutes < endMinutes) {
    const timeSlot = minutesToTime(currentMinutes)
    updateAssignment(employeeId, timeSlot, '')
    updateUntil(employeeId, timeSlot, '')
    currentMinutes += 15
  }
}

</script>

<style scoped>
.shift-grouped-schedule {
  @apply w-full;
  /* Name column: fits "Smith, Christopher" beside the PTO / SS / CI buttons and a badge.
     It was 176px, which cut most names to "Smith, Barba…". */
  --name-col: 240px;
}

.shift-group {
  @apply bg-white rounded-xl border border-gray-200;
  padding: 12px 0 12px 16px; /* top right bottom left - only left/top/bottom padding, no right padding */
  box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1);
  /* Content extends to the right edge of container (no right padding) */
}

.shift-header h2 {
  @apply text-gray-800;
  letter-spacing: -0.025em;
}

.time-blocks-header-grid {
  @apply flex bg-gradient-to-b from-gray-50 to-gray-100 border-b border-gray-300 sticky top-0 z-10;
  box-shadow: 0 2px 4px -1px rgba(0, 0, 0, 0.06);
  /* Ensure header structure matches employee rows exactly */
  align-items: stretch;
}

.employee-name-header {
  @apply px-1.5 py-0.5 text-[10px] font-semibold text-gray-700 border-r border-gray-300 flex-shrink-0;
  background: linear-gradient(135deg, #f9fafb 0%, #f3f4f6 100%);
  box-shadow: inset 0 -1px 0 0 rgba(0, 0, 0, 0.06);
  width: var(--name-col);
  min-width: var(--name-col);
  max-width: var(--name-col);
  box-sizing: border-box;
}

.time-header-grid {
  @apply grid flex-1;
  background: transparent;
  /* Ensure grid starts immediately after employee name header */
  min-width: 0;
  /* No gaps - borders handle separation */
  column-gap: 0;
  row-gap: 0;
  /* Ensure perfect alignment */
  margin: 0;
  padding: 0;
}

.time-block-header-cell {
  @apply relative;
  background: transparent;
  /* Grid will handle width via gridTemplateColumns */
  /* Add border to match content cells for alignment */
  border-right: 1px solid rgba(229, 231, 235, 0.5);
}

.time-hour-marker {
  @apply px-1.5 py-0.5 text-[9px] font-semibold text-gray-700 text-center flex items-center justify-center;
  /* Modern styling with gradient and subtle shadow */
  background: linear-gradient(135deg, #f3f4f6 0%, #e5e7eb 100%);
  border-right: 2px solid #d1d5db;
  border-bottom: 1px solid #e5e7eb;
  box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
  letter-spacing: 0.025em;
  /* Spanning is handled via grid-column in the inline style */
}

.shift-employees {
  @apply divide-y divide-gray-200;
}

.employee-row {
  @apply flex transition-colors duration-150;
  border-bottom: 1px solid rgba(229, 231, 235, 0.6);
  /* Match header structure exactly */
  align-items: stretch;
}

.employee-row:hover {
  background: linear-gradient(to right, #f9fafb 0%, #ffffff 100%);
}

.employee-name {
  @apply px-1.5 py-0.5 text-[10px] font-medium text-gray-900 border-r border-gray-300 flex-shrink-0;
  background: rgba(249, 250, 251, 0.5);
  width: var(--name-col);
  min-width: var(--name-col);
  max-width: var(--name-col);
  box-sizing: border-box;
}

.time-block-content {
  @apply relative;
  /* Grid will handle width via gridTemplateColumns */
  /* Border must match header cells exactly for alignment */
  border-right: 1px solid rgba(229, 231, 235, 0.5);
}

/* Base container for every 15-minute block */
.assignment-cell-full {
  @apply w-full h-full min-h-[28px] flex items-stretch;
}

.assignment-clickable-full {
  @apply w-full h-full px-0 py-0.5 text-[9px] border border-gray-300 cursor-pointer hover:bg-opacity-80 transition-all min-h-[18px] flex items-center justify-center;
}

.assignment-readonly-full {
  @apply w-full h-full border border-gray-300 min-h-[18px];
}

.break-cell-full {
  @apply w-full h-full rounded px-1 text-[7px] md:text-[8px] font-semibold text-center cursor-not-allowed flex items-center justify-center text-white shadow-sm;
  background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%);
  border: 1px solid rgba(37, 99, 235, 0.2);
}

.empty-cell-full {
  @apply w-full h-full rounded border border-gray-200 text-[8px] text-gray-400 flex items-center justify-center;
}

/* Time off: hatched grey over the hours someone is out. See-through, so an
   assignment that clashes with it still shows underneath; the label sits in a
   solid pill so it stays readable over a coloured bar. */
.absence-span {
  @apply rounded-lg border flex items-center justify-center px-1 overflow-hidden;
  border-color: rgba(107, 114, 128, 0.5);
  background: repeating-linear-gradient(135deg, rgba(243, 244, 246, 0.8) 0 6px, rgba(209, 213, 219, 0.8) 6px 12px);
}

.absence-label {
  @apply px-1.5 rounded bg-white text-[10px] font-semibold text-gray-700 whitespace-nowrap overflow-hidden text-ellipsis;
  max-width: 100%;
  box-shadow: 0 0 0 1px rgba(107, 114, 128, 0.35);
}

.no-employees-message {
  @apply border-t border-gray-200 pt-4;
}

@media (max-width: 1400px) {
  .shift-grouped-schedule {
    @apply text-xs;
  }
}
</style>
