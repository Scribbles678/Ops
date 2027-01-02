<!-- Settings › Teams: sites, and the teams in them. Super Admin only. -->
<template>
  <div class="space-y-6">
    <section aria-labelledby="teams-title">
      <div class="mb-3 flex flex-wrap items-start justify-between gap-3">
        <h2 id="teams-title" class="flex items-center gap-1 text-base font-semibold text-gray-900">Teams <UiHelpButton title="Teams and sites" :how="HELP" /></h2>
        <button type="button" class="btn-main" @click="openCreate">Add team</button>
      </div>

      <div class="panel overflow-hidden">
        <table class="table-std">
          <thead>
            <tr><th class="w-[24%]">Team</th><th class="w-[22%]">Site</th><th class="w-[24%]">Time zone</th><th class="w-[13%]">Users</th><th class="w-[17%]"><span class="sr-only">Change it</span></th></tr>
          </thead>
          <tbody>
            <tr v-for="team in teams" :key="team.id">
              <th scope="row" class="fold-main">
                {{ team.name }}
                <span v-if="team.id === user?.team_id" class="sub">You're working in it now</span>
                <span v-else-if="team.id === user?.home_team_id" class="sub">Your home team</span>
              </th>
              <td class="fold-main" data-label="Site">
                <select
                  :key="`${team.id}-${team.site_id}-${siteResets}`"
                  :value="team.site_id ?? NO_SITE"
                  :aria-label="`Site for ${team.name}`"
                  :disabled="siteSaving === team.id"
                  class="field"
                  @change="saveSite(team, ($event.target as HTMLSelectElement).value)"
                >
                  <option :value="NO_SITE">No site</option>
                  <option v-for="s in sites" :key="s.id" :value="s.id">{{ s.name }}</option>
                </select>
              </td>
              <td class="fold-main" data-label="Time zone">
                <select
                  :key="`${team.id}-${team.timezone}-${zoneResets}`"
                  :value="team.timezone"
                  :aria-label="`Time zone for ${team.name}`"
                  :disabled="zoneSaving === team.id"
                  class="field"
                  @change="pickZone(team, ($event.target as HTMLSelectElement).value)"
                >
                  <option v-for="z in zoneOptions(team.timezone)" :key="z.value" :value="z.value">{{ z.label }}</option>
                  <option :value="OTHER_ZONE">Another one…</option>
                </select>
              </td>
              <td data-label="Users">{{ accountsIn(team.id) }}<span v-if="alsoIn(team.id)" class="sub">and {{ alsoIn(team.id) }} from other teams</span></td>
              <td class="fold-main">
                <span class="flex flex-wrap gap-x-4">
                  <button type="button" class="link" :aria-label="`Rename ${team.name}`" @click="openRename(team)">Rename</button>
                  <button type="button" class="link" :aria-label="`Delete ${team.name}`" @click="openDelete(team)">Delete</button>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <SettingsSitesSection :sites="sites" :teams="teams" @changed="onSitesChanged" />

    <!-- Add -->
    <UiModal v-if="showCreate" title="Add a team" :busy="createBusy" @close="showCreate = false">
      <form id="create-team-form" class="space-y-3" @submit.prevent="submitCreate">
        <div>
          <label for="new-team-name" class="field-label">Team name</label>
          <input id="new-team-name" v-model="createForm.name" type="text" :maxlength="MAX_NAME" autocomplete="off" class="field" />
        </div>
        <div>
          <label for="new-team-zone" class="field-label">Time zone where it works</label>
          <select id="new-team-zone" v-model="createForm.timezone" class="field">
            <option v-for="z in TIME_ZONES" :key="z.value" :value="z.value">{{ z.label }}</option>
          </select>
        </div>
        <p v-if="createError" role="alert" class="form-error">{{ createError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="createBusy" class="btn-line" @click="showCreate = false">Cancel</button>
        <button type="submit" form="create-team-form" :disabled="createBusy || !createForm.name.trim()" class="btn-main">{{ createBusy ? 'Adding…' : 'Add team' }}</button>
      </template>
    </UiModal>

    <!-- Rename -->
    <UiModal v-if="renaming" :title="`Rename ${renaming.name}`" size="sm" :busy="renameBusy" @close="renaming = null">
      <form id="rename-team-form" class="space-y-3" @submit.prevent="submitRename">
        <div>
          <label for="rename-team" class="field-label">New name</label>
          <input id="rename-team" v-model="renameValue" type="text" :maxlength="MAX_NAME" autocomplete="off" class="field" />
        </div>
        <p v-if="renameError" role="alert" class="form-error">{{ renameError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="renameBusy" class="btn-line" @click="renaming = null">Cancel</button>
        <button type="submit" form="rename-team-form" :disabled="renameBusy || !renameValue.trim() || renameValue.trim() === renaming.name" class="btn-main">{{ renameBusy ? 'Saving…' : 'Save' }}</button>
      </template>
    </UiModal>

    <!-- A time zone that isn't in the list -->
    <UiModal v-if="otherZone" :title="`Time zone for ${otherZone.team.name}`" size="sm" :busy="zoneSaving === otherZone.team.id" @close="cancelOtherZone">
      <form id="other-zone-form" class="space-y-3" @submit.prevent="saveZone(otherZone.team, otherZone.value.trim())">
        <div>
          <label for="other-zone" class="field-label">Time zone name</label>
          <input id="other-zone" v-model="otherZone.value" type="text" placeholder="Europe/Dublin" autocomplete="off" aria-describedby="other-zone-hint" class="field" />
          <p id="other-zone-hint" class="mt-1 text-[13px] text-gray-600">Region/City, as in America/Indiana/Indianapolis.</p>
        </div>
        <p v-if="zoneError" role="alert" class="form-error">{{ zoneError }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn-line" @click="cancelOtherZone">Cancel</button>
        <button type="submit" form="other-zone-form" :disabled="!otherZone.value.trim() || zoneSaving === otherZone.team.id" class="btn-main">Save</button>
      </template>
    </UiModal>

    <!-- Delete: only an empty team; typing its name guards the click -->
    <UiConfirmDialog
      v-if="deleting"
      :title="`Delete ${deleting.name}?`"
      message="Only an empty team can be deleted: no users, employees, shifts, jobs, schedules or time off."
      confirm-label="Delete team"
      busy-label="Deleting…"
      danger
      :confirm-disabled="deleteTyped.trim() !== deleting.name"
      :busy="deleteBusy"
      :error="deleteError"
      @confirm="submitDelete"
      @cancel="deleting = null"
    >
      <label for="delete-team-name" class="field-label mt-3">Type <strong>{{ deleting.name }}</strong> to confirm</label>
      <input id="delete-team-name" v-model="deleteTyped" type="text" autocomplete="off" class="field" />
    </UiConfirmDialog>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ teams: any[]; users: any[] }>()
const emit = defineEmits<{ changed: [] }>()

const HELP = [
  'A team has its own people, schedules and rules.',
  'A site is a building. The teams in it share its supplies and its Site Metrics.',
  "The time zone decides what day it is for the team's requests and its display board.",
]

/** Same limit as the server (server/utils/teamName.ts). */
const MAX_NAME = 80

const { user } = useAuth()
const toast = useToast()
const errorText = (err: any, fallback: string) => err?.data?.message || err?.message || fallback

// Accounts whose home is this team — what a delete counts — and, apart, those who
// work in it as an extra team (migration 027; a delete just removes their access).
const accountsIn = (teamId: string) => props.users.filter((u) => u.team_id === teamId).length
const alsoIn = (teamId: string) =>
  props.users.filter((u) => u.team_id !== teamId && (u.extra_teams ?? []).some((t: any) => t.id === teamId)).length

// The common US zones first; any other IANA zone through "Other…" (teams.timezone,
// migration 025 — it decides "today" for the team's requests and display board).
const TIME_ZONES = [
  { value: 'America/New_York', label: 'Eastern (New York)' },
  { value: 'America/Chicago', label: 'Central (Chicago)' },
  { value: 'America/Denver', label: 'Mountain (Denver)' },
  { value: 'America/Phoenix', label: 'Arizona (Phoenix)' },
  { value: 'America/Los_Angeles', label: 'Pacific (Los Angeles)' },
  { value: 'America/Anchorage', label: 'Alaska (Anchorage)' },
  { value: 'Pacific/Honolulu', label: 'Hawaii (Honolulu)' },
  { value: 'America/Puerto_Rico', label: 'Atlantic (Puerto Rico)' },
]
const OTHER_ZONE = '__other__'
/** The list, plus a team's own zone if it isn't one of the common ones. */
const zoneOptions = (current?: string | null) =>
  current && !TIME_ZONES.some((z) => z.value === current) ? [...TIME_ZONES, { value: current, label: current }] : TIME_ZONES

// ---- Site (migration 029) -------------------------------------------------------------
// Which site a team is in decides whose supplies its people see; nothing else moves.
const sites = ref<any[]>([])
const loadSites = async () => {
  try {
    sites.value = await $fetch<any[]>('/api/sites')
  } catch (err: any) {
    if (err?.statusCode !== 401) toast.error(`Couldn't load the sites: ${errorText(err, 'unknown error')}`)
  }
}
onMounted(loadSites)
const onSitesChanged = () => {
  loadSites()
  emit('changed')
}

const NO_SITE = ''
const siteSaving = ref<string | null>(null)
const siteResets = ref(0)
const saveSite = async (team: any, picked: string) => {
  const siteId = picked === NO_SITE ? null : picked
  siteSaving.value = team.id
  try {
    await $fetch(`/api/teams/${team.id}`, { method: 'PUT', body: { site_id: siteId } })
    const site = sites.value.find((s) => s.id === siteId)
    toast.success(site ? `${team.name} is now in ${site.name}.` : `${team.name} is no longer in a site.`)
    emit('changed')
  } catch (err: any) {
    toast.error(`Couldn't change ${team.name}'s site: ${errorText(err, 'unknown error')}`)
    siteResets.value++ // put the dropdown back on the saved site
  } finally {
    siteSaving.value = null
  }
}

// ---- Time zone ------------------------------------------------------------------------
const zoneSaving = ref<string | null>(null)
const zoneError = ref('')
const zoneResets = ref(0)
const otherZone = ref<{ team: any; value: string } | null>(null)
const pickZone = (team: any, picked: string) => {
  if (picked === OTHER_ZONE) {
    zoneError.value = ''
    otherZone.value = { team, value: zoneOptions().some((z) => z.value === team.timezone) ? '' : team.timezone }
    return
  }
  saveZone(team, picked)
}
const cancelOtherZone = () => {
  otherZone.value = null
  zoneResets.value++ // put the dropdown back on the saved zone
}
const saveZone = async (team: any, zone: string) => {
  if (!zone) return
  zoneSaving.value = team.id
  zoneError.value = ''
  try {
    await $fetch(`/api/teams/${team.id}`, { method: 'PUT', body: { timezone: zone } })
    toast.success(`${team.name} now uses ${zone}.`)
    otherZone.value = null
    emit('changed')
  } catch (err: any) {
    if (otherZone.value) zoneError.value = errorText(err, 'The time zone was not changed.')
    else {
      toast.error(`Couldn't change ${team.name}'s time zone: ${errorText(err, 'unknown error')}`)
      zoneResets.value++
    }
  } finally {
    zoneSaving.value = null
  }
}

// ---- Create -----------------------------------------------------------------------------
const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const showCreate = ref(false)
const createBusy = ref(false)
const createError = ref('')
const createForm = ref({ name: '', timezone: 'America/Chicago' })
const openCreate = () => {
  createForm.value = { name: '', timezone: TIME_ZONES.some((z) => z.value === browserZone) ? browserZone : 'America/Chicago' }
  createError.value = ''
  showCreate.value = true
}
const submitCreate = async () => {
  createBusy.value = true
  createError.value = ''
  try {
    const team = await $fetch<any>('/api/teams', { method: 'POST', body: { name: createForm.value.name.trim(), timezone: createForm.value.timezone } })
    showCreate.value = false
    // Until its Request Rules are saved, a team runs on the defaults, including a
    // team-wide 8 hours of time off a day.
    toast.success(`Added ${team.name}. Before its people start, change to it in the menu on the left and save its Request rules.`)
    emit('changed')
  } catch (err: any) {
    createError.value = errorText(err, 'The team was not added.')
  } finally {
    createBusy.value = false
  }
}

// ---- Rename -----------------------------------------------------------------------------
const renaming = ref<any>(null)
const renameValue = ref('')
const renameBusy = ref(false)
const renameError = ref('')
const openRename = (team: any) => {
  renameValue.value = team.name
  renameError.value = ''
  renaming.value = team
}
const submitRename = async () => {
  if (!renaming.value) return
  renameBusy.value = true
  renameError.value = ''
  try {
    const team = await $fetch<any>(`/api/teams/${renaming.value.id}`, { method: 'PUT', body: { name: renameValue.value.trim() } })
    toast.success(`Renamed to "${team.name}".`)
    renaming.value = null
    emit('changed')
  } catch (err: any) {
    renameError.value = errorText(err, 'The team was not renamed.')
  } finally {
    renameBusy.value = false
  }
}

// ---- Delete ------------------------------------------------------------------------------
const deleting = ref<any>(null)
const deleteTyped = ref('')
const deleteBusy = ref(false)
const deleteError = ref('')
const openDelete = (team: any) => {
  deleteTyped.value = ''
  deleteError.value = ''
  deleting.value = team
}
const submitDelete = async () => {
  if (!deleting.value) return
  deleteBusy.value = true
  deleteError.value = ''
  try {
    // The server refuses a team that still holds anything, and says what.
    await $fetch(`/api/teams/${deleting.value.id}`, { method: 'DELETE' })
    toast.success(`Deleted the team "${deleting.value.name}".`)
    deleting.value = null
    emit('changed')
  } catch (err: any) {
    deleteError.value = errorText(err, 'The team was not deleted.')
  } finally {
    deleteBusy.value = false
  }
}
</script>
