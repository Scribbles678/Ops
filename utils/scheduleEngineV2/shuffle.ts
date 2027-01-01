/**
 * Shuffle on Create Schedule's preview: the same day, filled as well, with other people on the
 * jobs (docs/SCHEDULE-BUILDER.md, "Shuffle").
 *
 * The builder already picks between days that are equally good by what people have just been
 * doing (`recent`). This stirs some luck into that one thing and builds again, so it can't
 * leave a job shorter, or move somebody who isn't trained or has a required assignment.
 */

/** How much is luck; the rest is what they did lately, so a shuffled day still repeats little. */
const LUCK = 0.3

/** mulberry32: the same seed always gives the same numbers. */
function luckFrom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** `recent` with luck in it, every share still between 0 and 1. The same seed shuffles the same way. */
export function shuffledRecent(
  recent: Map<string, Map<string, number>>,
  employees: { id: string }[],
  functions: { id: string }[],
  seed: number
): Map<string, Map<string, number>> {
  const luck = luckFrom(seed)
  // By id, so the order the rows were fetched in changes nothing.
  const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort()
  const jobs = ids(functions)
  return new Map(ids(employees).map((person) => [
    person,
    new Map(jobs.map((job) => [job, (recent.get(person)?.get(job) ?? 0) * (1 - LUCK) + luck() * LUCK])),
  ]))
}
