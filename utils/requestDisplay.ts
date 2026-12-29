/**
 * How a schedule_requests row is labelled for people. One implementation, shared
 * by the PTO calendar's tables and the request modal's "check my requests" tab.
 *
 * Storage convention for a REQUEST row (different from pto_days — see ptoDisplay):
 *   arrive_late   start_time = when they ARRIVE
 *   leave_early   start_time = when they LEAVE
 *   pto_partial   start_time .. end_time
 *   others        no times
 */
import { describePto, formatTimeOfDay, ptoTimeToMinutes } from './ptoDisplay'

const REQUEST_TYPE_LABELS: Record<string, string> = {
  leave_early: 'Leave Early',
  leave_on_time: 'Leave on Time',
  arrive_late: 'Arrive Late',
  pto_full_day: 'Full Day Off',
  pto_partial: 'Partial Day',
  shift_swap: 'Shift Change',
}

/**
 * The request types that are time off: they take paid hours (server/utils/ptoHours.ts
 * reads this as HOUR_CONSUMING_TYPES) and can be protected sick time (migration 037).
 */
export const TIME_OFF_REQUEST_TYPES = ['pto_full_day', 'pto_partial', 'leave_early', 'arrive_late']

export const requestTypeLabel = (type: string | null | undefined): string =>
  (type && REQUEST_TYPE_LABELS[type]) || type || ''

/**
 * What the printed PTO calendar says beside a name: "Off", "Leaves early 2:30 PM",
 * "Arrives late 9 AM", "Shift swap to 12pm". Never why: it hangs on a wall.
 */
export const printedRequest = (req: { request_type?: string; start_time?: string | null; requested_shift_name?: string | null }): string => {
  const at = fmt(req.start_time).replace(':00', '')
  switch (req.request_type) {
    case 'shift_swap': return `Shift swap${req.requested_shift_name ? ` to ${req.requested_shift_name}` : ''}`
    case 'leave_on_time': return 'Leaves on time'
    case 'leave_early': return `Leaves early ${at}`.trim()
    case 'arrive_late': return `Arrives late ${at}`.trim()
    default: return 'Off'
  }
}
/** The same for a pto_days row or a leave of absence day. */
export const printedTimeOff = (row: any): string => {
  const d = describePto(row)
  if (!d || d.allDay) return 'Off'
  const time = d.timeText.replace(/:00/g, '')
  return d.label === 'LEAVES' ? `Leaves early ${time}` : d.label === 'ARRIVES' ? `Arrives late ${time}` : `Off ${time}`
}

const fmt = (t: string | null | undefined): string => {
  const mins = ptoTimeToMinutes(t)
  return mins == null ? '' : formatTimeOfDay(mins)
}

/** "leaves 4:00 PM", "arrives 1:30 PM", "12:00 PM – 3:00 PM", or "" when there is no time detail. */
export const requestTimeLabel = (req: { request_type?: string; start_time?: string | null; end_time?: string | null } | null | undefined): string => {
  if (!req) return ''
  if (req.request_type === 'arrive_late') return req.start_time ? `arrives ${fmt(req.start_time)}` : ''
  if (req.request_type === 'leave_early') return req.start_time ? `leaves ${fmt(req.start_time)}` : ''
  if (req.request_type === 'pto_partial' && req.start_time && req.end_time) return `${fmt(req.start_time)} – ${fmt(req.end_time)}`
  return ''
}
