/**
 * A mock team for testing the Automated Schedule Builder: 45 people with distinct names,
 * on a copy of an existing team's shifts, job functions, staffing targets, training mix
 * and required assignments.
 *
 *   node scripts/seed-builder-mock.mjs                      the dev database (localhost:5433)
 *   node scripts/seed-builder-mock.mjs --clear              take it away again
 *   node scripts/seed-builder-mock.mjs [--db <url>] [--from "Default Team"] [--people 45]
 *        [--name "Builder Mock 2"]                         another copy, beside the first
 *
 * Then: node scripts/sim-builder.mjs <date> --team "Builder Mock"
 *
 * Refuses any database that isn't on this machine. The team it copies from is only read; a
 * re-run deletes and rebuilds the mock team and nothing else.
 */
import { randomUUID } from 'node:crypto'
import pg from 'pg'

const argv = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = argv.indexOf('--' + name)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
}
const DB = flag('db', process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5433/scheduling')
const FROM = flag('from', 'Default Team')
const PEOPLE = Number(flag('people', '45'))
const TEAM = flag('name', 'Builder Mock')

if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(new URL(DB).hostname)) {
  console.error('Refusing to run: this only writes to a database on this machine.')
  process.exit(1)
}
// A re-run deletes the team it is about to make, so it may only ever be a mock one.
if (!TEAM.startsWith('Builder Mock')) {
  console.error('--name must start with "Builder Mock".')
  process.exit(1)
}

const NAMES = `Alvarez Rosa,Bennett Troy,Castillo Ines,Dawson Reid,Ellison Faye,Fischer Owen,Grant Lucille,Hayes Dominic,
Ibarra Celia,Jensen Mark,Keller Wanda,Lindqvist Nils,Moreno Paola,Novak Peter,Okafor Ada,Pham Linh,Quinn Shea,Reyes Marco,
Sandoval Nina,Tran Bao,Underwood Joel,Vang Mai,Walsh Colin,Xiong Pao,Young Tessa,Zimmer Hank,Abbasi Omar,Brandt Greta,
Cho Daniel,Delgado Luz,Eriksen Lars,Foster Janelle,Gallagher Sean,Huynh Kim,Ivanov Yuri,Jacobs Renee,Kowalski Adam,Larson Beth,
Mbeki Thabo,Nguyen Hoa,Ortiz Rafael,Patel Anika,Romero Diego,Schultz Karin,Torres Mateo,Ueda Kenji,Vargas Elena,Whitaker Rhys`
  .split(',').map((n) => n.trim().split(' '))
if (!(PEOPLE > 0 && PEOPLE <= NAMES.length)) {
  console.error(`--people must be 1 to ${NAMES.length}.`)
  process.exit(1)
}

const c = new pg.Client({ connectionString: DB })
await c.connect()
const rows = async (sql, params = []) => (await c.query(sql, params)).rows
/** Copy a row under new values. Column names come from the database itself, never from input. */
const insert = (table, row) => {
  const cols = Object.keys(row)
  return c.query(
    `INSERT INTO ${table} (${cols.map((k) => `"${k}"`).join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(row)
  )
}

await c.query('BEGIN')
try {
  // Every table hangs off the team with ON DELETE CASCADE.
  await c.query('DELETE FROM teams WHERE name = $1', [TEAM])
  if (argv.includes('--clear')) {
    await c.query('COMMIT')
    console.log(`Cleared "${TEAM}".`)
    process.exit(0)
  }

  const from = (await rows('SELECT id, timezone FROM teams WHERE name = $1', [FROM]))[0]
  if (!from) throw new Error(`No team called "${FROM}".`)
  const team_id = randomUUID()
  await insert('teams', { id: team_id, name: TEAM, timezone: from.timezone })

  const newId = new Map()
  const copy = async (table, sql) => {
    const found = await rows(sql, [from.id])
    for (const r of found) {
      newId.set(r.id, randomUUID())
      await insert(table, { ...r, id: newId.get(r.id), team_id })
    }
    return found
  }
  const shifts = await copy('shifts', 'SELECT * FROM shifts WHERE team_id = $1 AND is_active ORDER BY start_time')
  const jobs = await copy('job_functions', 'SELECT * FROM job_functions WHERE team_id = $1 AND is_active')
  const targets = await rows('SELECT * FROM staffing_targets WHERE team_id = $1 AND is_active', [from.id])
  for (const t of targets.filter((t) => newId.has(t.job_function_id))) {
    await insert('staffing_targets', { ...t, id: randomUUID(), team_id, job_function_id: newId.get(t.job_function_id) })
  }

  // The people: the source team's own mix of shift and training, renamed. When more are
  // wanted than it has, the extra ones repeat a typical profile on the shifts furthest
  // below their share.
  const source = await rows(
    `SELECT e.id, e.shift_id,
            array(SELECT job_function_id FROM employee_training t WHERE t.employee_id = e.id ORDER BY 1) AS trained
     FROM employees e WHERE e.team_id = $1 AND e.is_active AND e.shift_id IS NOT NULL
     ORDER BY e.last_name, e.first_name, e.id`,
    [from.id]
  )
  const people = source.slice(0, PEOPLE)
  const onShift = (list, id) => list.filter((p) => p.shift_id === id)
  while (people.length < PEOPLE) {
    const behind = shifts
      .map((s) => ({ s, gap: (onShift(source, s.id).length / source.length) * PEOPLE - onShift(people, s.id).length }))
      .sort((a, b) => b.gap - a.gap)[0].s
    const bySkills = onShift(source, behind.id).sort((a, b) => a.trained.length - b.trained.length)
    people.push({ ...bySkills[Math.floor(bySkills.length / 2)], id: null })
  }

  const required = await rows(
    'SELECT * FROM preferred_assignments WHERE team_id = $1 AND is_required',
    [from.id]
  )
  for (const [i, p] of people.entries()) {
    const id = randomUUID()
    const [last_name, first_name] = NAMES[i]
    await insert('employees', { id, first_name, last_name, shift_id: newId.get(p.shift_id), team_id, is_active: true })
    for (const job of p.trained.filter((j) => newId.has(j))) {
      await insert('employee_training', { id: randomUUID(), employee_id: id, job_function_id: newId.get(job), team_id })
    }
    for (const r of required.filter((r) => r.employee_id === p.id)) {
      const pin = randomUUID()
      const at = (job) => (job ? newId.get(job) ?? null : null)
      await insert('preferred_assignments', {
        ...r, id: pin, employee_id: id, team_id, job_function_id: at(r.job_function_id),
        am_job_function_id: at(r.am_job_function_id), pm_job_function_id: at(r.pm_job_function_id),
      })
      for (const b of await rows('SELECT * FROM preferred_assignment_blocks WHERE preferred_assignment_id = $1', [r.id])) {
        await insert('preferred_assignment_blocks', {
          ...b, id: randomUUID(), preferred_assignment_id: pin, job_function_id: at(b.job_function_id), team_id,
        })
      }
    }
  }
  await c.query('COMMIT')
  console.log(
    `"${TEAM}": ${people.length} people (${shifts.map((s) => `${s.name} ${onShift(people, s.id).length}`).join(', ')}), ` +
    `${jobs.length} job functions, ${targets.length} target cells, ${required.length} required assignments, copied from "${FROM}".`
  )
} catch (e) {
  await c.query('ROLLBACK')
  throw e
} finally {
  await c.end()
}
