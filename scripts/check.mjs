/**
 * Everything that can be checked without a person, in one command:  npm run check
 *
 *   0. the documents: no dead links, nothing undocumented (scripts/check-docs.mjs), and the
 *      screens: nothing new made by hand where a shared piece exists (scripts/check-ui.mjs)
 *   1. the stock math and the staffing gaps, against numbers worked out by hand, and the
 *      schedule builder's promises, on made-up days (tests/builder.test.mjs)
 *   2. types: no more errors than there already are
 *   3. the real build
 *   4. on an empty throwaway Postgres (Docker): that the built app refuses to set it up
 *      unasked, then every migration, twice, by starting it twice — then Supplies' rules,
 *      the rest of the app's everyday saves, Site Metrics against numbers worked out by hand,
 *      who can read what, and that a stuck query is stopped
 *   5. in a browser: every screen at eight widths (nothing scrolls sideways, no errors), then
 *      the jobs a mistake would hurt most: Supplies, lost Wi-Fi included, and the Staffing Targets;
 *      then every how-to guide, done as its steps say
 *
 * Touches nothing of yours: its own container and port, its own build folder (not
 * .output), its own data — all removed at the end. Takes two to three minutes. If another one is
 * running on this PC, this waits for it (scripts/take-turns.mjs).
 *   --skip-screens   without step 5 (no browser needed)
 */
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { basename } from 'node:path'
import { takeTurn } from './take-turns.mjs'

// A VS Code terminal says c:, the build insists on C:.
const tidy = (p) => p.replace(/\\/g, '/').replace(/\/$/, '').replace(/^[a-z]:/, (d) => d.toUpperCase())
const ROOT = tidy(fileURLToPath(new URL('..', import.meta.url)))
// Under the real node_modules (it may be a link): the build resolves packages from its folder.
const WORK = `${tidy(realpathSync(`${ROOT}/node_modules`))}/.cache/check-${createHash('sha1').update(ROOT).digest('hex').slice(0, 8)}`
/** The errors vue-tsc already reports. Lower it when you fix some; never raise it. */
const TYPE_ERRORS = 66
const SCREENS = !process.argv.includes('--skip-screens')

const run = (cmd, args, env = {}) => new Promise((resolve) => {
  const p = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, ...env }, shell: process.platform === 'win32' })
  let out = ''
  p.stdout.on('data', (d) => { out += d })
  p.stderr.on('data', (d) => { out += d })
  p.on('close', (code) => resolve({ code, out }))
})
const freePort = () => new Promise((resolve) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)) }) })
const until = async (what, seconds, ok) => {
  for (let i = 0; i < seconds * 2; i++) { if (await ok().catch(() => false)) return; await new Promise((r) => setTimeout(r, 500)) }
  throw new Error(`${what} didn't start in ${seconds} s`)
}
await takeTurn(basename(ROOT))
const started = Date.now()
let failures = 0
let log = '' // what the app printed
const report = (name, ok, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${Math.round((Date.now() - started) / 1000)} s)${detail ? `\n${detail.trim().replace(/^/gm, '      ')}` : ''}`)
}
/** What failed, with the app's own words for it: they come on the line after "error: |-". */
const tests = (out) => out.split('\n').filter((l, i, all) => /^not ok|^\s+(error|expected|actual):|^# (pass|fail)/.test(l) || /^\s+error: \|-/.test(all[i - 1] ?? '')).map((l) => l.slice(0, 300)).join('\n')

const container = `ops-check-${process.pid}`
let app = null
let docker = null
const stopApp = () => new Promise((resolve) => {
  if (!app || app.exitCode !== null || app.signalCode) return resolve()
  app.on('exit', resolve)
  app.kill()
})
const cleanUp = async () => {
  await stopApp()
  await docker // still pulling the image: wait, or its container outlives us
  try { execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' }) } catch { /* never started */ }
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await cleanUp(); process.exit(130) })

try {
  // The generated types; a fresh clone hasn't got them, and without them nothing would be checked.
  if (!existsSync(`${ROOT}/.nuxt/tsconfig.app.json`)) await run('npx', ['nuxi', 'prepare'])
  // 1-3 don't depend on each other.
  mkdirSync(`${WORK}/layer`, { recursive: true })
  writeFileSync(`${WORK}/layer/nuxt.config.ts`, `export default defineNuxtConfig({ buildDir: '${WORK}/.nuxt', nitro: { output: { dir: '${WORK}/.output' } } })\n`)
  const vueTsc = (config) => run('npx', ['--yes', '-p', 'typescript@5.9', '-p', 'vue-tsc@3', 'vue-tsc', '--noEmit', '-p', `.nuxt/${config}`])
  docker = run('docker', ['run', '-d', '--name', container, '-e', 'POSTGRES_PASSWORD=postgres', '-e', 'POSTGRES_DB=scheduling', '-p', '127.0.0.1::5432', '--tmpfs', '/var/lib/postgresql/data', 'postgres:16-alpine',
    // Thrown away in a minute: in memory, and no waiting for a disk.
    '-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off'])
  const [documents, pieces, math, appTypes, serverTypes, build] = await Promise.all([
    run('node', ['scripts/check-docs.mjs']),
    run('node', ['scripts/check-ui.mjs']),
    run('node', ['--test', 'tests/supply-math.test.mjs', 'tests/csv.test.mjs', 'tests/site-teams.test.mjs', 'tests/headcount.test.mjs', 'tests/job-coverage.test.mjs', 'tests/short-times.test.mjs', 'tests/staffing-gaps.test.mjs', 'tests/builder.test.mjs', 'tests/take-turns.test.mjs', 'tests/error-log.test.mjs', 'tests/board.test.mjs', 'tests/how-to.test.mjs']),
    vueTsc('tsconfig.app.json'), vueTsc('tsconfig.server.json'),
    run('npx', ['nuxi', 'build', '--extends', `${WORK}/layer`]),
  ])
  report('documents', documents.code === 0, documents.out)
  report('screens made from the shared pieces', pieces.code === 0, pieces.out)
  report('stock math, the site menu, headcount, people by job, staffing gaps, downloads, the error log, the display board, the how-to guides and the schedule builder', math.code === 0, tests(math.out))
  const errors = [appTypes, serverTypes].map((t) => (t.out.match(/error TS/g) ?? []).length)
  const total = errors[0] + errors[1]
  report(`types: ${total} errors, ${TYPE_ERRORS} allowed`, total > 0 ? total <= TYPE_ERRORS : appTypes.code === 0 && serverTypes.code === 0, total < TYPE_ERRORS && total > 0 ? `${TYPE_ERRORS - total} fewer: lower TYPE_ERRORS in scripts/check.mjs` : '')
  report('build', build.code === 0, build.code ? build.out.slice(-1500) : '')
  if (build.code) throw new Error('nothing to run without a build')

  const up = await docker
  if (up.code) throw new Error(`Docker: ${up.out.trim()}`)
  const dbPort = execFileSync('docker', ['port', container, '5432']).toString().match(/:(\d+)/)[1]
  const DB = `postgresql://postgres:postgres@127.0.0.1:${dbPort}/scheduling`
  await until('Postgres', 60, async () => !(await run('docker', ['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'])).code)
  const port = await freePort()
  const url = `http://localhost:${port}`
  const NEW_INSTALL = { BOOTSTRAP_ALLOW_INIT: 'true', ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'check-admin-pass' }
  const spawnApp = (env) => {
    app = spawn(process.execPath, [`${WORK}/.output/server/index.mjs`], { cwd: ROOT, env: { ...process.env, PORT: String(port), DATABASE_URL: DB, DATABASE_SSL: 'false', JWT_SECRET: 'check-only-secret-at-least-32-characters', ...env } })
    app.stdout.on('data', (d) => { log += d })
    app.stderr.on('data', (d) => { log += d })
  }
  /** Started on the empty database without being told it's new, it must stop by itself and write nothing. */
  const refuses = async (env, why) => {
    log = ''
    spawnApp(env)
    const code = await Promise.race([new Promise((r) => app.on('exit', r)), new Promise((r) => setTimeout(() => r('still running'), 20_000))])
    const tables = (await run('docker', ['exec', container, 'psql', '-U', 'postgres', '-d', 'scheduling', '-Atc', '"SELECT count(*) FROM information_schema.tables WHERE table_schema = \'public\'"'])).out.trim()
    report(`an empty database: ${why}`, code === 1 && tables === '0', code === 1 && tables === '0' ? '' : `exit ${code}, ${tables} tables\n${log.slice(-800)}`)
    await stopApp()
  }
  await refuses({ BOOTSTRAP_ALLOW_INIT: '', ADMIN_EMAIL: '', ADMIN_PASSWORD: '' }, 'refused')
  await refuses({ ...NEW_INSTALL, ADMIN_PASSWORD: 'admin123' }, 'refused with the well-known password')
  log = ''
  const startApp = async (env = {}) => {
    spawnApp(env)
    await until('The app', 180, async () => (await fetch(`${url}/api/health`)).ok)
  }
  await startApp(NEW_INSTALL)
  await stopApp()
  await startApp()
  report('every migration, twice, from nothing', !/✗|FAILED/.test(log), /✗|FAILED/.test(log) ? log.slice(-1500) : '')

  const seeded = await Promise.all([
    run('node', ['scripts/seed-supplies-mock.mjs', '--db', DB]),
    run('node', ['scripts/seed-metrics-mock.mjs', '--db', DB]),
    run('node', ['scripts/seed-test-data.js'], { DATABASE_URL: DB, DATABASE_SSL: 'false' }),
  ])
  if (seeded.some((s) => s.code)) report('mock data', false, seeded.map((s) => s.out).join('\n').slice(-1500))
  // Site Metrics needs the team to be in a site, which only a Super Admin decides.
  await run('docker', ['exec', container, 'psql', '-U', 'postgres', '-d', 'scheduling', '-c', '"WITH s AS (INSERT INTO sites (name) VALUES (\'Demo site\') RETURNING id) UPDATE teams SET site_id = s.id FROM s WHERE site_id IS NULL"'])
  // An engineer who can only look at the schedule and the outlook of the team with people in it.
  await run('docker', ['exec', container, 'psql', '-U', 'postgres', '-d', 'scheduling', '-c', '"WITH u AS (INSERT INTO user_profiles (username, email, password_hash, full_name, team_id, is_active, is_viewer) SELECT \'engineer\', \'engineer@mock.dc.example.com\', v.password_hash, \'Alex Kim\', t.id, true, true FROM user_profiles v, teams t WHERE v.email = \'viewer@mock.dc.example.com\' AND t.name = \'Default Team\' RETURNING id, team_id) INSERT INTO user_view_access (user_id, team_id, page) SELECT u.id, u.team_id, p FROM u, unnest(ARRAY[\'schedule\', \'staffing_outlook\']) p"'])
  const env = { CHECK_URL: url, CHECK_DB: DB }
  const [supplies, saves, metrics, attendance, access, viewOnly, outlook, overLimits, errorUpload, overview, limit] = await Promise.all(['supplies', 'saves', 'site-metrics', 'attendance', 'access', 'view-only', 'staffing-outlook', 'over-limits', 'error-upload', 'employee-overview', 'db-limit'].map((t) => run('node', ['--test', `tests/${t}.test.mjs`], env)))
  report("Supplies' rules", supplies.code === 0, tests(supplies.out))
  report('everyday saves', saves.code === 0, tests(saves.out))
  report('Site Metrics, by hand', metrics.code === 0, tests(metrics.out))
  report('attendance, and two leads saving one day', attendance.code === 0, tests(attendance.out))
  report('who can read what', access.code === 0, tests(access.out))
  report('view only: only what was ticked, and nothing saved', viewOnly.code === 0, tests(viewOnly.out))
  report('the Staffing Outlook: gaps, shift changes, holidays', outlook.code === 0, tests(outlook.out))
  report('going over the time-off limits', overLimits.code === 0, tests(overLimits.out))
  report('uploading the error log: saved, again, corrected, undone', errorUpload.code === 0, tests(errorUpload.out))
  report('the Employee Overview: hidden notes, and attendance day by day', overview.code === 0, tests(overview.out))
  report('a stuck query is stopped', limit.code === 0, tests(limit.out))
  if (SCREENS) {
    // A schedule for today, so the Schedule page is looked at with jobs on it: everyone on a job they know, around lunch.
    await run('docker', ['exec', container, 'psql', '-U', 'postgres', '-d', 'scheduling', '-c', '"INSERT INTO schedule_assignments (employee_id, job_function_id, shift_id, team_id, schedule_date, start_time, end_time) SELECT e.id, (SELECT job_function_id FROM employee_training tr WHERE tr.employee_id = e.id ORDER BY md5(tr.id::text) LIMIT 1), s.id, e.team_id, (now() AT TIME ZONE \'UTC\')::date, h.a, h.b FROM employees e JOIN teams t ON t.id = e.team_id JOIN shifts s ON s.id = e.shift_id CROSS JOIN LATERAL (VALUES (s.start_time, s.lunch_start), (s.lunch_end, s.end_time)) h(a, b) WHERE t.name = \'Default Team\' AND h.b > h.a AND EXISTS (SELECT 1 FROM employee_training tr WHERE tr.employee_id = e.id)"'])
    // Without targets there is no build, so no preview to look at.
    await run('docker', ['exec', container, 'psql', '-U', 'postgres', '-d', 'scheduling', '-c', '"INSERT INTO staffing_targets (job_function_id, hour_start, headcount, team_id) SELECT j.id, make_time(h, 0, 0), 2, j.team_id FROM job_functions j JOIN teams t ON t.id = j.team_id, generate_series(8, 15) h WHERE t.name = \'Default Team\' AND j.name !~ \'^Meter [0-9]+$\' ON CONFLICT DO NOTHING"'])
    const screens = await run('node', ['scripts/check-screens.mjs', '--base', url, '--password', NEW_INSTALL.ADMIN_PASSWORD])
    report('every screen, eight widths', screens.code === 0, screens.out)
    // After, not beside: it changes the data the screens show.
    const flows = await run('node', ['scripts/check-flows.mjs', '--base', url, '--password', NEW_INSTALL.ADMIN_PASSWORD])
    report('counting, ordering, the new Schedule page, targets and required assignments in a browser', flows.code === 0, flows.code ? flows.out : '')
    // Last: it fills the mock site its own way, and the guides really save what they show.
    const demo = await run('node', ['scripts/seed-demo.mjs', '--db', DB])
    const guides = demo.code ? demo : await run('node', ['scripts/guide-pictures.mjs', '--check', '--base', url, '--db', DB])
    report('every how-to guide, done as it says, on a computer and a phone', guides.code === 0, guides.code ? guides.out : '')
  }
} catch (e) {
  report('check', false, `${e.message}\n${log.slice(-1500)}`)
} finally {
  await cleanUp()
}
console.log(failures ? `\n${failures} failed.` : '\nAll passed.')
process.exit(failures ? 1 : 0)
