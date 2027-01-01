/**
 * Who may see a performance note: a Team Lead never sees, changes or deletes one a Supervisor
 * or above wrote (Michael, Jan 2027); they're told only how many there are. docs/PTO-AND-REQUESTS.md
 *
 * SQL, for a query where performance_notes is `pn` and its writer (user_profiles) is `u`. Never
 * null: a note whose writer can't be known is a supervisor's, so a doubt hides it.
 */
export const BY_SUPERVISOR = `COALESCE(pn.written_by_supervisor,
  u.is_team_lead IS NOT TRUE OR u.is_admin IS TRUE OR u.is_site_manager IS TRUE OR u.is_super_admin IS TRUE)`
