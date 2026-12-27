<!--
  The ⓘ beside a role: what it can change, only see, and not open (utils/roleHelp.ts).
  Given a `person` it's about them, View only pages and teams included; without one it
  lists every role, opening on `role`.
-->
<template>
  <UiHelpButton :title="person ? `What ${person} can do` : 'What each role can do'" @opened="shown = role || 'team_lead'">
    <template v-if="!person">
      <label :for="id" class="field-label">Role</label>
      <select :id="id" v-model="shown" class="field mb-3">
        <option v-for="r in ROLES" :key="r.key" :value="r.key">{{ r.label }}</option>
      </select>
    </template>
    <p v-else-if="role" class="mb-3 font-semibold text-gray-900">{{ roleLabel(role) }}</p>
    <div v-for="p in powers" :key="p.lead" class="mb-3">
      <p class="font-semibold text-gray-900">{{ p.lead }}</p>
      <ul class="mt-1 list-disc space-y-0.5 pl-5">
        <li v-for="item in p.items" :key="item">{{ item }}</li>
      </ul>
    </div>
  </UiHelpButton>
</template>

<script setup lang="ts">
import { ROLES, roleLabel, type Role } from '~/utils/roles'
import { powersOf, toYou, ROLE_POWERS, type AccessNamed } from '~/utils/roleHelp'

const props = withDefaults(defineProps<{
  role?: Role | null | ''
  /** Their name, or "you"; leave out for the list of every role. */
  person?: string
  /** View only: what this person may open. */
  access?: readonly AccessNamed[] | null
}>(), { role: null, person: '', access: null })

const id = useId()
const shown = ref<Role>('team_lead')
const powers = computed(() => {
  if (!props.person) return ROLE_POWERS[shown.value]
  const theirs = powersOf(props.role || null, props.access)
  return props.person === 'you' ? toYou(theirs) : theirs
})
</script>
