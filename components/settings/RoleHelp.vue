<!--
  The ⓘ beside your own role on My account: what you can change, only see, and not open
  (utils/roleHelp.ts), your View only pages and teams included. The comparison of every
  role is RoleCompare.vue.
-->
<template>
  <UiHelpButton title="What you can do">
    <p class="mb-3 font-semibold text-gray-900">{{ roleLabel(role) }}</p>
    <div v-for="p in toYou(powersOf(role, access))" :key="p.lead" class="mb-3">
      <p class="font-semibold text-gray-900">{{ p.lead }}</p>
      <ul class="mt-1 list-disc space-y-0.5 pl-5">
        <li v-for="item in p.items" :key="item">{{ item }}</li>
      </ul>
    </div>
  </UiHelpButton>
</template>

<script setup lang="ts">
import { roleLabel, type Role } from '~/utils/roles'
import { powersOf, toYou, type AccessNamed } from '~/utils/roleHelp'

/** access: View only, what this person may open. */
defineProps<{ role: Role; access?: readonly AccessNamed[] | null }>()
</script>
