/**
 * Keeps the documents in step with the code, whoever writes it — a person or any agent.
 *
 *   node scripts/check-docs.mjs                  part of `npm run check`: links that go nowhere,
 *                                                migrations, pages and gates no document names, and
 *                                                which documents your open changes still need
 *   node scripts/check-docs.mjs --commit <file>  run by git before each commit (.githooks/commit-msg):
 *                                                refuses code whose document isn't in the same commit
 *
 * Nothing to write down? Say so in the commit message, on a line of its own:
 *   Docs: none needed, only a spelling fix
 *
 * Turned on once per clone:  git config core.hooksPath .githooks
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(join(ROOT, path), 'utf8')
const git = (...args) => { try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return '' } }

/**
 * Which document covers which code. A file belongs to the first area it matches; any one of
 * the area's documents will do. A new part of the app gets a line here and a document.
 */
const AREAS = [
  ['the database', /^sql-schema\//, ['docs/CONTEXT.md']],
  ['roles and access', /^(utils\/role|middleware\/|server\/middleware\/auth|server\/utils\/(authorize|team(Membership|Ownership)|boardView|jwt|password)|server\/api\/(auth|admin|teams|sites)\/|components\/(users\/|account\/|SideMenu|SignInCard|SessionEnded)|composables\/useAuth|pages\/(login|settings|account|users|reset-password))/, ['docs/ROLES.md', 'docs/CONTEXT.md']],
  ['the how-to guides', /how-?to|guide-pictures/i, ['docs/HOW-TO-GUIDES.md']],
  ['Supplies', /suppl(y|ies)|purchase-requests/i, ['docs/SUPPLIES.md']],
  ['the schedule builder', /scheduleEngine|useScheduleBuilder|useBuildInputs|schedule\/tomorrow|create-schedule|shortTimes|short-times|requiredAssignments|sim-builder|(preferred-assignments|staffing-targets)/, ['docs/SCHEDULE-BUILDER.md']],
  ['Site Metrics', /site-?metrics|separations/i, ['docs/SITE-METRICS.md']],
  ['the Staffing Outlook', /staffing-?(outlook|gaps)|trainingMatrix|closedDays/i, ['docs/STAFFING-OUTLOOK.md']],
  ['the Schedule page', /^(pages\/schedule\/\[date\]|components\/(schedule|print)\/|server\/api\/(attendance|schedule)\/|(server\/)?utils\/(attendance|dayHeadcount|jobCoverage|paidHours|scheduleSaves)|composables\/useAttendance)/, ['docs/SCHEDULE-PAGE.md']],
  ['the error log', /error-?(log|rate|upload)|UploadErrors|performance\/(errors|uploads)/i, ['docs/ERROR-LOG.md']],
  ['time off, requests and the Employee Overview', /pto|leave|timeOff|request|attendance|performance|employee-overview|components\/employee|overview|blocked-?dates|team-settings/i, ['docs/PTO-AND-REQUESTS.md']],
  ['the shared screen pieces', /^(components\/ui\/|assets\/)/, ['docs/UI-STANDARD.md', 'docs/UI-CLEANUP.md']],
  ['the checks', /^(tests|scripts|\.githooks)\//, ['docs/TESTING.md']],
  ['deployment', /^(deploy\/|Dockerfile|docker-compose|\.env\.example|server\/plugins\/|server\/utils\/(db|startup))/, ['docs/RANCHER-DEPLOYMENT.md', 'docs/CONTEXT.md']],
  ['the app', /^(app\.vue|pages|components|composables|plugins|server|utils|types)\b/, ['any file in docs/']],
]
/** [{ area, docs, files }] for changed code whose document isn't among the changes. */
const missingDocs = (changed) => {
  const docs = changed.filter((f) => /^(docs\/.*|README|CLAUDE)\.md$/.test(f))
  const out = new Map()
  for (const file of changed) {
    const hit = AREAS.find(([, match]) => match.test(file))
    if (!hit || file.endsWith('.md')) continue
    const [area, , wanted] = hit
    if (wanted.some((d) => docs.includes(d)) || (wanted[0].startsWith('any') && docs.length)) continue
    if (!out.has(area)) out.set(area, { area, docs: wanted, files: [] })
    out.get(area).files.push(file)
  }
  return [...out.values()]
}
const tell = ({ area, docs, files }) => `  ${area}: update ${docs.join(' or ')}\n    for ${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}`
/** "Docs: none needed, …" with a reason, not just the word. */
const REASON = /^docs:\s*\S.{7,}/im

// ---- Before a commit --------------------------------------------------------------------------
if (process.argv[2] === '--commit') {
  // A merge brings commits that were each checked when they were made.
  if (existsSync(git('rev-parse', '--git-path', 'MERGE_HEAD') || ' ')) process.exit(0)
  const missing = missingDocs(git('diff', '--cached', '--name-only').split('\n').filter(Boolean))
  const message = readFileSync(process.argv[3], 'utf8').replace(/^#.*$/gm, '')
  if (!missing.length || REASON.test(message)) process.exit(0)
  console.error(`Not committed: this changes code, and the document that describes it isn't in the commit.\n${missing.map(tell).join('\n')}\n
Say there what is now true (not what you did), add it, and commit again. If nothing a
document says has changed, put the reason in the commit message on its own line:
  Docs: none needed, <why>`)
  process.exit(1)
}

// ---- Part of npm run check ----------------------------------------------------------------------
const problems = []
const documents = ['README.md', 'CLAUDE.md', ...readdirSync(join(ROOT, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`)]
const all = documents.map(read).join('\n')

for (const doc of documents) {
  for (const [, to] of read(doc).matchAll(/\]\((?!https?:|mailto:|#)([^)\s#]+)[^)]*\)/g)) {
    if (!existsSync(join(ROOT, dirname(doc), decodeURI(to)))) problems.push(`${doc} links to ${to}, which isn't there`)
  }
}
const ledger = read('docs/CONTEXT.md')
for (const f of readdirSync(join(ROOT, 'sql-schema/migrations')).filter((f) => f.endsWith('.sql'))) {
  if (!ledger.includes(f.replace('.sql', ''))) problems.push(`docs/CONTEXT.md doesn't list migration ${f}`)
}
const files = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : [`${dir}/${f.name}`]))
for (const page of files('pages')) if (!all.includes(page) && !all.includes(page.replace('pages/', ''))) problems.push(`no document mentions ${page}`)
const roles = read('docs/ROLES.md')
for (const [, gate] of read('server/utils/authorize.ts').matchAll(/export function (require\w+)/g)) if (!roles.includes(gate)) problems.push(`docs/ROLES.md doesn't say who passes ${gate}`)
for (const [, label] of read('utils/roles.ts').split('export const ROLES')[1].split('\n]')[0].matchAll(/label: '([^']+)'/g)) if (!roles.includes(label)) problems.push(`docs/ROLES.md doesn't describe the role ${label}`)

console.log(problems.length ? problems.map((p) => `  ${p}`).join('\n') : '  Every link works; every migration, page, gate and role is written down.')
// Only said, not failed: the commit is where it's stopped, and these may be another session's.
const open = missingDocs(git('status', '--porcelain', '-uall').split('\n').filter(Boolean).map((l) => l.slice(3).replace(/"/g, '').split(' -> ').pop()))
if (open.length) console.log(`  Before you commit, these changes still need their document:\n${open.map((m) => `  ${tell(m)}`).join('\n')}`)
if (git('config', 'core.hooksPath') !== '.githooks') console.log('  Commits here aren\'t checked for documents yet. Turn it on:  git config core.hooksPath .githooks')
process.exit(problems.length ? 1 : 0)
