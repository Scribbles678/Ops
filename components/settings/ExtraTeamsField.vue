<!--
  "More teams" in Settings → Users (Add / Edit; Super Admin only): the extra teams
  an account may also work in, besides its home team (migration 027). Supervisors and
  Team Leads only — the parent hides this for other roles, and the server refuses it.
-->
<template>
  <fieldset>
    <legend class="field-label !mb-0">More teams</legend>
    <p class="text-[13px] text-gray-600">They change between these and their home team in the menu on the left.</p>
    <div class="flex flex-wrap gap-x-5">
      <UiCheck v-for="t in others" :key="t.id" :model-value="modelValue.includes(t.id)" :label="t.name" @update:model-value="toggle(t.id)" />
      <span v-if="!others.length" class="text-sm text-gray-600">There are no other teams yet.</span>
    </div>
  </fieldset>
</template>

<script setup lang="ts">
const props = defineProps<{ modelValue: string[]; teams: { id: string; name: string }[]; homeTeamId: string }>()
const emit = defineEmits<{ 'update:modelValue': [ids: string[]] }>()

const others = computed(() => props.teams.filter((t) => t.id !== props.homeTeamId))
const toggle = (id: string) =>
  emit('update:modelValue', props.modelValue.includes(id) ? props.modelValue.filter((x) => x !== id) : [...props.modelValue, id])
</script>
