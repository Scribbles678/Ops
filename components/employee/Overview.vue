<!--
  Employee Overview dashboard. Rendered inline by pages/employee-overview.vue,
  which owns the chosen employee and period (v-model) so they live in the URL.

  Until Sep 2026 this was a modal opened from the training matrix and the PTO
  calendar; it is now a page reachable from the home screen, and those buttons
  link to it instead.
-->
<template>
  <div class="bg-white rounded-xl shadow border border-gray-200">
    <div>
      <div class="p-6">

        <!-- Filter row: scopes every panel below -->
        <div class="flex flex-wrap items-end gap-3 p-3 bg-gray-50 border border-gray-200 rounded-lg mb-4">
          <div class="flex-1 min-w-[220px]">
            <label class="block text-xs font-medium text-gray-500 mb-1">Employee</label>
            <select
              v-model="employeeId"
              class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-900 text-sm"
            >
              <option value="">Select employee...</option>
              <option v-for="emp in activeEmployees" :key="emp.id" :value="emp.id">
                {{ emp.last_name }}, {{ emp.first_name }}
              </option>
              <!-- Each option says "(inactive)" too: a closed picker shows only the option. -->
              <optgroup v-if="inactiveEmployees.length" label="Inactive">
                <option v-for="emp in inactiveEmployees" :key="emp.id" :value="emp.id">
                  {{ emp.last_name }}, {{ emp.first_name }} (inactive)
                </option>
              </optgroup>
            </select>
          </div>
          <div>
            <label class="block text-xs font-medium text-gray-500 mb-1">Period</label>
            <div class="inline-flex rounded-md border border-gray-300 overflow-hidden">
              <button
                v-for="p in periods"
                :key="p.key"
                type="button"
                @click="period = p.key"
                class="px-3 py-2 text-xs font-medium border-r border-gray-200 last:border-r-0"
                :class="period === p.key ? 'bg-blue-50 text-blue-700' : 'bg-white text-gray-600 hover:bg-gray-50'"
              >{{ p.label }}</button>
            </div>
          </div>
          <!-- Every manual change to this person's record, and who made it.
               Supervisors and above; the endpoint refuses everyone else. -->
          <button
            v-if="canManageTeam(user)"
            @click="showChangeLog = true"
            :disabled="!employeeId"
            class="ml-auto px-3 py-2 text-sm rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40"
          >
            Change log
          </button>
          <button
            @click="exportCsv"
            :disabled="!data"
            class="px-3 py-2 text-sm rounded-md bg-green-600 text-white hover:bg-green-700 disabled:opacity-40"
            :class="canManageTeam(user) ? '' : 'ml-auto'"
          >
            Export CSV
          </button>
        </div>

        <!-- Empty / loading -->
        <div v-if="!employeeId" class="text-sm text-gray-500 py-16 text-center">
          Select an employee to see their overview.
        </div>
        <div v-else-if="loading && !data" class="text-sm text-gray-500 py-16 text-center">Loading…</div>
        <div v-else-if="error" class="bg-red-50 border border-red-200 rounded-md p-3 text-sm text-red-700">
          {{ error }}
        </div>

        <!-- Dashboard. Held at reduced opacity while refetching so there's no skeleton flash. -->
        <div v-else-if="data" :class="loading ? 'opacity-60 transition-opacity' : ''">

          <EmployeeOverviewHeader :employee="data.employee" :leaves="data.leaves ?? []" :today="data.today" />

          <!-- Leave of absence: every one they've had, whatever the period (set on Team Setup). -->
          <div v-if="data.leaves?.length" class="mb-3 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900">
            <p class="font-medium">
              <template v-if="shownLeave">{{ leaveBadge(shownLeave, data.today) }}.</template>
              <template v-else>Leave of absence</template>
            </p>
            <ul class="mt-1 space-y-0.5 text-xs">
              <li v-for="l in data.leaves" :key="l.id">
                <span :class="leaveState(l, data.today) === 'past' ? 'text-violet-700/70' : ''">{{ leaveSpanWithYear(l) }}</span>
                <span v-if="l.notes" class="text-violet-700/80"> — {{ l.notes }}</span>
              </li>
            </ul>
          </div>

          <!-- Summary tiles (a sixth, Attendance points, for admins). The two absence
               rates are Site Metrics' own, with the team's to compare. -->
          <div class="grid grid-cols-2 md:grid-cols-3 gap-2.5 mb-3" :class="data.attendancePoints ? 'lg:grid-cols-6' : 'lg:grid-cols-5'">
            <div class="border border-gray-200 rounded-lg p-3">
              <div class="text-[10px] uppercase tracking-wide text-gray-500 font-medium">Days scheduled</div>
              <div class="text-2xl font-bold text-gray-900 leading-tight">{{ data.summary.daysScheduled }}</div>
              <div class="text-[11px] text-gray-500">
                {{ data.summary.firstDate ? shortDate(data.summary.firstDate) + ' – ' + shortDate(data.summary.lastDate) : 'No schedule data' }}
              </div>
            </div>
            <div class="border border-gray-200 rounded-lg p-3">
              <div class="text-[10px] uppercase tracking-wide text-gray-500 font-medium">Time off taken</div>
              <div class="text-2xl font-bold text-gray-900 leading-tight">{{ data.summary.absenceHours }}<span class="text-sm font-medium text-gray-500 ml-0.5">h</span></div>
              <div class="text-[11px] text-gray-500">
                {{ absenceCount }} occurrence{{ absenceCount === 1 ? '' : 's' }}<template v-if="data.summary.bookedCount"> · {{ data.summary.bookedHours }}h booked ahead</template>
              </div>
            </div>
            <template v-if="data.rates">
              <div class="border border-gray-200 rounded-lg p-3">
                <div class="flex items-center justify-between gap-1">
                  <div class="text-[10px] uppercase tracking-wide text-gray-500 font-medium">Planned absence</div>
                  <UiHelpButton v-bind="plannedHelp" class="-my-1 -mr-1" />
                </div>
                <div class="text-2xl font-bold text-gray-900 leading-tight tabular-nums">{{ fmtPct(data.rates.person.plannedPct) }}</div>
                <div class="text-[11px] text-gray-500">
                  {{ data.rates.person.scheduledHours ? `${fmtHours(data.rates.person.plannedHours)} of ${fmtHours(data.rates.person.scheduledHours)} scheduled` : 'No scheduled days' }}
                </div>
                <div class="text-[11px] text-gray-500">Team: {{ fmtPct(data.rates.team.plannedPct) }}</div>
              </div>
              <div class="border border-gray-200 rounded-lg p-3">
                <div class="flex items-center justify-between gap-1">
                  <div class="text-[10px] uppercase tracking-wide text-gray-500 font-medium">Unplanned absence</div>
                  <UiHelpButton v-bind="unplannedHelp" class="-my-1 -mr-1" />
                </div>
                <div class="text-2xl font-bold leading-tight tabular-nums" :class="overUnplannedGoal ? 'text-amber-600' : 'text-gray-900'">{{ fmtPct(data.rates.person.unplannedPct) }}</div>
                <div class="text-[11px] text-gray-500">
                  {{ countOf(data.rates.person.unplannedCount, 'absence') }} · {{ countOf(data.rates.person.callIns, 'call-in') }}
                </div>
                <div class="text-[11px] text-gray-500">
                  Team: {{ fmtPct(data.rates.team.unplannedPct) }}<template v-if="data.rates.goalUnplannedPct !== null"> · goal under {{ data.rates.goalUnplannedPct }}%</template>
                </div>
              </div>
            </template>
            <div class="border border-gray-200 rounded-lg p-3">
              <div class="text-[10px] uppercase tracking-wide text-gray-500 font-medium">Functions worked</div>
              <div class="text-2xl font-bold text-gray-900 leading-tight">{{ data.summary.functionsWorked }}</div>
              <div class="text-[11px] text-gray-500">of {{ data.summary.functionsTrained }} trained</div>
            </div>
            <div v-if="data.attendancePoints" class="border border-gray-200 rounded-lg p-3">
              <div class="text-[10px] uppercase tracking-wide text-gray-500 font-medium">Attendance points</div>
              <div class="text-2xl font-bold leading-tight" :class="data.attendancePoints.total > 0 ? 'text-amber-600' : 'text-gray-900'">{{ fmtPoints(data.attendancePoints.total) }}</div>
            </div>
          </div>

          <!-- WORK MIX -->
          <div class="border border-gray-200 rounded-lg p-4 mb-3">
              <div class="flex justify-between items-baseline mb-3">
                <h3 class="font-semibold text-gray-900 text-sm">Work mix</h3>
                <button
                  @click="showMixTable = !showMixTable"
                  class="text-xs text-blue-600 hover:text-blue-800"
                >{{ showMixTable ? 'Chart view' : 'Table view' }}</button>
              </div>

              <div v-if="!data.workMix.length" class="text-sm text-gray-500 py-6 text-center">
                No scheduled assignments in this period.
              </div>

              <!-- Bars: one series, one colour. The function's own colour rides as a
                   chip so it stays recognisable against the schedule grid. -->
              <div v-else-if="!showMixTable" class="space-y-0.5">
                <div
                  v-for="m in data.workMix"
                  :key="m.id"
                  class="grid grid-cols-[110px_1fr_96px] items-center gap-3 py-1 px-1.5 rounded hover:bg-gray-50"
                  :title="`${m.name} — ${m.hours}h over ${m.days} day${m.days === 1 ? '' : 's'}`"
                >
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="w-2.5 h-2.5 rounded-sm flex-none" :style="{ backgroundColor: m.color }"></span>
                    <span class="text-[13px] text-gray-800 truncate">{{ m.name }}</span>
                  </div>
                  <div class="h-2.5 bg-gray-100 rounded-sm overflow-hidden">
                    <div class="h-full bg-blue-600 rounded-r-sm" :style="{ width: barWidth(m.hours) }"></div>
                  </div>
                  <div class="text-xs text-right tabular-nums text-gray-900">
                    {{ m.hours }}h <span class="text-gray-400">{{ m.share }}%</span>
                  </div>
                </div>
              </div>

              <div v-else class="overflow-x-auto">
                <table class="min-w-full text-xs">
                  <thead class="bg-gray-50">
                    <tr>
                      <th class="px-2 py-1.5 text-left font-medium text-gray-500">Function</th>
                      <th class="px-2 py-1.5 text-right font-medium text-gray-500">Hours</th>
                      <th class="px-2 py-1.5 text-right font-medium text-gray-500">Days</th>
                      <th class="px-2 py-1.5 text-right font-medium text-gray-500">Share</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-gray-100">
                    <tr v-for="m in data.workMix" :key="m.id">
                      <td class="px-2 py-1.5 text-gray-800">{{ m.name }}</td>
                      <td class="px-2 py-1.5 text-right tabular-nums">{{ m.hours }}</td>
                      <td class="px-2 py-1.5 text-right tabular-nums">{{ m.days }}</td>
                      <td class="px-2 py-1.5 text-right tabular-nums">{{ m.share }}%</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div v-if="data.workMix.length" class="mt-3 pt-3 border-t border-gray-100 text-xs text-gray-600 space-y-1">
                <div>
                  <b class="text-gray-900">{{ data.summary.blocksPerDay }}</b> assignment blocks per day ·
                  <b class="text-gray-900">{{ data.summary.avgBlockHours }}h</b> average block length
                </div>
                <div v-if="data.skills.teamAvgWorked !== null">
                  Team average is {{ data.skills.teamAvgWorked }} functions per person.
                  <span v-if="data.summary.functionsWorked > data.skills.teamAvgWorked">Above average.</span>
                  <span v-else-if="data.summary.functionsWorked < data.skills.teamAvgWorked">Below average.</span>
                  <span v-else>In line.</span>
                </div>
              </div>
            </div>

          <!-- ATTENDANCE -->
          <div class="border border-gray-200 rounded-lg p-4 mb-3">
            <div class="flex justify-between items-baseline mb-3">
              <h3 class="font-semibold text-gray-900 text-sm">Attendance &amp; requests</h3>
              <button
                v-if="data.attendancePoints"
                @click="openPointModal"
                class="text-xs text-blue-600 hover:text-blue-800"
              >+ Add attendance point</button>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-3 gap-6">

              <div>
                <div class="text-[10px] uppercase tracking-wide text-gray-500 font-medium mb-2">Time off taken</div>
                <div v-if="!absenceCount" class="text-sm text-gray-400 py-3">None in this period.</div>
                <template v-else>
                  <!-- Planned, then unplanned (the Site Metrics rule), each by kind. -->
                  <div v-for="g in timeOffGroups" :key="g.title">
                    <div class="flex justify-between items-center py-1 border-b border-gray-200 text-xs font-bold text-gray-900">
                      <span class="flex items-center gap-1.5">
                        <span class="h-2.5 w-2.5 rounded-sm" :class="g.swatch" aria-hidden="true"></span>{{ g.title }}
                      </span>
                      <span class="tabular-nums">{{ fmtHours(g.hours) }}</span>
                    </div>
                    <div
                      v-for="k in g.kinds"
                      :key="k.kind"
                      class="flex justify-between items-baseline py-1 pl-4 border-b border-gray-100 text-[13px]"
                    >
                      <span class="text-gray-700">{{ ptoTypeLabel(k.kind) }}</span>
                      <span class="tabular-nums text-gray-900">{{ k.count }} · {{ fmtHours(k.hours) }}</span>
                    </div>
                    <div v-if="g.sickHours" class="flex justify-between items-baseline py-1 pl-4 text-xs text-blue-800">
                      <span>of which protected sick time</span>
                      <span class="tabular-nums">{{ fmtHours(g.sickHours) }}</span>
                    </div>
                  </div>
                  <div class="flex justify-between items-baseline py-1 text-[13px] font-semibold">
                    <span>Total</span>
                    <span class="tabular-nums">{{ fmtHours(data.attendance.totalHours) }}</span>
                  </div>
                </template>
              </div>

              <div>
                <div class="text-[10px] uppercase tracking-wide text-gray-500 font-medium mb-2">Requests</div>
                <div class="flex justify-between items-baseline py-1 border-b border-gray-100 text-[13px]">
                  <span class="text-gray-700">Submitted</span><span class="tabular-nums">{{ data.attendance.requestsSubmitted }}</span>
                </div>
                <div class="flex justify-between items-baseline py-1 border-b border-gray-100 text-[13px]">
                  <span class="text-gray-700">Approved</span><span class="tabular-nums text-green-700">{{ data.attendance.requestsApproved }}</span>
                </div>
                <div class="flex justify-between items-baseline py-1 border-b border-gray-100 text-[13px]">
                  <span class="text-gray-700">Rejected</span><span class="tabular-nums" :class="data.attendance.requestsRejected ? 'text-red-700' : ''">{{ data.attendance.requestsRejected }}</span>
                </div>
                <div class="flex justify-between items-baseline py-1 border-b border-gray-100 text-[13px]">
                  <span class="text-gray-700">Shift changes</span><span class="tabular-nums">{{ data.attendance.shiftChanges }}</span>
                </div>
                <div class="flex justify-between items-baseline py-1 text-[13px]">
                  <span class="text-gray-700">Avg notice given</span>
                  <span class="tabular-nums">{{ data.attendance.avgNoticeBusinessDays !== null ? data.attendance.avgNoticeBusinessDays + ' days' : '—' }}</span>
                </div>
              </div>

              <div>
                <div class="text-[10px] uppercase tracking-wide text-gray-500 font-medium mb-2">Unplanned absences by weekday</div>
                <div v-if="!unplannedCount" class="text-sm text-gray-400 py-3">No unplanned absences in this period.</div>
                <template v-else>
                  <div class="flex items-end gap-1.5 h-24">
                    <div v-for="d in weekdayBars" :key="d.label" class="flex-1 flex flex-col items-center justify-end gap-1 h-full">
                      <span class="text-[11px] tabular-nums" :class="d.peak ? 'text-gray-900 font-semibold' : 'text-gray-500'">{{ d.n }}</span>
                      <div
                        class="w-full bg-[#eb6834] rounded-t-sm"
                        :class="d.peak ? '' : 'opacity-35'"
                        :style="{ height: d.h }"
                      ></div>
                      <span class="text-[10px] text-gray-500">{{ d.label }}</span>
                    </div>
                  </div>
                  <div v-if="mondayFridayShare >= 60" class="mt-2 text-xs text-gray-600">
                    <span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">Pattern</span>
                    {{ mondayFridayShare }}% of unplanned absences fall on Mon or Fri.
                  </div>
                </template>
              </div>
            </div>

            <!-- Stand-ups missed or come to late (utils/attendance.ts). Supervisors and up: null for
                 everyone else, so the block isn't there at all. -->
            <div v-if="data.standUps" class="mt-4 pt-3 border-t border-gray-100">
              <div class="flex flex-wrap items-center justify-between gap-x-3 mb-2">
                <div class="flex items-center gap-1"><h4 class="text-sm font-semibold text-gray-900">Start of shift</h4><UiHelpButton title="Start of shift" :how="STAND_UP_HELP" /></div>
                <span class="text-sm text-gray-700 tabular-nums">On time {{ data.standUps.onTime }} · Late {{ data.standUps.late }}<template v-if="data.standUps.late"> ({{ data.standUps.overGrace }} over {{ LATE_GRACE_MINUTES }} min)</template> · Not here {{ data.standUps.notHere }}</span>
              </div>
              <p v-if="!data.standUps.entries.length" class="text-sm text-gray-600 py-2">{{ data.standUps.onTime ? 'Never late or missing in this period.' : 'No attendance taken in this period.' }}</p>
              <ul v-else class="max-h-60 overflow-y-auto divide-y divide-gray-200 text-sm">
                <li v-for="s in data.standUps.entries" :key="s.id" class="flex items-center justify-between gap-2 py-1">
                  <span class="min-w-0"><span class="font-medium text-gray-900">{{ longDate(s.date) }}</span> <span :class="s.meaning.kind === 'late' && !s.meaning.overGrace ? 'text-gray-700' : 'text-orange-800'">{{ standUpText(s) }}</span> <span class="text-gray-600">· {{ s.shift }} shift{{ s.by ? `, marked by ${s.by}` : '' }}</span></span>
                  <button type="button" class="link flex-none" :aria-label="`Remove the mark on ${longDate(s.date)}`" @click="removeStandUp(s)">Remove</button>
                </li>
              </ul>
            </div>

            <!-- Attendance points in this period. Admin-only (null for everyone
                 else). Every entry stays readable and deletable, so a mis-click
                 can be corrected. -->
            <div v-if="data.attendancePoints" class="mt-4 pt-3 border-t border-gray-100">
              <div class="flex justify-between items-baseline mb-2">
                <div class="text-[10px] uppercase tracking-wide text-gray-500 font-medium">Attendance points</div>
                <span class="text-xs text-gray-500 tabular-nums">{{ fmtPoints(data.attendancePoints.total) }} total in this period</span>
              </div>
              <div v-if="!data.attendancePoints.entries.length" class="text-sm text-gray-400 py-2">None in this period.</div>
              <div v-else class="max-h-40 overflow-y-auto">
                <div
                  v-for="p in data.attendancePoints.entries"
                  :key="p.id"
                  class="flex items-start justify-between gap-2 py-1 text-xs border-b border-gray-50 last:border-b-0"
                >
                  <div class="min-w-0 flex items-start gap-2">
                    <span
                      class="flex-none px-1.5 py-0.5 rounded font-semibold tabular-nums"
                      :class="p.points >= 1 ? 'bg-amber-100 text-amber-800' : 'bg-amber-50 text-amber-700'"
                    >{{ fmtPoints(p.points) }} pt</span>
                    <div class="min-w-0">
                      <span class="tabular-nums text-gray-700">{{ longDate(p.point_date) }}</span>
                      <span v-if="p.logged_by" class="ml-2 text-gray-400">by {{ p.logged_by }}</span>
                      <div v-if="p.notes" class="text-gray-600 whitespace-pre-wrap break-words">{{ p.notes }}</div>
                    </div>
                  </div>
                  <button type="button" @click="deletePoint(p)" class="flex-none inline-flex h-7 w-7 items-center justify-center rounded text-base text-gray-400 hover:bg-red-50 hover:text-red-600" :aria-label="`Delete the attendance point on ${longDate(p.point_date)}`" title="Delete"><span aria-hidden="true">&times;</span></button>
                </div>
              </div>
            </div>
          </div>

          <!-- PERFORMANCE: errors + notes. Admin-only; the API returns null for
               everyone else, so this whole block simply isn't rendered. -->
          <template v-if="data.canSeePerformance && data.performance">

            <!-- ERRORS — full width -->
            <div class="border border-gray-200 rounded-lg p-4 mb-3">
              <div class="flex justify-between items-baseline mb-1">
                <h3 class="font-semibold text-gray-900 text-sm">Errors logged</h3>
                <button @click="showErrorForm = !showErrorForm" class="text-xs text-blue-600 hover:text-blue-800">
                  {{ showErrorForm ? 'Cancel' : '+ Log an error' }}
                </button>
              </div>
              <p class="text-xs text-gray-500 mb-3">
                Rolling {{ data.performance.windowDays }}-day count: each point is the errors logged in the
                {{ data.performance.windowDays }} days up to it. Counts, not a rate — someone working more
                hours will naturally show more.
              </p>

              <!-- Add form -->
              <form v-if="showErrorForm" @submit.prevent="submitError" class="bg-gray-50 border border-gray-200 rounded-md p-3 mb-3 space-y-2">
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[11px] font-medium text-gray-600 mb-1">Date</label>
                    <input v-model="errorForm.error_date" type="date" required
                      class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded bg-white" />
                  </div>
                  <div>
                    <label class="block text-[11px] font-medium text-gray-600 mb-1">Function</label>
                    <select v-model="errorForm.job_function_id"
                      class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded bg-white">
                      <option value="">Unspecified</option>
                      <option v-for="f in jobFunctions" :key="f.id" :value="f.id">{{ f.name }}</option>
                    </select>
                  </div>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[11px] font-medium text-gray-600 mb-1">How many</label>
                    <input v-model.number="errorForm.error_count" type="number" min="1" required
                      class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded bg-white" />
                  </div>
                  <div>
                    <label class="block text-[11px] font-medium text-gray-600 mb-1">Type (optional)</label>
                    <input v-model="errorForm.error_type" list="error-types" placeholder="e.g. wrong quantity"
                      class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded bg-white" />
                    <datalist id="error-types">
                      <option v-for="t in ERROR_TYPES" :key="t" :value="t"></option>
                    </datalist>
                  </div>
                </div>
                <div>
                  <label class="block text-[11px] font-medium text-gray-600 mb-1">Notes (optional)</label>
                  <input v-model="errorForm.notes" placeholder="Order number, what happened…"
                    class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded bg-white" />
                </div>
                <div v-if="errorFormError" class="text-xs text-red-600">{{ errorFormError }}</div>
                <button type="submit" :disabled="savingError"
                  class="w-full px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50">
                  {{ savingError ? 'Saving…' : 'Log error' }}
                </button>
              </form>

              <div v-if="!data.performance.totalErrors" class="text-sm text-gray-500 py-6 text-center">
                No errors logged in this period.
              </div>

              <template v-else>
                <div class="flex flex-wrap items-baseline gap-x-6 gap-y-2 mb-3">
                  <div>
                    <div class="text-2xl font-bold text-gray-900 leading-none">{{ data.performance.totalErrors }}</div>
                    <div class="text-[11px] text-gray-500 mt-0.5">errors in this period</div>
                  </div>
                  <div class="text-xs text-gray-600">
                    across {{ data.performance.errorEntries }} entr{{ data.performance.errorEntries === 1 ? 'y' : 'ies' }}
                    <span v-if="data.performance.byFunction.length">
                      · mostly {{ data.performance.byFunction[0].name }} ({{ data.performance.byFunction[0].count }})
                    </span>
                    <span v-if="data.performance.peak30">
                      · peaked at <b class="text-gray-900">{{ data.performance.peak30 }}</b> in a 30-day window
                    </span>
                  </div>
                </div>

                <!-- Rolling 30-day trend. Single series, one colour, so no legend.
                     Endpoint is labelled so the current figure reads without hovering. -->
                <div class="relative" @pointerleave="onChartLeave">
                  <!-- Every value is also in the list under the chart; this names the gist. -->
                  <svg :viewBox="`0 0 ${CHART.w} ${CHART.h}`" preserveAspectRatio="none"
                       class="w-full block" style="height:180px; overflow:visible"
                       role="img" :aria-label="chartSummary">
                    <!-- gridlines + y ticks -->
                    <g>
                      <template v-for="t in chartTicks" :key="t.v">
                        <line :x1="CHART.padL" :y1="t.y" :x2="CHART.w - CHART.padR" :y2="t.y"
                              stroke="#f3f4f6" stroke-width="1" />
                        <text :x="CHART.padL - 8" :y="t.y + 3.5" text-anchor="end"
                              font-size="10" fill="#9ca3af" font-family="system-ui">{{ t.v }}</text>
                      </template>
                    </g>
                    <!-- x labels -->
                    <text v-for="l in chartXLabels" :key="l.x" :x="l.x" :y="CHART.h - 8"
                          text-anchor="middle" font-size="10" fill="#9ca3af" font-family="system-ui">{{ l.label }}</text>

                    <defs>
                      <linearGradient id="errFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#2563eb" stop-opacity="0.22" />
                        <stop offset="100%" stop-color="#2563eb" stop-opacity="0" />
                      </linearGradient>
                    </defs>
                    <path :d="chartArea" fill="url(#errFill)" />
                    <path :d="chartLine" fill="none" stroke="#2563eb" stroke-width="2" stroke-linejoin="round" />

                    <!-- crosshair -->
                    <line v-if="hoverPoint" :x1="hoverPoint.x" :y1="CHART.padT" :x2="hoverPoint.x" :y2="CHART.h - CHART.padB"
                          stroke="#9ca3af" stroke-width="1" />
                    <circle v-if="hoverPoint" :cx="hoverPoint.x" :cy="hoverPoint.y" r="4"
                            fill="#2563eb" stroke="#fff" stroke-width="2" />

                    <!-- endpoint marker + direct label -->
                    <circle v-if="chartPoints.length" :cx="chartPoints[chartPoints.length - 1].x"
                            :cy="chartPoints[chartPoints.length - 1].y" r="3.5"
                            fill="#2563eb" stroke="#fff" stroke-width="2" />
                    <text v-if="chartPoints.length" :x="chartPoints[chartPoints.length - 1].x - 6"
                          :y="chartPoints[chartPoints.length - 1].y - 9" text-anchor="end"
                          font-size="11" font-weight="600" fill="#2563eb" font-family="system-ui">
                      {{ data.performance.current30 }} in last {{ data.performance.windowDays }}d
                    </text>

                    <!-- hit columns: a wide target rather than a pinpoint on the line -->
                    <rect v-for="(p, i) in chartPoints" :key="'hit' + i"
                          :x="p.x - chartHitWidth / 2" :y="CHART.padT"
                          :width="chartHitWidth" :height="CHART.h - CHART.padT - CHART.padB"
                          fill="transparent" @pointerenter="hoverPoint = p" @pointerdown="hoverPoint = p" />
                  </svg>
                  <div v-if="hoverPoint"
                       class="absolute pointer-events-none bg-gray-900 text-white text-[11px] rounded px-2 py-1 whitespace-nowrap"
                       :style="tooltipStyle">
                    {{ longDate(hoverPoint.date) }} — {{ hoverPoint.count }} in prior {{ data.performance.windowDays }} days
                  </div>
                </div>

                <!-- Recent entries: every value stays readable without the chart -->
                <div class="mt-3 pt-3 border-t border-gray-100 max-h-40 overflow-y-auto">
                  <div
                    v-for="e in data.performance.errors.slice(0, 12)"
                    :key="e.id"
                    class="flex items-start justify-between gap-2 py-1 text-xs border-b border-gray-50 last:border-b-0"
                  >
                    <div class="min-w-0">
                      <span class="tabular-nums text-gray-700">{{ shortDate(e.error_date) }}</span>
                      <span class="text-gray-900 ml-2">{{ e.job_function_name || 'Unspecified' }}</span>
                      <span v-if="e.error_count > 1" class="ml-1 text-gray-500">×{{ e.error_count }}</span>
                      <span v-if="e.error_type" class="ml-2 text-gray-500">{{ e.error_type }}</span>
                      <div v-if="e.notes" class="text-gray-400 truncate">{{ e.notes }}</div>
                    </div>
                    <button type="button" @click="deleteError(e)" class="flex-none inline-flex h-7 w-7 items-center justify-center rounded text-base text-gray-400 hover:bg-red-50 hover:text-red-600" :aria-label="`Delete the error logged on ${longDate(e.error_date)}`" title="Delete"><span aria-hidden="true">&times;</span></button>
                  </div>
                </div>
              </template>
            </div>

            <!-- NOTES — full width -->
            <div class="border border-gray-200 rounded-lg p-4 mb-3">
              <div class="flex justify-between items-baseline mb-1">
                <h3 class="font-semibold text-gray-900 text-sm">Performance notes</h3>
                <button @click="showNoteForm = !showNoteForm" class="text-xs text-blue-600 hover:text-blue-800">
                  {{ showNoteForm ? 'Cancel' : '+ Write a note' }}
                </button>
              </div>
              <p class="text-xs text-gray-500 mb-3">Visible to Team Leads and above.</p>

              <!-- Quick add: one click logs it against today. Hidden for now (SHOW_QUICK_ADD). -->
              <div v-if="SHOW_QUICK_ADD" class="bg-gray-50 border border-gray-200 rounded-md p-2.5 mb-3">
                <div class="flex items-center justify-between mb-2">
                  <span class="text-[11px] font-medium text-gray-600 uppercase tracking-wide">Quick add · today</span>
                  <span v-if="quickToast" class="text-[11px] text-gray-600">
                    {{ quickToast.label }} logged ·
                    <button @click="undoQuick" class="text-blue-600 hover:text-blue-800 underline">Undo</button>
                  </span>
                </div>
                <!-- Grouped so praise and concerns don't read as one undifferentiated pile -->
                <div class="space-y-2">
                  <div v-for="grp in [{ k: 'positive', label: 'Positive', items: quickPositive },
                                      { k: 'concern', label: 'Needs attention', items: quickConcern }]" :key="grp.k">
                    <div class="text-[10px] uppercase tracking-wide text-gray-400 mb-1">{{ grp.label }}</div>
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
                <p v-if="quickError" class="text-[11px] text-red-600 mt-1.5">{{ quickError }}</p>
                <p v-else-if="data.performance.tagCounts.length" class="text-[11px] text-gray-500 mt-1.5">
                  Counts show how many times each has been logged in this period.
                </p>
              </div>

              <form v-if="showNoteForm" @submit.prevent="submitNote" class="bg-gray-50 border border-gray-200 rounded-md p-3 mb-3 space-y-2">
                <div class="grid grid-cols-2 gap-2">
                  <div>
                    <label class="block text-[11px] font-medium text-gray-600 mb-1">Date</label>
                    <input v-model="noteForm.note_date" type="date" required
                      class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded bg-white" />
                  </div>
                  <div>
                    <label class="block text-[11px] font-medium text-gray-600 mb-1">Category</label>
                    <select v-model="noteForm.category"
                      class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded bg-white">
                      <option value="positive">Positive</option>
                      <option value="coaching">Coaching</option>
                      <option value="concern">Concern</option>
                      <option value="general">General</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label class="block text-[11px] font-medium text-gray-600 mb-1">Note</label>
                  <textarea v-model="noteForm.body" rows="3" required maxlength="5000"
                    placeholder="What happened, what was discussed…"
                    class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded bg-white"></textarea>
                </div>
                <div v-if="noteFormError" class="text-xs text-red-600">{{ noteFormError }}</div>
                <button type="submit" :disabled="savingNote"
                  class="w-full px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50">
                  {{ savingNote ? 'Saving…' : 'Save note' }}
                </button>
              </form>

              <div v-if="!data.performance.notes.length" class="text-sm text-gray-500 py-6 text-center">
                No notes recorded in this period.
              </div>
              <!-- Full width lets several notes be read at once during a review. -->
              <div v-else class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                <div
                  v-for="n in data.performance.notes"
                  :key="n.id"
                  class="border border-gray-200 border-l-[3px] rounded-md p-2.5"
                  :class="noteRailClass(n.category)"
                >
                  <div class="flex items-center justify-between gap-2 mb-1">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="px-1.5 py-0.5 rounded text-[10px] font-medium" :class="noteCategoryClass(n.category)">
                        {{ n.category }}
                      </span>
                      <span class="text-[11px] text-gray-500 tabular-nums">{{ shortDate(n.note_date) }}</span>
                    </div>
                    <button type="button" @click="deleteNote(n)" class="flex-none inline-flex h-7 w-7 items-center justify-center rounded text-base text-gray-400 hover:bg-red-50 hover:text-red-600" :aria-label="`Delete the ${n.category} note from ${longDate(n.note_date)}`" title="Delete"><span aria-hidden="true">&times;</span></button>
                  </div>
                  <p class="text-[13px] text-gray-800 whitespace-pre-wrap break-words">{{ n.body }}</p>
                  <div class="text-[10px] text-gray-400 mt-1">
                    {{ n.author }}<span v-if="n.updated_at !== n.created_at"> · edited</span>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- ACTIVITY LOG — paged, ACTIVITY_PAGE_SIZE rows at a time -->
          <div class="border border-gray-200 rounded-lg p-4">
            <div class="flex justify-between items-baseline mb-3">
              <h3 class="font-semibold text-gray-900 text-sm">Activity log</h3>
              <span v-if="data.activity.length > ACTIVITY_PAGE_SIZE" class="text-xs text-gray-500 tabular-nums">
                {{ activityRange.from }}–{{ activityRange.to }} of {{ data.activity.length }}
              </span>
            </div>
            <div v-if="!data.activity.length" class="text-sm text-gray-500 py-4 text-center">
              No requests or time off in this period.
            </div>
            <div v-else class="overflow-x-auto">
              <table class="min-w-full text-sm">
                <thead class="bg-gray-50">
                  <tr>
                    <th class="px-3 py-2 text-left font-medium text-gray-500">Date</th>
                    <th class="px-3 py-2 text-left font-medium text-gray-500">Type</th>
                    <th class="px-3 py-2 text-left font-medium text-gray-500">Time</th>
                    <th class="px-3 py-2 text-left font-medium text-gray-500">Status</th>
                    <th class="px-3 py-2 text-left font-medium text-gray-500">Notes / reason</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-gray-100">
                  <tr v-for="row in activityPage" :key="row.id">
                    <td class="px-3 py-2 whitespace-nowrap">{{ longDate(row.date) }}</td>
                    <td class="px-3 py-2">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="whitespace-nowrap">{{ activityType(row) }}</span>
                        <span v-if="row.unplanned" class="whitespace-nowrap rounded-full border border-orange-200 bg-orange-50 px-2 text-[11px] font-semibold text-orange-800">Unplanned</span>
                        <span v-if="row.sick" class="whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-2 text-[11px] font-semibold text-blue-800">Protected sick time</span>
                      </div>
                    </td>
                    <td class="px-3 py-2 text-gray-500 whitespace-nowrap">{{ activityTime(row) || '—' }}</td>
                    <td class="px-3 py-2">
                      <span class="px-2 py-0.5 rounded-full text-xs font-medium" :class="statusClass(row.status)">
                        {{ statusLabel(row.status) }}
                      </span>
                    </td>
                    <td class="px-3 py-2 text-gray-500 max-w-[280px] truncate" :title="row.notes || ''">{{ row.notes || '—' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-if="activityPageCount > 1" class="flex items-center justify-between mt-3 pt-3 border-t border-gray-100 text-xs">
              <button
                type="button"
                @click="activityPageIndex--"
                :disabled="activityPageIndex === 0"
                class="px-3 py-1.5 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white"
              >← Newer</button>
              <span class="text-gray-500 tabular-nums">Page {{ activityPageIndex + 1 }} of {{ activityPageCount }}</span>
              <button
                type="button"
                @click="activityPageIndex++"
                :disabled="activityPageIndex >= activityPageCount - 1"
                class="px-3 py-1.5 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white"
              >Older →</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <AuditChangeLogModal
      v-if="showChangeLog && employeeId"
      :title="`Change log — ${data?.employee?.name ?? 'this employee'}`"
      subtitle="Every manual change to this person's requests, time off, leaves of absence, attendance points, notes and errors."
      :employee-id="employeeId"
      @close="showChangeLog = false"
    />

    <!-- Add attendance point. Half or full, on a date, optional note. -->
    <UiModal v-if="showPointModal" title="Add attendance point" size="sm" :busy="savingPoint" @close="closePointModal">
      <form id="attendance-point-form" @submit.prevent="submitPoint">
        <p class="text-xs text-gray-500 mb-3">{{ data?.employee?.name }}</p>

        <!-- The choice, first and large: this is the thing that must not be fumbled. -->
        <div class="grid grid-cols-2 gap-2 mb-3" role="group" aria-label="Points">
          <button
            v-for="opt in POINT_OPTIONS"
            :key="opt.value"
            type="button"
            :aria-pressed="pointForm.points === opt.value"
            :data-autofocus="pointForm.points === opt.value ? '' : undefined"
            @click="pointForm.points = opt.value"
            class="rounded-lg border-2 px-3 py-3 text-center transition"
            :class="pointForm.points === opt.value
              ? 'border-amber-500 bg-amber-50 text-amber-900'
              : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'"
          >
            <div class="text-2xl font-bold leading-none tabular-nums">{{ opt.label }}</div>
            <div class="text-[11px] mt-1">{{ opt.hint }}</div>
          </button>
        </div>

        <div class="mb-3">
          <label for="attendance-point-date" class="block text-[11px] font-medium text-gray-600 mb-1">Date</label>
          <input id="attendance-point-date" v-model="pointForm.point_date" type="date" required
            class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded bg-white" />
        </div>
        <div>
          <label for="attendance-point-note" class="block text-[11px] font-medium text-gray-600 mb-1">Note (optional)</label>
          <textarea id="attendance-point-note" v-model="pointForm.notes" rows="2" maxlength="2000"
            placeholder="What happened…"
            class="w-full px-2 py-1.5 text-sm border border-gray-300 rounded bg-white"></textarea>
        </div>

        <p v-if="pointFormError" role="alert" class="mt-3 text-xs text-red-600">{{ pointFormError }}</p>
      </form>
      <template #footer>
        <button
          type="button"
          :disabled="savingPoint"
          @click="closePointModal"
          class="px-3 py-2 text-sm rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200 font-medium disabled:opacity-50"
        >Cancel</button>
        <button
          type="submit"
          form="attendance-point-form"
          :disabled="savingPoint"
          class="px-3 py-2 text-sm rounded-md bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 font-medium"
        >{{ savingPoint ? 'Saving…' : `Add ${fmtPoints(pointForm.points)} point` }}</button>
      </template>
    </UiModal>

    <!-- Delete confirmation: names the exact record, so a mis-click can't quietly
         remove someone's history. A failed delete stays open and says why. -->
    <UiConfirmDialog
      v-if="pendingDelete"
      :title="pendingDelete.title"
      :message="pendingDelete.message"
      confirm-label="Delete"
      busy-label="Deleting…"
      danger
      :busy="deleting"
      :error="deleteFailure"
      @confirm="confirmDelete"
      @cancel="pendingDelete = null"
    >
      <div class="mt-3 rounded-md border border-gray-200 bg-gray-50 p-2.5">
        <p class="text-[13px] text-gray-800 whitespace-pre-wrap break-words">{{ pendingDelete.detail }}</p>
        <p v-if="pendingDelete.sub" class="text-[11px] text-gray-500 mt-1">{{ pendingDelete.sub }}</p>
      </div>
    </UiConfirmDialog>
  </div>
</template>

<script lang="ts">
/** The period presets, exported so the page can validate a ?period= value. */
export const OVERVIEW_PERIODS = [
  { key: '7d', label: '7d' },
  { key: '30d', label: '30d' },
  { key: '90d', label: '90d' },
  { key: '12mo', label: '12mo' },
  { key: 'all', label: 'All' },
] as const
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number]['key']
</script>

<script setup lang="ts">
import { canManageTeam } from '~/utils/roles'
import { leaveBadge, leaveDay, leaveState, leaveToShow, type LeaveDates } from '~/utils/leaveDisplay'
import { formatTimeOfDay, ptoTimeLabel, ptoTypeLabel } from '~/utils/ptoDisplay'
import { LATE_GRACE_MINUTES, siteMinutes } from '~/utils/attendance'
import { requestTimeLabel, requestTypeLabel } from '~/utils/requestDisplay'
import { downloadCsv } from '~/utils/csv'
import { countOf, fmtPct } from '~/utils/siteMetricsDisplay'
import { personRateHelp } from '~/utils/siteMetricsHelp'
import { separationReasonLabel } from '~/utils/separations'
import type { PersonAbsenceRates } from '~/utils/siteMetricsTypes'

// Both are v-models: the page keeps them in the URL so an overview is
// bookmarkable and Back/Forward work.
const employeeId = defineModel<string>('employeeId', { default: '' })
const period = defineModel<OverviewPeriod>('period', { default: 'all' })

const { employees, fetchEmployees } = useEmployees()
// The picker lists inactive people too, after the active ones: it used to list
// active only, so a deactivated person's history couldn't be reached.
const activeEmployees = computed(() => employees.value.filter((e: any) => e.is_active !== false))
const inactiveEmployees = computed(() => employees.value.filter((e: any) => e.is_active === false))
const { jobFunctions, fetchJobFunctions } = useJobFunctions()
const { user } = useAuth()
const showChangeLog = ref(false)

const data = ref<any>(null)
const loading = ref(false)
const error = ref('')
const showMixTable = ref(false)

/** The leave running on the site's today, else the next one (server answers `today`). */
const shownLeave = computed(() => (data.value?.leaves?.length ? leaveToShow(data.value.leaves, data.value.today) : null))
/** "Nov 2, 2026 – Dec 15, 2026": the list spans years, so it says which. */
const leaveSpanWithYear = (l: LeaveDates) =>
  l.end_date
    ? `${leaveDay(l.start_date, true)} – ${leaveDay(l.end_date, true)}`
    : `From ${leaveDay(l.start_date, true)} (return date not set)`

const periods = OVERVIEW_PERIODS

const pad = (n: number) => String(n).padStart(2, '0')
const toStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// "All" spans future-dated schedules too, so an already-published upcoming day
// isn't missing from the picture. The bounded presets are honest lookbacks.
const range = computed(() => {
  const today = new Date()
  if (period.value === 'all') return { from: '2000-01-01', to: '2100-01-01' }
  const start = new Date(today)
  if (period.value === '7d') start.setDate(start.getDate() - 7)
  else if (period.value === '30d') start.setDate(start.getDate() - 30)
  else if (period.value === '90d') start.setDate(start.getDate() - 90)
  else start.setFullYear(start.getFullYear() - 1)
  return { from: toStr(start), to: toStr(today) }
})

// Only the newest load may land. Picking a second person before the first one's
// overview arrived used to show the first person's numbers under the second's name.
let loadSeq = 0
const load = async () => {
  const mine = ++loadSeq
  if (!employeeId.value) { data.value = null; loading.value = false; return }
  loading.value = true
  error.value = ''
  try {
    const result = await $fetch<any>(`/api/employees/${employeeId.value}/overview`, {
      params: { from: range.value.from, to: range.value.to },
    })
    if (mine === loadSeq) data.value = result
  } catch (e: any) {
    if (mine !== loadSeq) return
    error.value = e.data?.message || e.message || 'Failed to load overview'
    data.value = null
  } finally {
    if (mine === loadSeq) loading.value = false
  }
}

watch([employeeId, period], load)

const absenceCount = computed(() =>
  (data.value?.attendance?.planned?.count ?? 0) + (data.value?.attendance?.unplanned?.count ?? 0)
)

/** "23h", "1.5h" */
const fmtHours = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })}h`

// Time off taken, planned then unplanned, in Site Metrics' colours.
const timeOffGroups = computed(() => {
  const a = data.value?.attendance
  if (!a) return []
  return [
    { title: 'Planned', swatch: 'bg-[#2a78d6]', ...a.planned },
    { title: 'Unplanned', swatch: 'bg-[#eb6834]', ...a.unplanned },
  ]
})

// --- absence rates (Site Metrics' rule, worked out by the server) ---------------
const rates = computed<PersonAbsenceRates | null>(() => data.value?.rates ?? null)
const overUnplannedGoal = computed(() => {
  const r = rates.value
  return !!r && r.goalUnplannedPct !== null && r.person.unplannedPct !== null && r.person.unplannedPct > r.goalUnplannedPct
})
/** The ⓘ windows: the rule, then this person's sums (utils/siteMetricsHelp.ts). */
const rateHelp = (kind: 'planned' | 'unplanned') => {
  const d = data.value
  const r = rates.value
  if (!d || !r) return { title: '', how: [] }
  const taken = d.attendance[kind].hours
  const inRate = kind === 'planned' ? r.person.plannedHours : r.person.unplannedHours
  return personRateHelp(kind, r, {
    shift: d.employee.shift,
    requestedFrom: d.range.from,
    notInRate: Math.max(0, taken - inRate),
  })
}
const plannedHelp = computed(() => rateHelp('planned'))
const unplannedHelp = computed(() => rateHelp('unplanned'))

const maxMixHours = computed(() =>
  Math.max(...(data.value?.workMix ?? []).map((m: any) => m.hours), 0)
)
const barWidth = (h: number) => (maxMixHours.value > 0 ? `${(h / maxMixHours.value) * 100}%` : '0%')

// Unplanned absences, Mon..Fri, reordered from the API's Sun-first array.
const unplannedCount = computed(() =>
  (data.value?.attendance?.unplannedByWeekday ?? []).reduce((s: number, n: number) => s + n, 0)
)
const weekdayBars = computed(() => {
  const w = data.value?.attendance?.unplannedByWeekday ?? []
  const days = [
    { label: 'Mon', n: w[1] ?? 0 }, { label: 'Tue', n: w[2] ?? 0 },
    { label: 'Wed', n: w[3] ?? 0 }, { label: 'Thu', n: w[4] ?? 0 },
    { label: 'Fri', n: w[5] ?? 0 },
  ]
  const max = Math.max(...days.map((d) => d.n), 1)
  return days.map((d) => ({
    ...d,
    peak: d.n === max && d.n > 0,
    h: d.n > 0 ? `${Math.max((d.n / max) * 100, 6)}%` : '3%',
  }))
})

const mondayFridayShare = computed(() => {
  const w = data.value?.attendance?.unplannedByWeekday ?? []
  const total = w.reduce((s: number, n: number) => s + n, 0)
  if (!total) return 0
  return Math.round((((w[1] ?? 0) + (w[5] ?? 0)) / total) * 100)
})

// --- activity log paging --------------------------------------------------------
// The API returns the whole period's rows (newest first); paging is purely a
// display concern, so it lives here and resets whenever the data changes.
const ACTIVITY_PAGE_SIZE = 15
const activityPageIndex = ref(0)
const activityPageCount = computed(() =>
  Math.max(1, Math.ceil((data.value?.activity?.length ?? 0) / ACTIVITY_PAGE_SIZE))
)
const activityPage = computed(() => {
  const start = activityPageIndex.value * ACTIVITY_PAGE_SIZE
  return (data.value?.activity ?? []).slice(start, start + ACTIVITY_PAGE_SIZE)
})
const activityRange = computed(() => {
  const total = data.value?.activity?.length ?? 0
  const from = total ? activityPageIndex.value * ACTIVITY_PAGE_SIZE + 1 : 0
  return { from, to: Math.min(from + ACTIVITY_PAGE_SIZE - 1, total) }
})
// A new employee or period is a new list: back to the first page.
watch(data, () => { activityPageIndex.value = 0 })

// --- labels -------------------------------------------------------------------
// The shared helpers (utils/requestDisplay.ts, utils/ptoDisplay.ts): a request row and
// a pto_days row keep their times differently, and each helper knows its own.
const activityType = (row: any) =>
  row.source === 'request'
    ? requestTypeLabel(row.kind)
    : row.kind === 'call_in' ? ptoTypeLabel(row.kind) : `${ptoTypeLabel(row.kind)} (entered by hand)`
const activityTime = (row: any) =>
  row.source === 'request'
    ? requestTimeLabel({ request_type: row.kind, start_time: row.startTime, end_time: row.endTime })
    : ptoTimeLabel({ pto_type: row.kind, start_time: row.startTime, end_time: row.endTime })

const statusLabel = (s: string) => (s === 'logged' ? 'call-in' : s)
const statusClass = (s: string) => ({
  'bg-green-100 text-green-800': s === 'approved',
  'bg-yellow-100 text-yellow-800': s === 'pending',
  'bg-red-100 text-red-800': s === 'rejected',
  'bg-amber-100 text-amber-800': s === 'logged',
  'bg-gray-100 text-gray-700': s === 'manual',
})

const shortDate = (d: string | null) => {
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
const longDate = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// --- performance: errors -------------------------------------------------------
const ERROR_TYPES = ['wrong item', 'wrong quantity', 'wrong location', 'damaged', 'mislabeled', 'short pick']

const todayStr = () => toStr(new Date())

const showErrorForm = ref(false)
const savingError = ref(false)
const errorFormError = ref('')
const errorForm = ref({
  error_date: todayStr(),
  job_function_id: '',
  error_count: 1,
  error_type: '',
  notes: '',
})

const submitError = async () => {
  savingError.value = true
  errorFormError.value = ''
  try {
    await $fetch('/api/performance/errors', {
      method: 'POST',
      body: { employee_id: employeeId.value, ...errorForm.value },
    })
    errorForm.value = { error_date: todayStr(), job_function_id: '', error_count: 1, error_type: '', notes: '' }
    showErrorForm.value = false
    await load()
  } catch (e: any) {
    errorFormError.value = e.data?.message || e.message || 'Could not save'
  } finally {
    savingError.value = false
  }
}

// Deletions are confirmed through the shared dialog (UiConfirmDialog), so the exact
// record being removed is shown before it goes.
const pendingDelete = ref<{
  title: string
  message: string
  detail: string
  sub?: string
  run: () => Promise<any>
} | null>(null)
const deleting = ref(false)
const deleteFailure = ref('')
watch(pendingDelete, () => { deleteFailure.value = '' })

const confirmDelete = async () => {
  const p = pendingDelete.value
  if (!p) return
  deleting.value = true
  try {
    await p.run()
    pendingDelete.value = null
    await load()
  } catch (e: any) {
    deleteFailure.value = e.data?.message || e.message || 'Could not delete'
  } finally {
    deleting.value = false
  }
}

const deleteError = (e: any) => {
  const bits = [shortDate(e.error_date), e.job_function_name || 'Unspecified']
  if (e.error_count > 1) bits.push(`×${e.error_count}`)
  if (e.error_type) bits.push(e.error_type)
  pendingDelete.value = {
    title: 'Delete this logged error?',
    message: 'It will be removed from the trend and the totals. This cannot be undone.',
    detail: bits.join(' · '),
    sub: e.notes || (e.logged_by ? `Logged by ${e.logged_by}` : undefined),
    run: () => $fetch(`/api/performance/errors/${e.id}`, { method: 'DELETE' }),
  }
}

// --- attendance points ---------------------------------------------------------
const POINT_OPTIONS = [
  { value: 1, label: '1', hint: 'Full point' },
  { value: 0.5, label: '½', hint: 'Half point' },
]
/** 1 → "1", 0.5 → "½", 1.5 → "1½" — how the floor says it. */
const fmtPoints = (n: number) => {
  const whole = Math.floor(n)
  const half = n - whole >= 0.5
  if (whole === 0 && half) return '½'
  return `${whole}${half ? '½' : ''}`
}

const showPointModal = ref(false)
const savingPoint = ref(false)
const pointFormError = ref('')
const pointForm = ref({ point_date: todayStr(), points: 1, notes: '' })

const openPointModal = () => {
  pointForm.value = { point_date: todayStr(), points: 1, notes: '' }
  pointFormError.value = ''
  showPointModal.value = true
}
const closePointModal = () => { showPointModal.value = false }

const submitPoint = async () => {
  savingPoint.value = true
  pointFormError.value = ''
  try {
    await $fetch('/api/attendance-points', {
      method: 'POST',
      body: { employee_id: employeeId.value, ...pointForm.value },
    })
    showPointModal.value = false
    await load()
  } catch (e: any) {
    pointFormError.value = e.data?.message || e.message || 'Could not save'
  } finally {
    savingPoint.value = false
  }
}

// --- start of shift (attendance marks) ------------------------------------------
const STAND_UP_HELP = [
  'From Take attendance on the Schedule page.',
  `Late: marked Not here, then Here after the shift started. Over ${LATE_GRACE_MINUTES} minutes is counted apart. No attendance point is given by itself.`,
  'Not here: never marked Here that shift, with no time off or call-in recorded for the day.',
  'An approved late arrival counts from the time that was approved.',
]
const standUpText = (s: any): string => {
  const at = (iso: string) => formatTimeOfDay(siteMinutes(iso, data.value?.timeZone))
  return s.meaning.kind === 'late' ? `${s.meaning.minutes} min late, came ${at(s.hereAt)}` : `Not here (${at(s.notHereAt)})`
}
const removeStandUp = (s: any) => {
  pendingDelete.value = {
    title: 'Remove this mark?',
    message: 'For a mark made by mistake. It is written in the change log.',
    detail: `${longDate(s.date)}: ${standUpText(s)}`,
    run: () => $fetch(`/api/attendance/marks/${s.id}`, { method: 'DELETE' }),
  }
}

const deletePoint = (p: any) => {
  pendingDelete.value = {
    title: 'Delete this attendance point?',
    message: 'It will come off the total. This cannot be undone.',
    detail: `${fmtPoints(p.points)} point · ${longDate(p.point_date)}`,
    sub: p.notes || (p.logged_by ? `Logged by ${p.logged_by}` : undefined),
    run: () => $fetch(`/api/attendance-points/${p.id}`, { method: 'DELETE' }),
  }
}

// --- Rolling 30-day trend chart -----------------------------------------------
// Plotted in a fixed viewBox and stretched to the card width, so the geometry
// below is in chart units, not pixels.
const CHART = { w: 900, h: 180, padL: 32, padR: 16, padT: 14, padB: 26 }

const hoverPoint = ref<any>(null)
// A finger "leaves" the moment it lifts, so a tapped value would vanish at once: only a
// mouse or pen leaving clears it; a tap's value stays until the next tap.
const onChartLeave = (e: PointerEvent) => { if (e.pointerType !== 'touch') hoverPoint.value = null }

const chartMax = computed(() => {
  const t = data.value?.performance?.trend ?? []
  return Math.max(...t.map((p: any) => p.count), 1)
})

const chartPoints = computed(() => {
  const t = data.value?.performance?.trend ?? []
  if (!t.length) return []
  const max = chartMax.value
  const plotW = CHART.w - CHART.padL - CHART.padR
  const plotH = CHART.h - CHART.padT - CHART.padB
  return t.map((p: any, i: number) => ({
    ...p,
    x: CHART.padL + (t.length === 1 ? plotW / 2 : (i / (t.length - 1)) * plotW),
    y: CHART.h - CHART.padB - (p.count / max) * plotH,
  }))
})

const chartLine = computed(() =>
  chartPoints.value.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('')
)

const chartArea = computed(() => {
  const pts = chartPoints.value
  if (!pts.length) return ''
  const base = CHART.h - CHART.padB
  return `${chartLine.value}L${pts[pts.length - 1].x.toFixed(1)},${base}L${pts[0].x.toFixed(1)},${base}Z`
})

// Integer ticks only — a count of 2.5 errors is meaningless.
const chartTicks = computed(() => {
  const max = chartMax.value
  const step = Math.max(1, Math.ceil(max / 4))
  const plotH = CHART.h - CHART.padT - CHART.padB
  const out = []
  for (let v = 0; v <= max; v += step) {
    out.push({ v, y: CHART.h - CHART.padB - (v / max) * plotH })
  }
  return out
})

const chartXLabels = computed(() => {
  const pts = chartPoints.value
  if (!pts.length) return []
  const every = Math.max(1, Math.ceil(pts.length / 6))
  return pts
    .filter((_, i) => i % every === 0 || i === pts.length - 1)
    .map((p) => {
      const [y, m, d] = p.date.split('-').map(Number)
      return { x: p.x, label: new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short' }) }
    })
})

/** What the chart says, for a screen reader (the list under it has every value). */
const chartSummary = computed(() => {
  const p = data.value?.performance
  if (!p) return ''
  return `Errors logged, rolling ${p.windowDays}-day count: ${p.current30} in the last ${p.windowDays} days, at most ${p.peak30}.`
})

/** The hover box, pinned to the near side close to either edge so it stays on the card. */
const EDGE_SHARE = 0.2
const tooltipStyle = computed(() => {
  const p = hoverPoint.value
  if (!p) return {}
  const share = p.x / CHART.w
  if (share < EDGE_SHARE) return { left: `${share * 100}%`, top: '-4px' }
  if (share > 1 - EDGE_SHARE) return { right: `${(1 - share) * 100}%`, top: '-4px' }
  return { left: `${share * 100}%`, top: '-4px', transform: 'translateX(-50%)' }
})

const chartHitWidth = computed(() => {
  const n = chartPoints.value.length
  if (n < 2) return 40
  return (CHART.w - CHART.padL - CHART.padR) / (n - 1)
})

// --- performance: notes --------------------------------------------------------
const showNoteForm = ref(false)
const savingNote = ref(false)
const noteFormError = ref('')
const noteForm = ref({ note_date: todayStr(), category: 'general', body: '' })

const submitNote = async () => {
  savingNote.value = true
  noteFormError.value = ''
  try {
    await $fetch('/api/performance/notes', {
      method: 'POST',
      body: { employee_id: employeeId.value, ...noteForm.value },
    })
    noteForm.value = { note_date: todayStr(), category: 'general', body: '' }
    showNoteForm.value = false
    await load()
  } catch (e: any) {
    noteFormError.value = e.data?.message || e.message || 'Could not save'
  } finally {
    savingNote.value = false
  }
}

const deleteNote = (n: any) => {
  pendingDelete.value = {
    title: 'Delete this note?',
    message: 'Review notes cannot be recovered once deleted.',
    detail: n.body,
    sub: `${n.category} · ${shortDate(n.note_date)} · ${n.author}`,
    run: () => $fetch(`/api/performance/notes/${n.id}`, { method: 'DELETE' }),
  }
}

const noteCategoryClass = (c: string) => ({
  'bg-green-100 text-green-800': c === 'positive',
  'bg-blue-100 text-blue-800': c === 'coaching',
  'bg-amber-100 text-amber-800': c === 'concern',
  'bg-gray-100 text-gray-700': c === 'general',
})

const noteRailClass = (c: string) => ({
  'border-l-green-500': c === 'positive',
  'border-l-blue-500': c === 'coaching',
  'border-l-amber-500': c === 'concern',
  'border-l-gray-300': c === 'general',
})

// --- Quick-add notes -----------------------------------------------------------
// One click logs the note against today. `tag` is what makes repeats countable —
// free text can't be tallied, and "late from break x5" is what a review needs.
// To change this list, edit here; making it team-configurable is a small follow-up.

// The whole "Quick add · today" card is hidden until the button labels are
// reworked (Sep 2026). Set to true to bring it back — nothing else changed, and
// notes already logged through it still show in the notes list.
const SHOW_QUICK_ADD = false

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
  data.value?.performance?.tagCounts?.find((t: any) => t.tag === tag)?.count ?? 0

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
        employee_id: employeeId.value,
        note_date: todayStr(),
        category: q.category,
        body: q.body,
        tag: q.tag,
      },
    })
    // One-click entry is easy to fumble, so offer a short undo window.
    quickToast.value = { id: created.id, label: q.label }
    clearTimeout(quickToastTimer)
    quickToastTimer = setTimeout(() => { quickToast.value = null }, 8000)
    await load()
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
    await load()
  } catch (e: any) {
    quickError.value = e.data?.message || e.message || 'Could not undo'
  }
}

onBeforeUnmount(() => clearTimeout(quickToastTimer))

// --- export -------------------------------------------------------------------
// One section after another down the sheet; utils/csv.ts quotes and encodes it.
const exportCsv = () => {
  if (!data.value) return
  const d = data.value
  const emp = d.employee
  const rows: unknown[][] = [
    ['Period', `${d.range.from} to ${d.range.to}`],
    ['Worker type', emp.isContractor ? 'Contractor' : 'Employee'],
    ['Start date', emp.startDate ?? ''],
    ['Became an employee on', emp.becameEmployeeOn ?? ''],
    ['Team', emp.teamName ?? ''],
    ['Shift', emp.shift ?? ''],
    ...(emp.left
      ? [['Last day', emp.left.lastDay], ['Why they left', separationReasonLabel(emp.left.reason)], ['Leaving note', emp.left.notes ?? '']]
      : []),
    [],
    ['SUMMARY'],
    ['Days scheduled', d.summary.daysScheduled],
    ['Hours scheduled', d.summary.hoursScheduled],
    ['Avg hours per day', d.summary.avgHoursPerDay],
    ['Assignment blocks per day', d.summary.blocksPerDay],
    ['Avg block length (h)', d.summary.avgBlockHours],
    ['Time off taken (h)', d.summary.absenceHours],
    ['Time off booked ahead (h)', d.summary.bookedHours],
    ['Call-ins', d.summary.callIns],
    ['Functions worked', d.summary.functionsWorked],
    ['Functions trained', d.summary.functionsTrained],
    [],
    ['TIME OFF TAKEN', 'Kind', 'Occurrences', 'Hours'],
    ...(['planned', 'unplanned'] as const).flatMap((k) => [
      ...d.attendance[k].kinds.map((x: any) => [k === 'planned' ? 'Planned' : 'Unplanned', ptoTypeLabel(x.kind), x.count, x.hours]),
      [k === 'planned' ? 'Planned' : 'Unplanned', 'Total', d.attendance[k].count, d.attendance[k].hours],
      [k === 'planned' ? 'Planned' : 'Unplanned', 'of which protected sick time', '', d.attendance[k].sickHours],
    ]),
  ]
  // The rates, theirs and the team's, over the days Site Metrics' rule counts.
  const r = rates.value
  if (r) {
    const pct = (n: number | null) => (n == null ? '' : n.toFixed(2))
    rows.push(
      [],
      ['ABSENCE RATES', `${r.from} to ${r.through}`, 'Scheduled hours', 'Planned hours', 'Planned %', 'Unplanned hours', 'Unplanned %', 'Protected sick hours'],
      ...[['This person', r.person], [r.team.name, r.team]].map(([name, x]: any) => [
        name, '', x.scheduledHours, x.plannedHours, pct(x.plannedPct), x.unplannedHours, pct(x.unplannedPct), x.sickHours,
      ]),
      ["Site's goal, unplanned %", r.goalUnplannedPct ?? 'not set'],
    )
  }
  rows.push(
    [],
    ['WORK MIX'],
    ['Function', 'Hours', 'Days', 'Share %'],
    ...d.workMix.map((m: any) => [m.name, m.hours, m.days, m.share]),
    [],
    ['ACTIVITY'],
    ['Date', 'Type', 'Time', 'Status', 'Unplanned', 'Protected sick time', 'Notes'],
    ...d.activity.map((x: any) => [
      x.date, activityType(x), activityTime(x), statusLabel(x.status), x.unplanned ? 'yes' : '', x.sick ? 'yes' : '', x.notes || '',
    ]),
  )
  if (d.leaves?.length) {
    rows.push([], ['LEAVE OF ABSENCE'], ['First day', 'Last day', 'Note'])
    for (const l of d.leaves) rows.push([l.start_date, l.end_date ?? 'not set', l.notes || ''])
  }
  // Review sections; null for anyone below Team Lead.
  if (d.attendancePoints) {
    rows.push([], ['ATTENDANCE POINTS'], ['Total', d.attendancePoints.total], ['Date', 'Points', 'Note', 'Logged by'])
    if (d.attendancePoints.entries.length) {
      for (const p of d.attendancePoints.entries) rows.push([p.point_date, p.points, p.notes || '', p.logged_by || ''])
    } else rows.push(['(none)'])
  }
  if (d.performance) {
    rows.push([], ['ERRORS LOGGED'], ['Date', 'Function', 'Count', 'Type', 'Notes', 'Logged by'])
    if (d.performance.errors.length) {
      for (const e of d.performance.errors) {
        rows.push([e.error_date, e.job_function_name || 'Unspecified', e.error_count, e.error_type || '', e.notes || '', e.logged_by || ''])
      }
    } else rows.push(['(none)'])
    rows.push([], ['PERFORMANCE NOTES'], ['Date', 'Category', 'Note', 'Author'])
    if (d.performance.notes.length) {
      for (const n of d.performance.notes) rows.push([n.note_date, n.category, n.body, n.author])
    } else rows.push(['(none)'])
  }
  downloadCsv(`overview-${d.employee.name.replace(/[^a-z0-9]+/gi, '_')}.csv`, ['Employee Overview', d.employee.name], rows)
}

onMounted(async () => {
  await Promise.all([
    employees.value?.length ? Promise.resolve() : fetchEmployees(false),
    jobFunctions.value?.length ? Promise.resolve() : fetchJobFunctions(),
  ])
  if (employeeId.value) await load()
})
</script>
