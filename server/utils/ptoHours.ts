/**
 * Single source of truth for PTO-hour accounting.
 *
 * Both the auto-approval rule (server/api/schedule-requests/index.post.ts) and the
 * availability strip (via /api/pto/availability) run through these helpers. Keep it
 * that way — the two used to compute hours independently and drifted apart, which is
 * what made the "hours left" display disagree with what actually got approved.
 *
 * Hours model: an absence consumes the PAID scheduled hours it removes — the shift
 * span minus the unpaid lunch, clipped to the absence window. Paid 15-minute breaks
 * stay in. For the standard 8.5h-span/30m-lunch shifts a full day is exactly 8.0h,
 * which is what the old hardcoded constant assumed.
 */
import { DEFAULT_DAY_HOURS } from '../../utils/requestRuleSettings'
import { TIME_OFF_REQUEST_TYPES } from '../../utils/requestDisplay'
import {
  hoursForPtoDay, paidMinutesFullDay, paidMinutesInWindow, round2, paidShiftBounds, toMinutes, type ShiftInfo,
} from '../../utils/paidHours'

// The arithmetic itself is utils/paidHours.ts: the Schedule page counts with the same code.
export { hoursForPtoDay, paidMinutesFullDay, paidMinutesInWindow, toMinutes, type ShiftInfo }

/**
 * Hours a schedule_requests row consumes from the team's daily PTO budget.
 *
 *  - pto_full_day  full paid shift
 *  - pto_partial   paid time inside [start_time, end_time]
 *  - leave_early   paid time from start_time (the new end time) to shift end
 *  - arrive_late   paid time from shift start to start_time (the arrival time)
 *  - leave_on_time informational, always 0
 *  - shift_swap    not an absence, always 0
 */
export function hoursForRequest(
  requestType: string,
  startTime: string | null,
  endTime: string | null,
  shift: ShiftInfo | null
): number {
  const bounds = paidShiftBounds(shift)

  switch (requestType) {
    case 'pto_full_day':
      return round2(paidMinutesFullDay(shift) / 60)

    case 'pto_partial': {
      const s = toMinutes(startTime)
      const e = toMinutes(endTime)
      if (s === null || e === null || e <= s) return 0
      return round2(paidMinutesInWindow(shift, s, e) / 60)
    }

    case 'leave_early': {
      const s = toMinutes(startTime)
      if (s === null) return 0
      // No shift on file: fall back to the legacy flat 2h rather than guessing.
      if (!bounds) return 2
      return round2(paidMinutesInWindow(shift, s, bounds.end) / 60)
    }

    case 'arrive_late': {
      const arrival = toMinutes(startTime)
      if (arrival === null) return 0
      if (!bounds) return 2
      return round2(paidMinutesInWindow(shift, bounds.start, arrival) / 60)
    }

    default:
      return 0 // leave_on_time, shift_swap
  }
}

/** Request types that draw down the daily PTO-hours budget (one list, in utils/requestDisplay.ts). */
export const HOUR_CONSUMING_TYPES = TIME_OFF_REQUEST_TYPES

const DOW_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/**
 * Team-wide PTO-hours cap for a given date.
 *
 * Primary source is the per-weekday JSON setting `max_pto_hours_by_dow`; any weekday
 * missing from it falls back to the legacy scalar `max_pto_hours_per_day`.
 */
export function ptoCapForDate(settings: Record<string, string>, dateStr: string): number {
  const legacy = (() => {
    const v = parseInt(settings['max_pto_hours_per_day'] ?? '', 10)
    return isNaN(v) ? DEFAULT_DAY_HOURS : v
  })()

  const [y, m, d] = dateStr.split('-').map(Number)
  if (!y || !m || !d) return legacy
  const dowName = DOW_KEYS[new Date(y, m - 1, d).getDay()]!

  try {
    const raw = settings['max_pto_hours_by_dow']
    if (raw) {
      const map = JSON.parse(raw)
      const entry = map?.[dowName]
      // A blank weekday is unset, not 0. Number('') is 0, so a box cleared on the
      // Request rules form (saved as "" until Oct 2026) silently became a 0-hour limit
      // that auto-rejected every request that weekday.
      const v = entry == null || String(entry).trim() === '' ? NaN : Number(entry)
      if (!isNaN(v)) return v
    }
  } catch {
    /* malformed JSON — fall back */
  }
  return legacy
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Local-timezone YYYY-MM-DD. Never use toISOString() for this — it shifts the date. */
export function fmtDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * Full working days (Mon–Fri) strictly between two dates. A Friday request for
 * Monday therefore gives 0 business days' notice.
 */
export function countBusinessDaysBetween(from: Date, to: Date): number {
  let count = 0
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  d.setDate(d.getDate() + 1) // strictly after `from`
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate())
  while (d < end) {
    const dow = d.getDay()
    if (dow !== 0 && dow !== 6) count++
    d.setDate(d.getDate() + 1)
  }
  return count
}
