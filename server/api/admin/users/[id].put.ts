import { query, transaction } from '../../../utils/db'
import { requireSupervisor } from '../../../utils/authorize'
import { assertAccountManageable } from '../../../utils/teamOwnership'
import { canHoldExtraTeams, readViewAccess, setExtraTeams, setViewAccess, extraTeamsByUser, viewAccessByUser } from '../../../utils/teamMembership'
import { logAccountSaved, logTeamAccessChanges, logViewAccessChanges } from '../../../utils/auditLog'
import { flagsForRole, isRole, isViewer, roleLabel, roleOf, SUPER_ADMIN_ASSIGNED_ROLES } from '../../../../utils/roles'

export default defineEventHandler(async (event) => {
  // A supervisor edits their own team's accounts, other than Super Admins; a
  // super admin, any account (see assertAccountManageable).
  const actor = requireSupervisor(event)
  const id = getRouterParam(event, 'id')
  await assertAccountManageable(actor, id)
  const body = await readBody(event)
  const { team_id, is_active, full_name, role, extra_team_ids, view_access } = body ?? {}

  // A role change writes all seven flags together, so an account can never end
  // up holding two. Omit `role` to leave the flags alone.
  if (role !== undefined && !isRole(role)) {
    throw createError({ statusCode: 400, message: 'Unknown role' })
  }
  // Super Admin and Site Manager are given, and taken away, by a Super Admin only.
  if (role !== undefined && !actor.is_super_admin) {
    const current = roleOf((await query('SELECT * FROM user_profiles WHERE id = $1', [id])).rows[0])
    if (role !== current && SUPER_ADMIN_ASSIGNED_ROLES.includes(role)) {
      throw createError({ statusCode: 403, message: `Only a Super Admin can make someone a ${roleLabel(role)}` })
    }
    if (role !== current && current && SUPER_ADMIN_ASSIGNED_ROLES.includes(current)) {
      throw createError({ statusCode: 403, message: `Only a Super Admin can change a ${roleLabel(current)}'s role` })
    }
  }
  if (team_id != null && !actor.is_super_admin && team_id !== actor.team_id) {
    throw createError({ statusCode: 403, message: 'Only a Super Admin can move an account to another team' })
  }
  // More teams for one account is a Super Admin's decision, like moving it.
  if (extra_team_ids !== undefined && !actor.is_super_admin) {
    throw createError({ statusCode: 403, message: 'Only a Super Admin can give an account more teams' })
  }
  // View only (migration 047): the pages it may open, team by team. A supervisor changes
  // their own team's ticks; what the account can see elsewhere is a Super Admin's.
  const access = view_access === undefined ? null : readViewAccess(view_access)
  if (access && !actor.is_super_admin && access.some((a) => a.team_id !== actor.team_id)) {
    throw createError({ statusCode: 403, message: 'Only a Super Admin can give view-only access to another team' })
  }
  // Now that every site's supervisors manage accounts, keep anyone from locking
  // themselves out — or the last Super Admin from demoting themselves.
  if (id === actor.id && (is_active === false || (role !== undefined && role !== roleOf(actor)))) {
    throw createError({ statusCode: 400, message: "You can't deactivate your own account or change your own role. Ask another administrator." })
  }
  const flags = role === undefined ? null : flagsForRole(role)

  return transaction(async (client) => {
    const was = (await client.query('SELECT * FROM user_profiles WHERE id = $1 FOR UPDATE', [id])).rows[0]
    const result = await client.query(
      `UPDATE user_profiles
       SET team_id         = COALESCE($1, team_id),
           is_admin        = COALESCE($2, is_admin),
           is_super_admin  = COALESCE($3, is_super_admin),
           is_team_lead    = COALESCE($4, is_team_lead),
           is_display_user = COALESCE($5, is_display_user),
           is_active       = COALESCE($6, is_active),
           full_name       = COALESCE($7, full_name),
           is_supplies_coordinator = COALESCE($9, is_supplies_coordinator),
           is_site_manager = COALESCE($10, is_site_manager),
           is_viewer       = COALESCE($11, is_viewer),
           updated_at      = NOW()
       WHERE id = $8
       RETURNING id, username, email, full_name, team_id,
                 is_admin, is_super_admin, is_site_manager, is_team_lead, is_supplies_coordinator, is_viewer, is_display_user, is_active`,
      [
        team_id ?? null,
        flags?.is_admin ?? null,
        flags?.is_super_admin ?? null,
        flags?.is_team_lead ?? null,
        flags?.is_display_user ?? null,
        is_active ?? null,
        full_name ?? null,
        id,
        flags?.is_supplies_coordinator ?? null,
        flags?.is_site_manager ?? null,
        flags?.is_viewer ?? null,
      ]
    )
    const updated = result.rows[0]
    if (!updated) {
      throw createError({ statusCode: 404, message: 'User not found' })
    }
    await logAccountSaved(client, actor, updated, { role: roleOf(updated), is_active: updated.is_active },
      { role: roleOf(was), is_active: was.is_active, full_name: was.full_name, team_id: was.team_id })

    // Extra teams (migration 027): Site Managers, Supervisors and Team Leads only. A kiosk is one
    // screen at one site and a Super Admin has every team, so a role change to
    // either clears them; a new home team is never also an extra one.
    const holds = canHoldExtraTeams(updated)
    if (!holds && Array.isArray(extra_team_ids) && extra_team_ids.length) {
      throw createError({ statusCode: 400, message: 'Only Site Managers, Supervisors and Team Leads can work in more than one team' })
    }
    const current = (await extraTeamsByUser(client, [updated.id]))[updated.id]?.map((t) => t.id) ?? []
    const wanted = !holds ? [] : extra_team_ids !== undefined ? extra_team_ids : current
    const change = await setExtraTeams(client, updated.id, updated.team_id, wanted)
    await logTeamAccessChanges(client, actor, updated, change)

    // What it may open: only a View only account has any. One saved without ticks keeps
    // what it had; a supervisor's save leaves the other teams' ticks alone. The home team
    // must be a team it can see, or it would sign in to nothing.
    const had = (await viewAccessByUser(client, [updated.id]))[updated.id] ?? []
    const views = !isViewer(updated) ? []
      : !access ? had
        : actor.is_super_admin ? access : [...had.filter((h) => h.team_id !== actor.team_id), ...access]
    if (isViewer(updated) && !views.some((v) => v.team_id === updated.team_id)) {
      throw createError({ statusCode: 400, message: "Tick at least one page on the account's home team" })
    }
    await logViewAccessChanges(client, actor, updated, await setViewAccess(client, updated.id, views))

    return {
      ...updated,
      extra_teams: (await extraTeamsByUser(client, [updated.id]))[updated.id] ?? [],
      view_access: (await viewAccessByUser(client, [updated.id]))[updated.id] ?? [],
    }
  })
})
