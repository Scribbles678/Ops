/**
 * Every address that reads, asked by everyone: nobody signed out gets data, nothing falls
 * over (a 500), and the Supplies Coordinator and the kiosk stay inside their walls. New
 * routes are found by their files, so one added without a gate fails here. View only accounts
 * have their own file (view-only.test.mjs). `npm run check`.
 */
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { ready, db, one, as, makeSite, routes } from './helpers.mjs'
import { aPrivateDay, DAY, DAY_READS, PRIVATE } from './private-day.mjs'

const paths = routes.filter((r) => r.method === 'GET').map((r) => r.path)

/** Meant to answer without signing in. */
const PUBLIC = ['/api/health', '/api/auth/me', '/api/auth/reset-options']
/** What a Supplies Coordinator's account is for, and the name of the team it belongs to. */
const COORDINATOR = /^\/api\/(suppl|auth\/|health|teams$)/

const skip = ready ? false : 'needs a running app: npm run check'
const people = {}
let site
before(async () => {
  if (!ready) return
  await db.connect()
  site = await makeSite('Access DC', ['super', 'manager', 'supervisor', 'lead', 'coordinator', 'kiosk'])
  for (const role of ['super', 'manager', 'supervisor', 'lead', 'coordinator', 'kiosk']) people[role] = await as(site[role])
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

test('the wall kiosk gets names and times, never UPIs, notes or dates', { skip }, async () => {
  const made = await aPrivateDay(site.teamId)
  for (const p of DAY_READS) {
    const { status, body } = await people.kiosk('GET', p)
    assert.equal(status, 200, p)
    assert.ok(body.length, `${p} is empty, so nothing was checked`)
    const text = JSON.stringify(body)
    for (const secret of PRIVATE) assert.ok(!text.includes(secret), `${p} sent ${secret}`)
    assert.ok(!/"upi"|"notes"|protected_sick/.test(text), p)
  }
  // What the board and its request form need is still there.
  const person = (await people.kiosk('GET', '/api/employees')).body.find((e) => e.id === made.who)
  assert.deepEqual([person.last_name, person.shift_id, person.is_contractor], ['Secretkeeper', made.shift, true])
  assert.equal((await people.kiosk('GET', `/api/shift-swaps/${DAY}`)).body[0].swapped_shift_id, made.late)
  // A Team Lead still sees the note.
  assert.ok(JSON.stringify((await people.lead('GET', `/api/pto/${DAY}`)).body).includes(PRIVATE[1]))
})

test('who may make someone what: supervisors up to Team Lead, Site Managers supervisors too, on their own team', { skip }, async () => {
  const other = await makeSite('Next door DC', ['lead'])
  const may = {
    supervisor: ['team_lead', 'supplies_coordinator', 'viewer', 'kiosk'],
    manager: ['supervisor', 'team_lead', 'supplies_coordinator', 'viewer', 'kiosk'],
    super: ['super_admin', 'site_manager', 'supervisor', 'team_lead', 'supplies_coordinator', 'viewer', 'kiosk'],
    lead: [], coordinator: [], kiosk: [],
  }
  const person = (who, role, team_id) => ({ email: `${role}.by.${who}@accessdc.check`, password: 'testpass123', team_id, role, view_access: role === 'viewer' ? [{ team_id, pages: ['schedule'] }] : undefined })
  const made = {}
  for (const [who, roles] of Object.entries(may)) {
    for (const role of may.super) {
      const { status, body } = await people[who]('POST', '/api/admin/users/create', person(who, role, site.teamId))
      assert.equal(status, roles.includes(role) ? 200 : 403, `${who} making a ${role}: ${JSON.stringify(body)}`)
      if (status === 200) made[`${who} ${role}`] = body.user.id
    }
  }
  for (const who of ['supervisor', 'manager']) assert.equal((await people[who]('POST', '/api/admin/users/create', person(who, 'kiosk', other.teamId))).status, 403)

  // Nor by changing the role afterwards, in either direction.
  const put = (who, id, body) => people[who]('PUT', `/api/admin/users/${id}`, body)
  const lead = made['supervisor team_lead'], supervisor = made['manager supervisor']
  const no = await put('supervisor', lead, { role: 'supervisor' })
  assert.equal(no.status, 403)
  assert.match(no.body.message, /Only a Site Manager or Super Admin can make someone a Supervisor/)
  assert.equal((await put('supervisor', supervisor, { role: 'team_lead' })).status, 403)
  assert.equal((await put('manager', lead, { role: 'site_manager' })).status, 403)
  assert.equal((await one('SELECT is_admin FROM user_profiles WHERE id = $1', [lead])).is_admin, false)
  // What they could do before still works: a name on a supervisor's account, a lead's role.
  assert.equal((await put('supervisor', supervisor, { full_name: 'Sam Backup', role: 'supervisor' })).status, 200)
  assert.equal((await put('supervisor', lead, { role: 'kiosk' })).status, 200)
  assert.equal((await put('manager', lead, { role: 'supervisor' })).status, 200)
  assert.equal((await put('manager', lead, { role: 'team_lead' })).status, 200)
})
