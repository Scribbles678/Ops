<!--
  The one ⓘ on Settings → Users, beside the Role heading: every role side by side, a row per
  part of the app (ROLE_TABLE in utils/roleHelp.ts). On a phone each row folds to its name
  and the roles that get in.
-->
<template>
  <UiHelpButton title="What each role can do" size="xl">
    <p class="text-gray-700"><b class="text-gray-900">Edit</b>: can add and change. <b class="text-gray-900">View</b>: can only look. Each role works on its own teams only; a Super Admin on every team.</p>
    <div class="panel overflow-hidden">
      <table class="table-std [&_td]:!px-2 [&_th]:!px-2">
        <thead>
          <tr>
            <th class="w-[22%]"><span class="sr-only">Part of the app</span></th>
            <th v-for="c in ROLE_COLUMNS" :key="c" class="w-[13%]">{{ c }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in ROLE_TABLE" :key="r.area">
            <th scope="row" class="fold-main">{{ r.area }}</th>
            <!-- An empty cell is "can't open": a dash on a computer, left out on a phone. -->
            <td
              v-for="(cell, i) in r.cells"
              :key="i"
              :data-label="`${ROLE_COLUMNS[i]}:`"
              :aria-label="cell ? undefined : `${ROLE_COLUMNS[i]}: can't open`"
              :class="cell === 'Edit' ? 'font-semibold text-blue-800' : cell ? 'text-gray-900' : `text-gray-500 md:after:content-['—']`"
            >{{ cell }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <ul class="list-disc space-y-0.5 pl-5">
      <li v-for="n in ROLE_NOTES" :key="n">{{ n }}</li>
    </ul>
  </UiHelpButton>
</template>

<script setup lang="ts">
import { ROLE_COLUMNS, ROLE_NOTES, ROLE_TABLE } from '~/utils/roleHelp'
</script>
