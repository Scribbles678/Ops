/** Uploading the error log through the real API: save, again, corrected, undone; the rate; whose it is. `npm run check` */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { ready, db, sql, one, as, makeSite } from './helpers.mjs'

const eq = assert.equal, same = assert.deepEqual
const ok = (r, status = 200) => { eq(r.status, status, JSON.stringify(r.body)); return r.body }
const skip = ready ? false : 'needs a running app: npm run check'
const AT = '/api/performance/uploads'

let a, b, boss, lead, other
const id = {}
const add = async (table, row) => (await one(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`, Object.values(row))).id
before(async () => {
  if (!ready) return
  await db.connect()
  ;[a, b] = [await makeSite('Errors DC', ['supervisor', 'lead', 'kiosk', 'viewer']), await makeSite('Errors Elsewhere', ['supervisor'])]
  ;[boss, lead, other] = await Promise.all([as(a.supervisor), as(a.lead), as(b.supervisor)])
  for (const [k, first_name, last_name, team] of [['dana', 'Dana', 'Rivera', a], ['lee', 'Lee', 'Park', a], ['far', 'Far', 'Away', b]]) id[k] = await add('employees', { first_name, last_name, team_id: team.teamId })
  for (const name of ['Locus', 'RT-pick']) id[name] = await add('job_functions', { name, team_id: a.teamId })
  const shift = await add('shifts', { name: '8AM', start_time: '08:00', end_time: '16:00', team_id: a.teamId })
  for (const who of ['dana', 'lee']) {
    for (const job of ['Locus', 'RT-pick']) await db.query('INSERT INTO employee_training (employee_id, job_function_id, team_id) VALUES ($1, $2, $3)', [id[who], id[job], a.teamId])
    // 8 h of Locus a day, Nov 2–15 and Dec 1–31: 112 h and 248 h.
    await db.query(
      `INSERT INTO schedule_assignments (employee_id, job_function_id, shift_id, schedule_date, start_time, end_time, team_id)
       SELECT $1, $2, $3, d::date, '08:00', '16:00', $4 FROM generate_series('2026-11-02'::date, '2026-12-31', '1 day') d WHERE d < '2026-11-16' OR d >= '2026-12-01'`,
      [id[who], id.Locus, shift, a.teamId])
  }
})
after(() => db?.end())

const row = (date, delivery, more = {}) => ({ username: 'riverdx2', date, type: 'Quantity Short', operation: 'Locus', delivery, comment: 'Underpick x1', ...more })
const DEC = { from: '2026-12-01', to: '2026-12-15' }
const body = (rows, more = {}) => ({ rows, covers: [DEC], people: { riverdx2: id.dana, parklx1: id.lee }, jobs: { locus: id.Locus }, ...more })
const preview = async (b_, who = boss) => ok(await who('POST', AT, { ...b_, preview: true }))
const save = async (b_, remove = true) => { const p = await preview(b_); return ok(await boss('POST', AT, { ...b_, remove, expect: p })) }
const saved = (who = 'dana') => sql('SELECT error_date::text AS d, delivery_number AS n, notes, job_function_id AS job FROM performance_errors WHERE employee_id = $1 ORDER BY 1, 2', [id[who]])
const rateOf = async (who, from = '2026-11-01', to = '2026-12-31') => ok(await boss('GET', `/api/employees/${id[who]}/overview?from=${from}&to=${to}`)).performance.rate
const LOG = [row('2026-12-02', '1'), row('2026-12-03', '2'), row('2026-12-03', '2'), row('2026-12-10', '3', { username: 'parklx1' })]

test('recognizes by name and by the same job name, and asks about the rest', { skip }, async () => {
  const r = ok(await boss('POST', `${AT}/match`, { people: [{ username: 'RIVERDX2', name: 'Dana Q Rivera' }, { username: 'parklx1', name: '' }, { username: 'awayfx1', name: 'Far Away' }], operations: ['Locus', 'High Bay', 'Locus Picking'] }))
  same(r.people.map((p) => [p.username, p.status, p.employeeId, p.guesses]), [['riverdx2', 'team', id.dana, []], ['parklx1', 'ask', null, [id.lee]], ['awayfx1', 'none', null, []]])
  same(r.jobs, [{ operation: 'locus', known: true, jobFunctionId: id.Locus, guess: null }, { operation: 'high bay', known: false, jobFunctionId: null, guess: null }, { operation: 'locus picking', known: false, jobFunctionId: null, guess: id.Locus }])
})

test('no rate before a log; then only its days count, for hours and errors', { skip }, async () => {
  eq(await rateOf('dana'), null)
  same(ok(await boss('GET', AT)), { last: null })
  const p = await preview(body(LOG))
  same([p.added, p.addedPeople, p.kept, p.goneCount], [4, 2, 0, 0])
  eq((await saved()).length, 0, 'a preview saves nothing')
  eq((await save(body(LOG))).added, 4)
  eq((await saved()).every((e) => e.job === id.Locus), true)
  // 15 days × 8 h = 120 h each. Dana 3 / 120, the team 4 / 240.
  const r = await rateOf('dana')
  same([r.hours, r.errors, r.rate, r.teamRate, r.through, r.notCounted], [120, 3, 2.5, 1.7, '2026-12-15', 0])
  eq(ok(await boss('GET', AT)).last.added, 4)
})

test('the same log again adds nothing; a longer one adds only what’s new', { skip }, async () => {
  const again = await save(body(LOG))
  same([again.added, again.removed], [0, 0])
  eq((await save(body([...LOG, row('2026-12-14', '4')]))).added, 1)
  eq((await saved()).length, 4)
})

test('an error somebody deleted here stays deleted', { skip }, async () => {
  const e = await one("SELECT id FROM performance_errors WHERE employee_id = $1 AND delivery_number = '4'", [id.dana])
  ok(await lead('DELETE', `/api/performance/errors/${e.id}`))
  const p = await preview(body([...LOG, row('2026-12-14', '4')]))
  same([p.added, p.kept, p.goneCount], [0, 5, 0])
  const edited = await preview(body([...LOG, row('2026-12-14', '4', { comment: 'looked into' })]))
  same([edited.added, edited.corrected, edited.kept], [0, 0, 5], 'edited in Excel since, and still deleted')
})

test('corrected in Excel: moves here too, by itself, and never touches what was typed in by hand', { skip }, async () => {
  ok(await lead('POST', '/api/performance/errors', { employee_id: id.dana, error_date: '2026-12-05', error_type: 'by hand' }))
  const corrected = body([row('2026-12-02', '1', { username: 'parklx1' }), ...LOG.slice(1)])
  const p = await preview(corrected)
  same([p.added, p.corrected, p.goneCount], [0, 1, 0])
  eq((await boss('POST', AT, { ...corrected, remove: true, expect: { added: 9, corrected: 1, goneCount: 0 } })).status, 409, 'not the numbers that were seen')
  same([(await save(corrected)).corrected, (await saved()).map((e) => e.d)], [1, ['2026-12-03', '2026-12-03', '2026-12-05']])
  eq((await saved('lee')).length, 2)
  const last = ok(await boss('GET', AT)).last
  eq((await boss('DELETE', `${AT}/${(await one('SELECT id FROM error_uploads WHERE team_id = $1 ORDER BY uploaded_at LIMIT 1', [a.teamId])).id}`)).status, 409, 'only the latest')
  same(ok(await boss('DELETE', `${AT}/${last.id}`)), { removed: 1, restored: 1 })
  same((await saved()).map((e) => [e.d, e.n]), [['2026-12-02', '1'], ['2026-12-03', '2'], ['2026-12-03', '2'], ['2026-12-05', null]])
  eq((await saved())[0].job, id.Locus)
})

test('a word changed through the whole log, and nothing ticked: no error twice; Undo puts the old words back', { skip }, async () => {
  const before = await saved()
  const renamed = body(LOG.map((r) => ({ ...r, operation: 'Locus Picking' })), { jobs: { 'locus picking': id.Locus } })
  const p = await preview(renamed)
  same([p.added, p.corrected, p.goneCount, p.kept], [0, 4, 0, 0])
  const r = await save(renamed, false)
  same([r.added, r.corrected, r.removed], [0, 4, 0])
  same([await saved(), (await sql("SELECT DISTINCT log_operation FROM performance_errors WHERE team_id = $1 AND log_key IS NOT NULL", [a.teamId])).map((e) => e.log_operation)], [before, ['Locus Picking']])
  same([(await preview(renamed)).kept, (await rateOf('dana')).errors], [4, 3])
  ok(await boss('DELETE', `${AT}/${r.id}`))
  same([await saved(), (await preview(body(LOG))).kept], [before, 4])
})

test('a wrong year put right moves the error, off a day the log no longer covers; a deleted row goes only if said so', { skip }, async () => {
  const wrong = body([...LOG, row('2025-12-09', '8')], { covers: [{ from: '2025-12-09', to: '2025-12-09' }, DEC] })
  await save(wrong)
  const right = await save(body([...LOG, row('2026-12-09', '8')]), false)
  same([right.added, right.corrected, (await saved()).filter((e) => e.n === '8').map((e) => e.d)], [0, 1, ['2026-12-09']])
  same([(await preview(body(LOG))).goneCount, (await save(body(LOG), false)).removed, (await save(body(LOG))).removed], [1, 0, 1])
})

test('a new file that starts later leaves the old errors alone', { skip }, async () => {
  const p = await preview(body([row('2026-12-20', '9')], { covers: [{ from: '2026-12-20', to: '2026-12-31' }] }))
  same([p.added, p.goneCount], [1, 0])
})

test('an operation answered later gives the saved rows their job', { skip }, async () => {
  const hb = body([...LOG, row('2026-12-08', '7', { operation: 'High Bay' })])
  await save(hb)
  eq((await saved()).find((e) => e.n === '7').job, null)
  eq((await rateOf('dana')).notCounted, 2, 'it, and the one typed by hand')
  const answered = await save({ ...hb, jobs: { locus: id.Locus, 'high bay': id['RT-pick'] } })
  eq(answered.added, 0)
  eq((await saved()).find((e) => e.n === '7').job, id['RT-pick'])
  ok(await boss('DELETE', `${AT}/${answered.id}`))
  eq((await saved()).find((e) => e.n === '7').job, null)
})

test('each change is on the person’s change log', { skip }, async () => {
  const said = (await sql("SELECT summary FROM audit_log WHERE employee_id = $1 AND entity_type = 'performance_error' ORDER BY created_at, id", [id.dana])).map((r) => r.summary)
  eq(said.filter((s) => s === 'Uploaded 3 errors for Dana Rivera from the error log').length, 1)
  assert.ok(said.some((s) => /no longer in the uploaded error log/.test(s)) && said.some((s) => /was undone/.test(s)))
})

test('refused: other teams’ people and jobs, team leads, the kiosk, View only, nonsense', { skip }, async () => {
  const one_ = body([row('2026-12-02', '1')])
  eq((await boss('POST', AT, { ...one_, people: { riverdx2: id.far } })).status, 400)
  eq((await other('POST', AT, { ...one_, preview: true })).status, 400)
  eq((await other('POST', AT, { rows: [], covers: [DEC], people: {}, jobs: { locus: id.Locus }, preview: true })).status, 400)
  eq((await boss('POST', AT, { ...one_, people: {} })).status, 400)
  eq((await boss('POST', AT, { ...one_, covers: [{ from: '2026-12-02', to: '2099-01-01' }] })).status, 400)
  eq((await boss('POST', AT, { ...one_, rows: [row('2026-02-30', '1')] })).status, 400)
  eq((await other('DELETE', `${AT}/${ok(await boss('GET', AT)).last.id}`)).status, 409)
  for (const who of [lead, await as(a.kiosk), await as(a.viewer)]) for (const [m, path] of [['GET', AT], ['POST', AT], ['POST', `${AT}/match`]]) eq((await who(m, path, m === 'POST' ? one_ : undefined)).status, 403)
})
