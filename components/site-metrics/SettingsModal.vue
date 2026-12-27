<!--
  Site Metrics settings (migrations 038, 048), Super Admins only: who counts toward
  attrition, what its rate covers, the two goals, and each team's target headcount. One Save, all or nothing
  (PUT /api/site-metrics/settings), like Request rules.
-->
<template>
  <UiModal title="Site Metrics settings" :busy="saving" @close="emit('close')">
    <form id="site-metrics-settings" class="space-y-5" novalidate @submit.prevent="save">
      <p class="text-sm text-gray-600">{{ siteName }} · applies to every team at the site.</p>

      <fieldset>
        <legend class="text-sm font-semibold text-gray-900">Who counts toward attrition</legend>
        <label class="mt-1 flex min-h-[44px] sm:min-h-[32px] items-center gap-2 text-sm text-gray-800">
          <input v-model="countEmployees" type="checkbox" class="h-4 w-4" /> Employees
        </label>
        <label class="flex min-h-[44px] sm:min-h-[32px] items-center gap-2 text-sm text-gray-800">
          <input v-model="countContractors" type="checkbox" class="h-4 w-4" /> Contractors
        </label>
        <p class="mt-1 text-xs" :class="!countEmployees && !countContractors ? 'text-red-800' : 'text-gray-600'">
          {{ !countEmployees && !countContractors ? 'Tick at least one.' : "Anyone you don't count is still listed as not counted under Attrition's ⓘ." }}
        </p>
      </fieldset>

      <fieldset class="border-t border-gray-200 pt-4" aria-labelledby="sm-over">
        <h3 id="sm-over" class="mb-1 text-sm font-semibold text-gray-900">Attrition rate over</h3>
        <label v-for="o in ATTRITION_OVER" :key="o.key" class="flex min-h-[44px] items-center gap-2 text-sm text-gray-800 sm:min-h-[32px]">
          <input v-model="attritionOver" type="radio" name="attrition-over" :value="o.key" class="h-4 w-4" /> {{ o.label }}
        </label>
        <p class="mt-1 text-xs text-gray-600">Year to date starts again from zero each January.</p>
      </fieldset>

      <fieldset class="border-t border-gray-200 pt-4" aria-labelledby="sm-goals">
        <h3 id="sm-goals" class="mb-2 text-sm font-semibold text-gray-900">Goals</h3>
        <label class="flex items-center justify-between gap-3 text-sm text-gray-700">
          Unplanned absence, under
          <span class="flex items-center gap-1.5">
            <input v-model="goalUnplanned" type="text" inputmode="decimal" class="field w-20 text-right" />%
          </span>
        </label>
        <label class="mt-2 flex items-center justify-between gap-3 text-sm text-gray-700">
          Attrition, under
          <span class="flex items-center gap-1.5">
            <input v-model="goalAttrition" type="text" inputmode="decimal" class="field w-20 text-right" />%
          </span>
        </label>
        <p class="mt-1 text-xs text-gray-600">Leave a box blank for no goal.</p>
      </fieldset>

      <fieldset class="border-t border-gray-200 pt-4" aria-labelledby="sm-targets">
        <h3 id="sm-targets" class="mb-1 text-sm font-semibold text-gray-900">Target headcount</h3>
        <p class="mb-2 text-xs text-gray-600">Employees and contractors together. The whole site has a target once every team does.</p>
        <label v-for="t in targets" :key="t.id" class="flex items-center justify-between gap-3 py-1 text-sm text-gray-700">
          {{ t.name }}
          <input v-model="t.value" type="text" inputmode="numeric" class="field w-20 shrink-0 text-right" />
        </label>
      </fieldset>

      <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" :disabled="saving" class="btn-line" @click="emit('close')">Cancel</button>
      <button
        type="submit"
        form="site-metrics-settings"
        :disabled="saving || (!countEmployees && !countContractors)"
        class="btn-main"
      >{{ saving ? 'Saving…' : 'Save' }}</button>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import type { SiteMetrics } from '~/utils/siteMetricsTypes'
import { ATTRITION_OVER, type AttritionOver } from '~/utils/separations'

const props = defineProps<{ metrics: SiteMetrics }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const toast = useToast()

const siteName = computed(() => props.metrics.site.name)
const s = props.metrics.settings
const countEmployees = ref(s.attritionCounts !== 'contractors')
const countContractors = ref(s.attritionCounts !== 'employees')
const attritionOver = ref<AttritionOver>(s.attritionOver)
const goalUnplanned = ref(s.goalUnplannedPct === null ? '' : String(s.goalUnplannedPct))
const goalAttrition = ref(s.goalAttritionPct === null ? '' : String(s.goalAttritionPct))
// Every team at the site, even while the page shows one team.
const targets = ref(props.metrics.siteTeams.map((t) => ({ id: t.id, name: t.name, value: t.target === null ? '' : String(t.target) })))

const saving = ref(false)
const error = ref('')
const save = async () => {
  if (!countEmployees.value && !countContractors.value) return
  saving.value = true
  error.value = ''
  try {
    await $fetch('/api/site-metrics/settings', {
      method: 'PUT',
      body: {
        site_id: props.metrics.site.id, // the site on screen, which may not be the viewer's own
        attrition_counts: countEmployees.value && countContractors.value ? 'both' : countEmployees.value ? 'employees' : 'contractors',
        attrition_over: attritionOver.value,
        goal_unplanned_pct: goalUnplanned.value,
        goal_attrition_pct: goalAttrition.value,
        targets: targets.value.map((t) => ({ team_id: t.id, target_headcount: t.value })),
      },
    })
    toast.success('Site Metrics settings saved.')
    emit('saved')
  } catch (e: any) {
    // The server's reason stays in the window with what was typed.
    error.value = e?.data?.message || e?.message || "Couldn't save the settings"
  } finally {
    saving.value = false
  }
}
</script>
