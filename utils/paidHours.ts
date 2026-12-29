/**
 * How many PAID hours a shift, or time off from it, is worth: the shift span minus the unpaid
 * lunch, clipped to the time off. Paid 15-minute breaks stay in, so the usual 8.5 h shift with
 * a half-hour lunch is 8.0. The one implementation: the time-off limits (server/utils/ptoHours.ts),
 * Site Metrics and the Schedule page's tiles (utils/dayHeadcount.ts) all come through here.
 */

/** Minimal shift shape needed to price an absence. */
export interface ShiftInfo {
  start_time: string | null
  end_time: string | null
  lunch_start: string | null
  lunch_end: string | null
}

/** Fallback when an employee has no shift assigned at all. */
const DEFAULT_PAID_MINUTES = 8 * 60

/** "HH:MM[:SS]" -> minutes past midnight. Returns null on anything unparseable. */
export function toMinutes(t: string | null | undefined): number | null {
  if (!t) return null
  const parts = String(t).split(':')
  const h = Number(parts[0])
  const m = Number(parts[1] ?? 0)
  if (Number.isNaN(h) || Number.isNaN(m)) return null
  return h * 60 + m
}

/**
 * Shift bounds as minutes past midnight, with overnight shifts unrolled past 1440
 * so plain numeric comparison works (e.g. 22:00–06:00 becomes 1320–1800).
 */
export function paidShiftBounds(shift: ShiftInfo | null): { start: number; end: number } | null {
  const start = toMinutes(shift?.start_time)
  let end = toMinutes(shift?.end_time)
  if (start === null || end === null) return null
  if (end <= start) end += 24 * 60 // crosses midnight
  return { start, end }
}

/** Overlap in minutes between [aStart,aEnd) and [bStart,bEnd). */
function overlap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart))
}

/**
 * Paid minutes of the shift that fall inside [fromMin, toMin) — i.e. the window
 * overlap, less any unpaid lunch inside it.
 */
export function paidMinutesInWindow(
  shift: ShiftInfo | null,
  fromMin: number,
  toMin: number
): number {
  const bounds = paidShiftBounds(shift)
  if (!bounds) {
    // No usable shift: treat the window itself as paid time, capped at a normal day.
    return Math.min(Math.max(0, toMin - fromMin), DEFAULT_PAID_MINUTES)
  }

  // Unroll the window the same way the shift was, so overnight comparisons line up.
  let from = fromMin
  let to = toMin
  if (bounds.end > 24 * 60) {
    if (from < bounds.start) from += 24 * 60
    if (to <= from) to += 24 * 60
  }

  let minutes = overlap(from, to, bounds.start, bounds.end)

  const lunchStart = toMinutes(shift?.lunch_start)
  const lunchEnd = toMinutes(shift?.lunch_end)
  if (lunchStart !== null && lunchEnd !== null && lunchEnd > lunchStart) {
    let ls = lunchStart
    let le = lunchEnd
    if (bounds.end > 24 * 60 && ls < bounds.start) {
      ls += 24 * 60
      le += 24 * 60
    }
    minutes -= overlap(from, to, ls, le)
  }

  return Math.max(0, minutes)
}

/** Total paid minutes in a full scheduled day for this shift. */
export function paidMinutesFullDay(shift: ShiftInfo | null): number {
  const bounds = paidShiftBounds(shift)
  if (!bounds) return DEFAULT_PAID_MINUTES
  return paidMinutesInWindow(shift, bounds.start, bounds.end)
}

export const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Hours a pto_days row consumes. These come from two places: materialized by an
 * approved request (deduped by the caller via created_pto_id) or entered by hand /
 * logged as a call-in.
 *
 * A call-in, or an untyped row with no times, is a whole missed day — that is the
 * only sane reading of a bare PTO record, and it is what the schedule builder
 * already assumes when it clips the day.
 */
export function hoursForPtoDay(
  ptoType: string | null,
  startTime: string | null,
  endTime: string | null,
  shift: ShiftInfo | null
): number {
  const bounds = paidShiftBounds(shift)

  switch (ptoType) {
    case 'full_day':
    case 'call_in':
      return round2(paidMinutesFullDay(shift) / 60)

    case 'partial': {
      const s = toMinutes(startTime)
      const e = toMinutes(endTime)
      if (s === null || e === null || e <= s) return 0
      return round2(paidMinutesInWindow(shift, s, e) / 60)
    }

    case 'leave_early': {
      const s = toMinutes(startTime)
      if (s === null) return 0
      if (!bounds) return 2
      return round2(paidMinutesInWindow(shift, s, bounds.end) / 60)
    }

    case 'arrive_late': {
      // Stored as 00:00 -> arrival time; the arrival is in end_time.
      const arrival = toMinutes(endTime)
      if (arrival === null) return 0
      if (!bounds) return 2
      return round2(paidMinutesInWindow(shift, bounds.start, arrival) / 60)
    }

    default: {
      // Unknown/legacy type. Times present -> price the window; otherwise full day.
      const s = toMinutes(startTime)
      const e = toMinutes(endTime)
      if (s !== null && e !== null && e > s) {
        return round2(paidMinutesInWindow(shift, s, e) / 60)
      }
      return round2(paidMinutesFullDay(shift) / 60)
    }
  }
}
