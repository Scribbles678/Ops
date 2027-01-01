<template>
  <section aria-labelledby="sites-title">
    <div class="mb-3 flex flex-wrap items-start justify-between gap-3">
      <h2 id="sites-title" class="text-base font-semibold text-gray-900">Sites</h2>
      <button type="button" class="btn-line" @click="openCreate">Add site</button>
    </div>

    <p v-if="!sites.length" class="panel px-4 py-6 text-center text-sm text-gray-600">No sites yet. Add one, then pick it for each of its teams.</p>
    <div v-else class="panel overflow-hidden">
      <table class="table-std">
        <thead><tr><th class="w-[24%]">Site</th><th class="w-[59%]">Teams</th><th class="w-[17%]"><span class="sr-only">Change it</span></th></tr></thead>
        <tbody>
          <tr v-for="site in sites" :key="site.id">
            <th scope="row" class="fold-main">{{ site.name }}</th>
            <td>{{ teamNames(site.id) || 'No teams yet' }}</td>
            <td class="fold-main">
              <span class="flex flex-wrap gap-x-4">
                <button type="button" class="link" :aria-label="`Rename ${site.name}`" @click="openRename(site)">Rename</button>
                <button type="button" class="link" :aria-label="`Delete ${site.name}`" @click="openDelete(site)">Delete</button>
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Add / rename: one window, `editing` null when adding -->
    <UiModal v-if="showForm" :title="editing ? `Rename ${editing.name}` : 'Add a site'" size="sm" :busy="formBusy" @close="showForm = false">
      <form id="site-form" class="space-y-3" @submit.prevent="submitForm">
        <div>
          <label for="site-name" class="field-label">Site name</label>
          <input id="site-name" v-model="formName" type="text" :maxlength="MAX_NAME" placeholder="Memphis DC" autocomplete="off" class="field" />
        </div>
        <p v-if="formError" role="alert" class="form-error">{{ formError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="formBusy" class="btn-line" @click="showForm = false">Cancel</button>
        <button type="submit" form="site-form" :disabled="formBusy || !formName.trim() || formName.trim() === editing?.name" class="btn-main">{{ formBusy ? 'Saving…' : editing ? 'Save' : 'Add site' }}</button>
      </template>
    </UiModal>

    <!-- Delete: only a site with no teams (the server checks and says which) -->
    <UiConfirmDialog
      v-if="deleting"
      :title="`Delete ${deleting.name}?`"
      message="Only a site with no teams can be deleted. Move its teams to another site first."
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
    toast.success(editing.value ? `Renamed to "${site.name}".` : `Added ${site.name}. Now pick it for each of its teams.`)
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
