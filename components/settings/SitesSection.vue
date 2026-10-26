<template>
  <section class="rounded-lg bg-white p-6 shadow" aria-labelledby="sites-title">
    <div class="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="sites-title" class="text-lg font-semibold text-gray-900">Sites</h2>
        <p class="mt-1 text-sm text-gray-500">
          A site groups the teams that work in one building. They share its Supplies Management: one supply list, one coordinator, one weekly count.
          Put each team in its site with the Site column under Teams.
        </p>
      </div>
      <button
        type="button"
        class="rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500"
        @click="openCreate"
      >+ Add site</button>
    </div>

    <p v-if="!sites.length" class="text-sm text-gray-500">No sites yet. Add one, then put teams in it below.</p>
    <div v-else class="relative overflow-x-auto">
      <table class="min-w-full divide-y divide-gray-200 text-sm">
        <thead class="bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
          <tr>
            <th scope="col" class="px-4 py-3">Site</th>
            <th scope="col" class="px-4 py-3">Teams</th>
            <th scope="col" class="px-4 py-3"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-gray-100 bg-white">
          <tr v-for="site in sites" :key="site.id">
            <td class="whitespace-nowrap px-4 py-3 font-medium text-gray-900">{{ site.name }}</td>
            <td class="px-4 py-3 text-gray-600">{{ teamNames(site.id) || 'No teams yet' }}</td>
            <td class="whitespace-nowrap px-4 py-3 text-right">
              <div class="flex justify-end gap-3">
                <button type="button" class="text-blue-600 hover:text-blue-900" @click="openRename(site)">Rename</button>
                <button type="button" class="text-red-600 hover:text-red-900" @click="openDelete(site)">Delete</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Add / rename: one window, `editing` null when adding -->
    <UiModal v-if="showForm" :title="editing ? `Rename ${editing.name}` : 'Add a site'" size="sm" :busy="formBusy" @close="showForm = false">
      <form id="site-form" class="space-y-3" @submit.prevent="submitForm">
        <label for="site-name" class="block text-sm font-medium text-gray-700">Site name</label>
        <input id="site-name" v-model="formName" type="text" :maxlength="MAX_NAME" placeholder="e.g. Memphis DC" class="w-full rounded-md border border-gray-300 px-3 py-2" />
        <p v-if="formError" role="alert" class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ formError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="formBusy" class="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50" @click="showForm = false">Cancel</button>
        <button
          type="submit"
          form="site-form"
          :disabled="formBusy || !formName.trim() || formName.trim() === editing?.name"
          class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >{{ formBusy ? 'Saving…' : editing ? 'Rename' : 'Add site' }}</button>
      </template>
    </UiModal>

    <!-- Delete: only a site with no teams (the server checks and says which) -->
    <UiConfirmDialog
      v-if="deleting"
      :title="`Delete ${deleting.name}?`"
      message="Only a site with no teams can be deleted. Move its teams to another site, or set them to “No site”, first."
      confirm-label="Delete site"
      busy-label="Deleting…"
      danger
      :busy="deleteBusy"
      :error="deleteError"
      @confirm="submitDelete"
      @cancel="deleting = null"
    />
  </section>
</template>

<script setup lang="ts">
/**
 * Sites (migration 029), on Settings → Teams for a Super Admin. A site holds teams;
 * everything site-wide — Supplies Management first — is shared by its teams.
 */
const props = defineProps<{ sites: any[]; teams: any[] }>()
const emit = defineEmits<{ changed: [] }>()

/** Same limit as the server (server/utils/siteName.ts). */
const MAX_NAME = 80

const toast = useToast()
const errorText = (err: any, fallback: string) => err?.data?.message || err?.message || fallback

const teamNames = (siteId: string) =>
  props.teams.filter((t) => t.site_id === siteId).map((t) => t.name).sort().join(', ')

// ---- Add / rename ---------------------------------------------------------------------
const showForm = ref(false)
const editing = ref<any>(null)
const formName = ref('')
const formBusy = ref(false)
const formError = ref('')
const openCreate = () => {
  editing.value = null
  formName.value = ''
  formError.value = ''
  showForm.value = true
}
const openRename = (site: any) => {
  editing.value = site
  formName.value = site.name
  formError.value = ''
  showForm.value = true
}
const submitForm = async () => {
  formBusy.value = true
  formError.value = ''
  try {
    const name = formName.value.trim()
    const site = editing.value
      ? await $fetch<any>(`/api/sites/${editing.value.id}`, { method: 'PUT', body: { name } })
      : await $fetch<any>('/api/sites', { method: 'POST', body: { name } })
    toast.success(editing.value ? `Renamed to "${site.name}".` : `Site "${site.name}" added. Now pick it in the Site column for its teams.`)
    showForm.value = false
    emit('changed')
  } catch (err: any) {
    formError.value = errorText(err, editing.value ? 'The site was not renamed.' : 'The site was not added.')
  } finally {
    formBusy.value = false
  }
}

// ---- Delete ---------------------------------------------------------------------------
const deleting = ref<any>(null)
const deleteBusy = ref(false)
const deleteError = ref('')
const openDelete = (site: any) => {
  deleteError.value = ''
  deleting.value = site
}
const submitDelete = async () => {
  if (!deleting.value) return
  deleteBusy.value = true
  deleteError.value = ''
  try {
    await $fetch(`/api/sites/${deleting.value.id}`, { method: 'DELETE' })
    toast.success(`Deleted the site "${deleting.value.name}".`)
    deleting.value = null
    emit('changed')
  } catch (err: any) {
    deleteError.value = errorText(err, 'The site was not deleted.')
  } finally {
    deleteBusy.value = false
  }
}
</script>
