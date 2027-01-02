/**
 * Which saved errors were edited in Excel since they were uploaded (docs/ERROR-LOG.md). Without
 * this a changed word makes a row look new and its old self look deleted, and it would be
 * saved twice. Pure; the server asks (planUpload), tested in tests/error-log.test.mjs.
 */
export interface LoggedError { employeeId: string; date: string; type: string; operation: string; delivery: string; comment: string }

const WORDS = ['type', 'operation', 'comment'] as const
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
/** The delivery, '' for a filler such as N/A or 0. */
const numberOf = (e: LoggedError) => (/[1-9]/.test(e.delivery) ? e.delivery.toLowerCase() : '')
/** 8050000000 is 8048249303 as a narrow column shows it, and pastes it. */
const rounded = (short: string, full: string) => {
  const kept = short.replace(/0+$/, '').length
  return /^\d{9,}$/.test(short) && /^\d+$/.test(full) && short.length - kept >= 4 && short.length === full.length && Number(Number(full).toPrecision(kept)) === Number(short)
}

/**
 * How much was changed if `row` is `saved` edited; null when it's another error. 0: nothing
 * but a delivery number now blank or rounded, so what's saved is better.
 */
export function changed(saved: LoggedError, row: LoggedError): number | null {
  const words = WORDS.filter((k) => !same(saved[k], row[k])).length
  const [was, now] = [numberOf(saved), numberOf(row)]
  const sameNumber = !!was && was === now
  const [otherPerson, otherDay] = [saved.employeeId !== row.employeeId, saved.date !== row.date]
  // Put on the right person, or the right day: only if all else is the same, the delivery included.
  if (otherPerson || otherDay) return sameNumber && !words && !(otherPerson && otherDay) ? 10 : null
  if (sameNumber) return words
  if (words <= 1 && (!now || rounded(now, was))) return words * 2
  if (words <= 1 && (!was || rounded(was, now))) return words * 2 + 1
  return null
}

/** Pairs each row with the saved error it was, closest first; each is used once. */
export function pairEdited<S extends LoggedError, R extends LoggedError>(saved: S[], rows: R[], most = Infinity): { saved: S; row: R; by: number }[] {
  // Only the same person and day, or the same delivery, can be a pair.
  const spots = (e: LoggedError) => [`${e.employeeId} ${e.date}`, ...(numberOf(e) ? [`# ${numberOf(e)}`] : [])]
  const at = new Map<string, S[]>()
  for (const s of saved) for (const spot of spots(s)) { const there = at.get(spot); if (there) there.push(s); else at.set(spot, [s]) }
  const pairs = rows.flatMap((row) => [...new Set(spots(row).flatMap((spot) => at.get(spot) ?? []))].flatMap((s) => {
    const by = changed(s, row)
    return by === null || by > most ? [] : [{ saved: s, row, by }]
  }))
  const used = new Set<LoggedError>()
  return pairs.sort((a, b) => a.by - b.by).filter((p) => {
    if (used.has(p.saved) || used.has(p.row)) return false
    used.add(p.saved).add(p.row)
    return true
  })
}
