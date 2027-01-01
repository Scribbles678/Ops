<!-- Settings › Users: the accounts of the team worked in now; every team's for a Super Admin. Supervisors and up. -->
<template>
  <section aria-labelledby="users-title">
    <div class="mb-3 flex flex-wrap items-start justify-between gap-3">
      <div>
        <!-- The ⓘ is here, not beside the Role heading: a phone has no headings. -->
        <h2 id="users-title" class="flex items-center gap-1 text-base font-semibold text-gray-900">Users in {{ isSuperAdmin ? 'every team' : ownTeamName || 'your team' }} <SettingsRoleCompare /></h2>
        <p v-if="state === 'ready'" class="text-[13px] text-gray-600">{{ found.length === users.length ? `${users.length} in all` : `${found.length} of ${users.length}` }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn-line" @click="showLog = true">Change log</button>
        <button type="button" class="btn-main" @click="openCreate">Add user</button>
      </div>
    </div>

    <div class="mb-3 flex flex-wrap gap-2">
      <div class="w-full sm:w-64">
        <label for="find-user" class="sr-only">Find a user by name or email</label>
        <input id="find-user" v-model="search" type="search" placeholder="Find a name or email" autocomplete="off" class="field" />
      </div>
      <div v-if="isSuperAdmin" class="w-full sm:w-56">
        <label for="users-team" class="sr-only">Show one team</label>
        <select id="users-team" v-model="teamFilter" class="field">
          <option value="">All teams</option>
          <option v-for="t in teams" :key="t.id" :value="t.id">{{ t.name }}</option>
        </select>
      </div>
    </div>

    <UiLoadState v-if="state !== 'ready'" :state="state" :message="`Couldn't load the users: ${loadError}`" @retry="emit('retry')" />
    <p v-else-if="!found.length" class="panel px-4 py-6 text-center text-sm text-gray-600">Nobody matches.</p>

    <div v-else class="panel overflow-hidden">
      <table class="table-std">
        <thead>
          <tr>
            <th :class="isSuperAdmin ? 'w-[26%]' : 'w-[36%]'">Name</th>
            <th v-if="isSuperAdmin" class="w-[19%]">Team</th>
            <th class="w-[17%]">Role</th>
            <th :class="isSuperAdmin ? 'w-[13%]' : 'w-[17%]'">Last signed in</th>
            <th :class="isSuperAdmin ? 'w-[25%]' : 'w-[30%]'"><span class="sr-only">Change it</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="u in shown" :key="u.id">
            <th scope="row" class="fold-main">
              {{ u.full_name || u.email || u.username }}<span v-if="u.id === user?.id" class="font-normal text-gray-600"> (you)</span>
              <UiBadge v-if="!u.is_active">Inactive</UiBadge>
              <span class="sub">{{ u.email || u.username }}</span>
              <span v-if="!isSuperAdmin && otherTeamsOf(u).length" class="sub">Also works in {{ otherTeamsOf(u).join(', ') }}</span>
            </th>
            <td v-if="isSuperAdmin">
              {{ u.team?.name || 'No team' }}
              <!-- Extra teams (migration 027), or for View only, what else they may look at. -->
              <span v-if="moreTeamsOf(u).length" class="sub">Also {{ moreTeamsOf(u).map((t) => t.name).join(', ') }}</span>
            </td>
            <td>{{ roleLabel(roleOf(u)) }}</td>
            <td data-label="Signed in">{{ lastSignIn(u) }}</td>
            <td class="fold-main">
              <span v-if="canManageAccount(u)" class="flex flex-wrap gap-x-4">
                <button type="button" class="link" :aria-label="`Edit ${nameOf(u)}`" @click="openEdit(u)">Edit</button>
                <!-- Your own password is changed in My account, which asks for the current one. -->
                <button v-if="u.id !== user?.id" type="button" class="link" :aria-label="`Set a new password for ${nameOf(u)}`" @click="openReset(u)">New password</button>
                <button v-if="u.id !== user?.id" type="button" class="link" :aria-label="`${u.is_active ? 'Deactivate' : 'Activate'} ${nameOf(u)}`" @click="openToggle(u)">{{ u.is_active ? 'Deactivate' : 'Activate' }}</button>
              </span>
              <span v-else class="text-[13px] text-gray-600">Only a Super Admin changes this one</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <button v-if="state === 'ready' && shown.length < found.length" type="button" class="btn-line mt-3" @click="rows += PAGE">Show more ({{ found.length - shown.length }})</button>

    <!-- Add -->
    <UiModal v-if="showCreate" title="Add a user" :busy="createBusy" @close="showCreate = false">
      <form id="create-user-form" class="space-y-3" @submit.prevent="submitCreate">
        <div>
          <label for="new-user-email" class="field-label">Email they sign in with</label>
          <input id="new-user-email" v-model="createForm.email" type="email" autocomplete="off" class="field" />
        </div>
        <div>
          <label for="new-user-password" class="field-label">Password</label>
          <input id="new-user-password" v-model="createForm.password" type="password" autocomplete="new-password" aria-describedby="new-user-password-hint" class="field" />
          <p id="new-user-password-hint" class="mt-1 text-[13px] text-gray-600">At least {{ MIN_PASSWORD_LENGTH }} characters. Nothing is emailed: give it to them yourself.</p>
        </div>
        <div>
          <label for="new-user-name" class="field-label">Full name</label>
          <input id="new-user-name" v-model="createForm.full_name" type="text" autocomplete="off" class="field" />
        </div>
        <div v-if="isSuperAdmin && createForm.role !== 'viewer'">
          <label for="new-user-team" class="field-label">Home team</label>
          <select id="new-user-team" v-model="createForm.team_id" class="field">
            <option value="" disabled>Pick a team</option>
            <option v-for="t in teams" :key="t.id" :value="t.id">{{ t.name }}</option>
          </select>
        </div>
        <p v-else-if="!isSuperAdmin" class="text-sm text-gray-700">Team: {{ ownTeamName || 'your team' }}</p>
        <div>
          <label for="new-user-role" class="field-label">Role</label>
          <select id="new-user-role" v-model="createForm.role" class="field">
            <option value="" disabled>Pick a role</option>
            <option v-for="r in assignableRoles" :key="r.key" :value="r.key">{{ r.label }}</option>
          </select>
          <p v-if="roleDescription(createForm.role)" class="mt-1 text-[13px] text-gray-600">{{ roleDescription(createForm.role) }}</p>
        </div>
        <SettingsExtraTeamsField
          v-if="isSuperAdmin && multiTeamRole(createForm.role) && createForm.team_id"
          v-model="createForm.extra_team_ids"
          :teams="teams"
          :home-team-id="createForm.team_id"
        />
        <SettingsViewAccessField v-if="createForm.role === 'viewer'" v-model="createForm.view_access" :teams="teams" :can-pick-team="isSuperAdmin" />
        <p v-if="createError" role="alert" class="form-error">{{ createError }}</p>
      </form>
      <template #footer>
        <span v-if="createBlocker" class="mr-auto self-center text-[13px] text-gray-600">{{ createBlocker }}</span>
        <button type="button" :disabled="createBusy" class="btn-line" @click="showCreate = false">Cancel</button>
        <button type="submit" form="create-user-form" :disabled="createBusy || !!createBlocker" class="btn-main">{{ createBusy ? 'Adding…' : 'Add user' }}</button>
      </template>
    </UiModal>

    <!-- Edit -->
    <UiModal v-if="editing" :title="`Edit ${editing.email || editing.username}`" :busy="editBusy" @close="editing = null">
      <form id="edit-user-form" class="space-y-3" @submit.prevent="submitEdit">
        <div>
          <label for="edit-user-name" class="field-label">Full name</label>
          <input id="edit-user-name" v-model="editForm.full_name" type="text" autocomplete="off" class="field" />
        </div>
        <div v-if="isSuperAdmin && editForm.role !== 'viewer'">
          <label for="edit-user-team" class="field-label">Home team</label>
          <select id="edit-user-team" v-model="editForm.team_id" class="field">
            <option v-for="t in teams" :key="t.id" :value="t.id">{{ t.name }}</option>
          </select>
        </div>
        <p v-else-if="!isSuperAdmin" class="text-sm text-gray-700">Team: {{ editing.team?.name || 'your team' }}</p>
        <div>
          <label for="edit-user-role" class="field-label">Role</label>
          <select id="edit-user-role" v-model="editForm.role" :disabled="editingSelf || editRoleLocked" class="field">
            <option v-for="r in editRoleOptions" :key="r.key" :value="r.key">{{ r.label }}</option>
          </select>
          <p class="mt-1 text-[13px] text-gray-600">
            {{
              editingSelf
                ? "You can't change your own role or make yourself inactive."
                : editRoleLocked
                  ? `Only a Super Admin changes a ${roleLabel(roleOf(editing))}'s role.`
                  : roleDescription(editForm.role)
            }}
          </p>
        </div>
        <SettingsExtraTeamsField
          v-if="isSuperAdmin && multiTeamRole(editForm.role)"
          v-model="editForm.extra_team_ids"
          :teams="teams"
          :home-team-id="editForm.team_id"
        />
        <SettingsViewAccessField v-if="editForm.role === 'viewer'" v-model="editForm.view_access" :teams="teams" :can-pick-team="isSuperAdmin" :elsewhere="seenElsewhere" />
        <UiCheck v-model="editForm.is_active" label="Active: can sign in" :disabled="editingSelf" />
        <p v-if="editError" role="alert" class="form-error">{{ editError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="editBusy" class="btn-line" @click="editing = null">Cancel</button>
        <button type="submit" form="edit-user-form" :disabled="editBusy || !editForm.role || !accessReady(editForm)" class="btn-main">{{ editBusy ? 'Saving…' : 'Save' }}</button>
      </template>
    </UiModal>

    <!-- New password -->
    <UiModal v-if="resetting" :title="`New password for ${resetting.email || resetting.username}`" :busy="resetBusy" @close="resetting = null">
      <form id="reset-password-form" class="space-y-3" @submit.prevent="submitReset">
        <p class="text-sm text-gray-700">
          {{ resetting.is_display_user ? 'The wall display signs out at once. Sign it in again with the new password.' : "They're signed out at once, everywhere. Give them the new password yourself." }}
        </p>
        <div>
          <label for="reset-password" class="field-label">New password</label>
          <input id="reset-password" v-model="resetForm.password" type="password" autocomplete="new-password" aria-describedby="reset-password-hint" class="field" />
          <p id="reset-password-hint" class="mt-1 text-[13px]" :class="resetForm.password && resetForm.password.length < MIN_PASSWORD_LENGTH ? 'text-orange-800' : 'text-gray-600'">
            At least {{ MIN_PASSWORD_LENGTH }} characters
          </p>
        </div>
        <div>
          <label for="reset-confirm" class="field-label">New password again</label>
          <input id="reset-confirm" v-model="resetForm.confirm" type="password" autocomplete="new-password" class="field" />
          <p v-if="resetForm.confirm && resetForm.confirm !== resetForm.password" class="mt-1 text-[13px] text-orange-800">Doesn't match yet</p>
        </div>
        <p v-if="resetError" role="alert" class="form-error">{{ resetError }}</p>
      </form>
      <template #footer>
        <button type="button" :disabled="resetBusy" class="btn-line" @click="resetting = null">Cancel</button>
        <button type="submit" form="reset-password-form" :disabled="resetBusy || resetNotReady" class="btn-main">{{ resetBusy ? 'Setting…' : 'Set password' }}</button>
      </template>
    </UiModal>

    <!-- Who reset or changed whose password (migration 026); this team's accounts. -->
    <AuditChangeLogModal
      v-if="showLog"
      title="Account changes"
      :subtitle="`Password resets and changes on ${ownTeamName || 'this team'}'s accounts.`"
      :entity="['account']"
      @close="showLog = false"
    />

    <!-- Activate / deactivate -->
    <UiConfirmDialog
      v-if="toggling"
      :title="toggling.is_active ? `Deactivate ${toggling.email}?` : `Activate ${toggling.email}?`"
      :message="toggling.is_active
        ? 'They are signed out at once and can\'t sign in until the account is activated again. Nothing they did is lost.'
        : 'They can sign in again with their current password.'"
      :confirm-label="toggling.is_active ? 'Deactivate' : 'Activate'"
      :busy-label="toggling.is_active ? 'Deactivating…' : 'Activating…'"
      :busy="toggleBusy"
      :error="toggleError"
      @confirm="submitToggle"
      @cancel="toggling = null"
    />
  </section>
</template>

<script setup lang="ts">
import { ROLES, roleOf, roleLabel, roleHoldsExtraTeams, SUPER_ADMIN_ASSIGNED_ROLES, type Role, type ViewAccess } from '~/utils/roles'

const props = defineProps<{
  users: any[]
  teams: any[]
  state: 'loading' | 'ready' | 'error'
  loadError: string
}>()
const emit = defineEmits<{ changed: []; retry: [] }>()

/** Same minimum as the server (admin/users/create.ts, reset-password.ts). */
const MIN_PASSWORD_LENGTH = 8

const { user, myTeams } = useAuth()
const toast = useToast()
const isSuperAdmin = computed(() => !!user.value?.is_super_admin)
const ownTeamName = computed(() => props.teams.find((t) => t.id === user.value?.team_id)?.name ?? null)
const errorText = (err: any, fallback: string) => err?.data?.message || err?.message || fallback

// A supervisor manages their own team's accounts, other than Super Admins, and can't
// make anyone a Super Admin or a Site Manager. The server enforces the same
// (assertAccountManageable, the user endpoints).
const assignableRoles = computed(() =>
  isSuperAdmin.value ? ROLES : ROLES.filter((r) => !SUPER_ADMIN_ASSIGNED_ROLES.includes(r.key))
)
const roleDescription = (role: Role | '') => ROLES.find((r) => r.key === role)?.description ?? ''
// An account with extra teams is changed by a Super Admin, or a supervisor who works
// in every one of its teams — the same rule as the server (assertAccountManageable).
const myTeamIds = computed(() => new Set(myTeams.value.map((t) => t.id)))
/** Teams besides the home one: given to work in, or for View only to look at. */
const moreTeamsOf = (u: any): { id: string; name: string }[] =>
  [...(u.extra_teams ?? []), ...(u.view_access ?? []).map((a: any) => ({ id: a.team_id, name: a.name }))].filter((t: any) => t.id !== u.team_id)
const teamIdsOf = (u: any): string[] => [u.team_id, ...moreTeamsOf(u).map((t) => t.id)].filter(Boolean)
const canManageAccount = (u: any) =>
  isSuperAdmin.value || (!u.is_super_admin && teamIdsOf(u).every((id) => myTeamIds.value.has(id)))
/** The account's teams other than the one being worked in now, by name. */
const otherTeamsOf = (u: any): string[] =>
  [u.team, ...moreTeamsOf(u)].filter((t: any) => t?.id && t.id !== user.value?.team_id).map((t: any) => t.name)
/** Roles that may work in more than one team (utils/roles.ts, as the server reads it). */
const multiTeamRole = (role: Role | '') => roleHoldsExtraTeams(role)

// View only: which pages, on which teams (ViewAccessField). Its first team is the home team.
interface RoleForm { role: Role | ''; team_id: string; view_access: ViewAccess[] }
/** Start the ticks off when View only is picked, on the team the form already has. */
const startAccess = (f: RoleForm) => {
  if (f.role === 'viewer' && !f.view_access.length) f.view_access = [{ team_id: (isSuperAdmin.value ? f.team_id : user.value?.team_id) || props.teams[0]?.id || '', pages: [] }]
}
const accessReady = (f: RoleForm) => f.role !== 'viewer' || (f.view_access.length > 0 && f.view_access.every((a) => a.pages.length))

const showLog = ref(false)

// ---- The list ---------------------------------------------------------------------
const search = ref('')
const teamFilter = ref('')
const nameOf = (u: any): string => u.full_name || u.email || u.username || ''
const found = computed(() => {
  const q = search.value.trim().toLowerCase()
  return [...props.users]
    .filter((u) => !teamFilter.value || u.team_id === teamFilter.value)
    .filter((u) => !q || [u.full_name, u.email, u.username].some((s) => s && String(s).toLowerCase().includes(q)))
    .sort((a, b) => (a.team?.name ?? '').localeCompare(b.team?.name ?? '') || nameOf(a).localeCompare(nameOf(b)))
})
/** 25 at a time. A new search starts from the top. */
const PAGE = 25
const rows = ref(PAGE)
watch([search, teamFilter], () => { rows.value = PAGE })
const shown = computed(() => found.value.slice(0, rows.value))
const lastSignIn = (u: any) =>
  u.last_login ? new Date(u.last_login).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Never'

// ---- Create -------------------------------------------------------------------------
const showCreate = ref(false)
const createBusy = ref(false)
const createError = ref('')
const createForm = ref<{ email: string; password: string; full_name: string; team_id: string; role: Role | ''; extra_team_ids: string[]; view_access: ViewAccess[] }>({
  email: '', password: '', full_name: '', team_id: '', role: '', extra_team_ids: [], view_access: [],
})
watch(() => createForm.value.role, () => startAccess(createForm.value))
const createBlocker = computed(() => {
  const f = createForm.value
  if (!f.email.trim()) return 'Enter their email'
  if (f.password.length < MIN_PASSWORD_LENGTH) return `The password needs at least ${MIN_PASSWORD_LENGTH} characters`
  if (!f.team_id) return 'Pick a team'
  if (!f.role) return 'Pick a role'
  if (!accessReady(f)) return 'Tick at least one page for each team'
  return null
})
const openCreate = () => {
  // A supervisor adds accounts to their own team only; a Super Admin starts on theirs.
  createForm.value = { email: '', password: '', full_name: '', team_id: user.value?.team_id ?? '', role: '', extra_team_ids: [], view_access: [] }
  createError.value = ''
  showCreate.value = true
}
const submitCreate = async () => {
  if (createBlocker.value) return
  createBusy.value = true
  createError.value = ''
  const email = createForm.value.email.trim().toLowerCase()
  try {
    await $fetch('/api/admin/users/create', {
      method: 'POST',
      body: {
        email,
        password: createForm.value.password,
        full_name: createForm.value.full_name.trim() || null,
        team_id: createForm.value.role === 'viewer' ? createForm.value.view_access[0]!.team_id : createForm.value.team_id,
        role: createForm.value.role,
        view_access: createForm.value.role === 'viewer' ? createForm.value.view_access : undefined,
        // Super Admin only, for Site Managers, Supervisors and Team Leads (the server checks both).
        extra_team_ids: isSuperAdmin.value && multiTeamRole(createForm.value.role)
          ? createForm.value.extra_team_ids.filter((id) => id !== createForm.value.team_id)
          : undefined,
      },
    })
    showCreate.value = false
    toast.success(`Added ${email}. Give them the password you set.`)
    emit('changed')
  } catch (err: any) {
    createError.value = errorText(err, 'The user was not added.')
  } finally {
    createBusy.value = false
  }
}

// ---- Edit ---------------------------------------------------------------------------
const editing = ref<any>(null)
const editBusy = ref(false)
const editError = ref('')
const editForm = ref<{ full_name: string; team_id: string; role: Role | ''; is_active: boolean; extra_team_ids: string[]; view_access: ViewAccess[] }>({
  full_name: '', team_id: '', role: '', is_active: true, extra_team_ids: [], view_access: [],
})
watch(() => editForm.value.role, () => startAccess(editForm.value))
/** A supervisor's window: what a View only account has on teams they aren't in now. */
const seenElsewhere = computed(() =>
  isSuperAdmin.value ? [] : (editing.value?.view_access ?? []).filter((a: any) => a.team_id !== user.value?.team_id)
)
const editingSelf = computed(() => !!editing.value && editing.value.id === user.value?.id)
/** A Site Manager's role, opened by someone who isn't a Super Admin: shown, not changeable. */
const editRoleLocked = computed(() => {
  const role = editing.value ? roleOf(editing.value) : null
  return !isSuperAdmin.value && !!role && SUPER_ADMIN_ASSIGNED_ROLES.includes(role)
})
/** What the edit window's Role box lists: always including the account's current role, so it shows. */
const editRoleOptions = computed(() =>
  assignableRoles.value.some((r) => r.key === editForm.value.role)
    ? assignableRoles.value
    : [...assignableRoles.value, ...ROLES.filter((r) => r.key === editForm.value.role)]
)
const openEdit = (u: any) => {
  editForm.value = {
    full_name: u.full_name || '',
    team_id: u.team_id || '',
    // A legacy multi-flag row shows as its stronger role; saving normalises it.
    role: roleOf(u) ?? '',
    is_active: u.is_active !== false,
    extra_team_ids: (u.extra_teams ?? []).map((t: any) => t.id),
    // The home team first; a supervisor's window holds only the team they're in.
    view_access: [...(u.view_access ?? [])]
      .filter((a: any) => isSuperAdmin.value || a.team_id === user.value?.team_id)
      .sort((a: any, b: any) => Number(b.team_id === u.team_id) - Number(a.team_id === u.team_id))
      .map((a: any) => ({ team_id: a.team_id, pages: [...a.pages] })),
  }
  editError.value = ''
  editing.value = u
}
const submitEdit = async () => {
  if (!editing.value) return
  editBusy.value = true
  editError.value = ''
  try {
    await $fetch(`/api/admin/users/${editing.value.id}`, {
      method: 'PUT',
      body: {
        full_name: editForm.value.full_name.trim() || null,
        // Only a Super Admin moves accounts between teams.
        team_id: !isSuperAdmin.value ? undefined
          : (editForm.value.role === 'viewer' ? editForm.value.view_access[0]?.team_id : editForm.value.team_id) || null,
        view_access: editForm.value.role === 'viewer' ? editForm.value.view_access : undefined,
        role: editingSelf.value || editRoleLocked.value ? undefined : editForm.value.role || undefined,
        is_active: editingSelf.value ? undefined : editForm.value.is_active,
        // A Super Admin sets them; another role clears them on the server.
        extra_team_ids: isSuperAdmin.value
          ? multiTeamRole(editForm.value.role) ? editForm.value.extra_team_ids.filter((id) => id !== editForm.value.team_id) : []
          : undefined,
      },
    })
    toast.success(`Saved ${editing.value.email || editing.value.username}.`)
    editing.value = null
    emit('changed')
  } catch (err: any) {
    editError.value = errorText(err, 'The changes were not saved.')
  } finally {
    editBusy.value = false
  }
}

// ---- Reset password ---------------------------------------------------------------
const resetting = ref<any>(null)
const resetBusy = ref(false)
const resetError = ref('')
const resetForm = ref({ password: '', confirm: '' })
const resetNotReady = computed(() => resetForm.value.password.length < MIN_PASSWORD_LENGTH || resetForm.value.password !== resetForm.value.confirm)
const openReset = (u: any) => {
  resetForm.value = { password: '', confirm: '' }
  resetError.value = ''
  resetting.value = u
}
const submitReset = async () => {
  if (!resetting.value || resetNotReady.value) return
  resetBusy.value = true
  resetError.value = ''
  try {
    await $fetch('/api/admin/users/reset-password', {
      method: 'POST',
      body: { user_id: resetting.value.id, new_password: resetForm.value.password },
    })
    toast.success(`New password set for ${resetting.value.email || resetting.value.username}. Give it to them: they were signed out everywhere.`)
    resetting.value = null
  } catch (err: any) {
    resetError.value = errorText(err, 'The password was not changed.')
  } finally {
    resetBusy.value = false
  }
}

// ---- Activate / deactivate ----------------------------------------------------------
const toggling = ref<any>(null)
const toggleBusy = ref(false)
const toggleError = ref('')
const openToggle = (u: any) => {
  toggleError.value = ''
  toggling.value = u
}
const submitToggle = async () => {
  if (!toggling.value) return
  toggleBusy.value = true
  toggleError.value = ''
  const u = toggling.value
  try {
    await $fetch(`/api/admin/users/${u.id}`, { method: 'PUT', body: { is_active: !u.is_active } })
    toast.success(`${u.email} ${u.is_active ? 'deactivated' : 'activated'}.`)
    toggling.value = null
    emit('changed')
  } catch (err: any) {
    toggleError.value = errorText(err, 'Nothing was changed.')
  } finally {
    toggleBusy.value = false
  }
}
</script>
