/** The Employee Overview through the real API: who sees which note, and attendance day by day. `npm run check` */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { ready, db, one, as, makeSite } from './helpers.mjs'

const eq = assert.equal
const ok = (r, status = 200) => { eq(r.status, status, JSON.stringify(r.body)); return r.body }
const skip = ready ? false : 'needs a running app: npm run check'
const add = async (table, row) => (await one(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, Object.values(row))).id
/** The day `n` days before today where the test's team is (Central by default). */
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date())
const ago = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)

let a, boss, lead, shift, ann, ben
before(async () => {
  if (!ready) return
  await db.connect()
  a = await makeSite('Overview DC', ['supervisor', 'lead'])
  ;[boss, lead] = await Promise.all([as(a.supervisor), as(a.lead)])
  shift = await add('shifts', { name: '8AM', start_time: '08:00', end_time: '16:30', team_id: a.teamId })
  ann = await add('employees', { first_name: 'Ann', last_name: 'Test', shift_id: shift, team_id: a.teamId, start_date: '2026-11-03' })
  ben = await add('employees', { first_name: 'Ben', last_name: 'Test', shift_id: shift, team_id: a.teamId, start_date: '2026-01-05' })
})
after(() => db?.end())

const overview = async (who, from = '2026-11-01', to = '2026-12-31', id = ann) => ok(await who('GET', `/api/employees/${id}/overview?from=${from}&to=${to}`))

test("supervisors' notes: a lead is told how many, and can't read, change or delete one", { skip }, async () => {
  const write = async (who, body) => ok(await who('POST', '/api/performance/notes', { employee_id: ann, note_date: '2026-12-01', category: 'concern', body })).id
  const theirs = await write(boss, 'secret from the boss')
  const mine = await write(lead, 'seen by everyone')
  const idOf = async (email) => (await one('SELECT id FROM user_profiles WHERE email = $1', [email])).id
  // From before the column: by the writer's role now, and nobody to ask means hidden.
  const old = (body, created_by) => add('performance_notes', { employee_id: ann, team_id: a.teamId, note_date: '2026-12-02', body, created_by })
  await old('old lead note', await idOf(a.lead))
  await old('old secret', await idOf(a.supervisor))
  await old('old secret, writer gone', null)

  const seen = await overview(lead)
  assert.deepEqual(seen.performance.notes.map((n) => n.body).sort(), ['old lead note', 'seen by everyone'])
  eq(seen.performance.hiddenNotes, 3)
  assert.ok(!JSON.stringify(seen).includes('secret'))
  const list = ok(await lead('GET', `/api/performance/notes?employee_id=${ann}`))
  assert.ok(list.length === 2 && !JSON.stringify(list).includes('secret'))
  eq((await lead('PUT', `/api/performance/notes/${theirs}`, { body: 'changed' })).status, 404)
  eq((await lead('DELETE', `/api/performance/notes/${theirs}`)).status, 404)
  eq((await one('SELECT body FROM performance_notes WHERE id = $1', [theirs])).body, 'secret from the boss')

  const all = (await overview(boss)).performance
  assert.deepEqual([all.notes.length, all.notes.filter((n) => n.supervisors_only).length, all.hiddenNotes], [5, 3, 0])
  // Promoted: what they wrote as a lead stays visible. A supervisor correcting it doesn't hide it either.
  ok(await boss('PUT', `/api/performance/notes/${mine}`, { category: 'general' }))
  await db.query('UPDATE user_profiles SET is_team_lead = false, is_admin = true WHERE email = $1', [a.lead])
  eq((await overview(boss)).performance.notes.find((n) => n.id === mine).supervisors_only, false)
  await db.query('UPDATE user_profiles SET is_team_lead = true, is_admin = false WHERE email = $1', [a.lead])
  ok(await lead('DELETE', `/api/performance/notes/${mine}`))
})
