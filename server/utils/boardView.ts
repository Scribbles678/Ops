import type { AuthUser } from './authorize'

/**
 * What a shared screen may be sent about people. The kiosk (the wall iPad) signs in once
 * for everybody, so its data must hold no more than the board shows: anyone can open the
 * browser's tools on it. Notes and UPIs matter most — a UPI is what "check my requests"
 * asks people to type.
 *
 * Every read the board makes goes through here. Until Dec 2026 each route stripped its own
 * fields, and the shift swaps feed sent whole employee rows, UPI included.
 */
export const isSharedScreen = (user: AuthUser): boolean => user.is_display_user

/** The person on an assignment or a shift swap: who they are and their shift. */
export const boardPerson = (e: any) =>
  e && { id: e.id, first_name: e.first_name, last_name: e.last_name, is_active: e.is_active, shift_id: e.shift_id, team_id: e.team_id }

/** A row of the employee list. is_contractor stays: the request form hides protected sick time for them. */
export const boardEmployee = (e: any) => ({ ...boardPerson(e), is_contractor: e.is_contractor })

/** Time off as the board shows it: when and what kind. Never the note, how long a leave runs, or the sick-time and planning flags. */
export const boardTimeOff = ({ notes, leave_start, leave_end, is_protected_sick, is_unplanned, from_request, from_request_unplanned, ...rest }: any) => rest
