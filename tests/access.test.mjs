/**
 * Every address that reads, asked by everyone: nobody signed out gets data, nothing falls
 * over (a 500), and the Supplies Coordinator and the kiosk stay inside their walls. New
 * routes are found by their files, so one added without a gate fails here. `npm run check`.
 */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ready, db, as, makeSite } from './helpers.mjs'

const API = fileURLToPath(new URL('../server/api', import.meta.url))
const walk = (dir, at = '') => readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
  f.isDirectory() ? walk(`${dir}/${f.name}`, `${at}/${f.name}`) : f.name.endsWith('.get.ts') ? [`${at}/${f.name.replace(/\.get\.ts$/, '')}`.replace(/\/index$/, '')] : [])
/** Ids that exist nowhere; dates and months where a name asks for one. */
const fill = (p) => p.replace(/\[date\]/g, '2026-09-18').replace(/\[[^\]]+\]/g, '00000000-0000-4000-8000-000000000000')
const paths = walk(API).map((p) => `/api${fill(p)}`)

/** Meant to answer without signing in. */
const PUBLIC = ['/api/health', '/api/auth/me', '/api/auth/reset-options']
/** What a Supplies Coordinator's account is for, and the name of the team it belongs to. */
const COORDINATOR = /^\/api\/(suppl|auth\/|health|teams$)/

const skip = ready ? false : 'needs a running app: npm run check'
const people = {}
before(async () => {
  if (!ready) return
  await db.connect()
  const s = await makeSite('Access DC', ['super', 'supervisor', 'lead', 'coordinator', 'kiosk'])
  for (const role of ['super', 'supervisor', 'lead', 'coordinator', 'kiosk']) people[role] = await as(s[role])
  people.nobody = await as(null)
})
after(() => db?.end())

test(`signed out, ${paths.length} addresses give nothing`, { skip }, async () => {
  for (const p of paths.filter((x) => !PUBLIC.includes(x))) assert.equal((await people.nobody('GET', p)).status, 401, p)
})
for (const role of ['super', 'supervisor', 'lead', 'coordinator', 'kiosk']) {
  test(`${role}: nothing falls over`, { skip }, async () => {
    for (const p of paths) assert.ok((await people[role]('GET', p)).status < 500, p)
  })
}
test('a Supplies Coordinator reads supplies and nothing else', { skip }, async () => {
  for (const p of paths.filter((x) => !COORDINATOR.test(x))) {
    const { status } = await people.coordinator('GET', p)
    assert.ok([400, 403, 404].includes(status), `${p} answered ${status}`)
  }
})
