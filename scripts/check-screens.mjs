/**
 * Opens every screen, and the windows people use most, at eight widths and fails when
 * anything scrolls sideways — the page or a box inside it — or the browser logs an error.
 * docs/UI-STANDARD.md, rule 1. Run by `npm run check`; on its own against a running app:
 *
 *   node scripts/check-screens.mjs --base http://localhost:3005 [--only orders] [--shots <folder>]
 *
 * Needs the mock sites (npm run seed:supplies, npm run seed:metrics) and playwright-core, which is
 * deliberately not in package.json:  npm i --no-save playwright-core
 */
import { existsSync, mkdirSync } from 'node:fs'
import { freemem } from 'node:os'

const argv = process.argv.slice(2)
const flag = (n, d = null) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d }
const BASE = flag('base', 'http://localhost:3000')
const ONLY = flag('only') && new RegExp(flag('only'))
const SHOTS = flag('shots')
const WIDTHS = [1440, 1280, 1024, 768, 430, 390, 360, 320]
/** Screens open together: as many as the free memory takes. On a starved computer they time out, which looks like a broken page. */
const AT_ONCE = Math.max(2, Math.min(8, Math.floor(freemem() / 400e6)))
const LOAD_MS = 60_000

const { chromium } = await import('playwright-core').catch(() => {
  console.error('playwright-core is not installed. Run:\n  npm i --no-save playwright-core'); process.exit(1)
})
const executablePath = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => existsSync(p))
if (!executablePath) { console.error('No Edge or Chrome found.'); process.exit(1) }
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

const PEOPLE = {
  supervisor: ['supervisor@mock.dc.example.com', 'testpass123'],
  coordinator: ['supplies@mock.dc.example.com', 'testpass123'],
  lead: ['lead@mock.dc.example.com', 'testpass123'],
  manager: ['manager@lakeside.mock.example.com', 'testpass123'],
  viewer: ['viewer@mock.dc.example.com', 'testpass123'],
  // Made by scripts/check.mjs on the team with people in it; a dev database hasn't got them.
  engineer: ['engineer@mock.dc.example.com', 'testpass123'],
  admin: [flag('email', 'admin@example.com'), flag('password', 'admin123')],
}
const press = (name) => (p) => p.getByRole('button', { name }).locator('visible=true').first().click({ timeout: 5000 })
/** A vendor on the count: the counted ones are folded away. */
const vendor = (name) => async (p) => {
  if (!(await p.getByRole('button', { name }).count())) await press(/^Show the vendors counted/)(p)
  await press(name)(p)
}
/** The side menu: a button where there's a finger, else the mouse opens it. */
const openMenu = async (p) => {
  const button = p.getByRole('button', { name: 'Open the menu' }).locator('visible=true').first()
  if (await button.count()) await button.click()
  else await p.mouse.move(30, 400)
  await p.waitForTimeout(500)
}
/** The menu kept open beside the page, which then has the least room for its width. */
const pinned = async (p) => { await p.evaluate(() => localStorage.setItem('menu-pinned', '1')); await p.reload({ waitUntil: 'networkidle' }) }
/** Home's backgrounds, from your name at the foot of the menu. */
const homeChoices = async (p) => {
  await openMenu(p)
  await p.locator('aside[aria-label="Menu"] > div:last-child > button:last-child').click({ timeout: 5000 })
  await press(/^Background$/)(p)
  await p.getByRole('region', { name: 'Background' }).waitFor({ timeout: 5000 })
}
/** Home with a background chosen earlier. */
const homeLook = (scene, color) => async (p) => {
  // Put in the answer, not on the account: other screens are open as the same person.
  await p.route('**/api/auth/me', async (route) => { const r = await route.fetch(), json = await r.json(); json.user.home_look = { scene, color, paused: false }; await route.fulfill({ response: r, json }) })
  await p.reload({ waitUntil: 'networkidle' })
  await p.locator('.home-stage').waitFor({ state: 'attached', timeout: 5000 })
}
/** By job on the Schedule page: the first job in the table. */
const oneJob = (p) => p.locator('.panel button.link').first().click({ timeout: 5000 })
/** Today as the browser has it: attendance is only for that day. */
const TODAY = new Date().toLocaleDateString('en-CA')
const DATE = flag('date', new Date().toISOString().slice(0, 10))

/** On a phone the page's buttons are in its Menu. */
const uploadErrors = async (p) => { const menu = p.getByRole('button', { name: 'Menu', exact: true }); if (await menu.isVisible()) await menu.click(); await press(/^Upload errors$/)(p) }
/** A made-up error log, as far as the check before saving: questions, a removal and all. */
const errorLog = async (p) => {
  const people = await (await p.request.get(`${BASE}/api/employees`)).json()
  const user = (e) => `${e.last_name.slice(0, 5)}${e.first_name[0]}x1`.toLowerCase()
  const [a, b] = people
  await uploadErrors(p)
  await p.locator('input[type=file]').setInputFiles({ name: 'log.csv', mimeType: 'text/csv', buffer: Buffer.from(`Name,Username,Date,Error Type,Operation\n${a.first_name} ${a.last_name},${user(a)},12/28/2026,Quantity Short,A job with quite a long name\n,${user(b)},12/29/2026,Other,\nSome Body,bodysx1,12/29/2026,Other,\n`) })
  await p.getByText('Check before saving').waitFor()
  await p.getByText('Who was matched to whom').click()
}
/** Somebody's overview with an error rate, ten weeks of attendance and hidden notes on it, whatever the mock site holds. */
const fullOverview = (then) => async (p) => {
  const job = (job, hours, errors, rate, teamRate, verdict) => ({ jobId: job, job, hours, errors, rate, teamRate, verdict })
  await p.route(/\/api\/employees\/[^/]+\/overview/, async (route) => {
    const json = await (await route.fetch()).json()
    json.performance.rate = {
      hours: 388, errors: 17, rate: 4.4, teamRate: 3.3, through: '2026-12-31', notCounted: 2, months: [{ month: '2026-10', rate: 6.1 }, { month: '2026-11', rate: 4.7 }, { month: '2026-12', rate: 2.3 }],
      jobs: [job('Locus', 280, 14, 5, 3.4, 'more'), job('Picking in the high bay', 96, 2, 2.1, 2.9, 'same'), job('RT-pick', 12, 1, null, null, null)],
    }
    json.performance.errors = [1, 2, 3, 4].map((id) => ({ id: String(id), error_date: `2026-12-0${id}`, error_count: 1, error_type: 'Quantity Short', notes: 'Not found in the correct HU x2', job_function_name: 'Locus', delivery_number: '8040000001' }))
    const standUp = (date, minutes) => ({ id: date, date, shift: '12pm', notHereAt: `${date}T18:00:00Z`, hereAt: minutes && `${date}T18:${String(minutes).padStart(2, '0')}:00Z`, by: 'Alexandria Montgomery', partOff: false, meaning: minutes ? { kind: 'late', minutes, overGrace: minutes > 5 } : { kind: 'not_here' } })
    const entries = [standUp('2026-12-28', 9), standUp('2026-12-18', 0), standUp('2026-12-14', 22), standUp('2026-12-07', 3), standUp('2026-11-30', 7)]
    const states = ['on_time', 'late', 'not_here', 'call_in', 'off', 'leave', 'closed', 'not_taken', 'on_time']
    // A team open on weekends too: seven columns are the tightest.
    const days = Array.from({ length: 70 }, (_, i) => ({ date: new Date(Date.UTC(2026, 11, 31 - i)).toISOString().slice(0, 10), state: states[i % 9], minutes: 22 }))
    json.standUps = { onTime: 45, late: 4, overGrace: 3, notHere: 1, entries, team: { onTime: 900, late: 50, overGrace: 30, notHere: 20 }, days, toLookAt: entries.slice(0, 2) }
    json.attendancePoints = { total: 1.5, entries: [{ id: 'a', point_date: '2026-12-14', points: 0.5, notes: 'Said the bus was late again', logged_by: 'Alexandria Montgomery' }, { id: 'b', point_date: '2026-12-02', points: 1, notes: null, logged_by: null }] }
    const note = (id, category, body, supervisors_only) => ({ id, note_date: '2026-12-15', category, body, supervisors_only, tag: null, created_at: '1', updated_at: '1', author: 'Alexandria Montgomery' })
    json.performance.notes = [note('1', 'concern', 'Talked about start times. Next step is a written warning.', true), note('2', 'positive', 'Helped train the new starter without being asked. '.repeat(4), false), note('3', 'coaching', 'Second talk.', true)]
    json.performance.hiddenNotes = 2
    await route.fulfill({ json })
  })
  await p.getByRole('combobox', { name: 'Find a person' }).click()
  await p.getByRole('option').first().click()
  await p.getByRole('navigation', { name: 'Employee Overview sections' }).waitFor()
  await then?.(p)
}

/** The display board with a day on it, whatever day it is: time away, people with no job yet, long names. */
const fullBoard = async (p) => {
  const jobs = [['Pick', '#FFFF00'], ['Conveyor', '#45689A'], ['Returns processing', '#2BFAE9'], ['EM9', '#10B981'], ['startup', '#CC00CC']]
  const employees = [['Alexandria', 'Montgomery-Fitzgerald'], ['Bo', 'Li'], ['Cy', 'Smith'], ['Di', 'Young'], ['Ed', 'Zimmerman']].map(([first_name, last_name], i) => ({ id: `e${i}`, first_name, last_name, shift_id: i < 3 ? 's7' : 's12' }))
  const assignments = employees.slice(0, 4).flatMap((e, i) => jobs.map(([name, color_code], j) => ({ id: `${i}${j}`, employee_id: e.id, job_function_id: name, job_function: { name, color_code }, start_time: `${String(7 + j * 2).padStart(2, '0')}:00:00`, end_time: `${String(8 + j * 2).padStart(2, '0')}:45:00` })))
  const pto = [{ employee_id: 'e0', pto_type: 'leave_early', start_time: '14:30:00', end_time: null }, { employee_id: 'e1', pto_type: 'arrive_late', start_time: '00:00:00', end_time: '09:30:00' }]
  const shifts = [{ id: 's7', name: '7AM', start_time: '07:00:00' }, { id: 's12', name: '12pm', start_time: '12:00:00' }]
  await p.route((url) => /^\/api\/(employees|shifts|schedule|pto|shift-swaps)(\/|$)/.test(url.pathname), (route) => route.fulfill({ json: { employees, shifts, schedule: assignments, pto }[new URL(route.request().url()).pathname.split('/')[2]] ?? [] }))
  await p.reload({ waitUntil: 'networkidle' })
  await p.locator('[data-person]').first().waitFor({ timeout: 5000 })
}

/** [name, who, address, what to press]. */
const SCREENS = [
  ['supplies overview', 'supervisor', '/supplies'],
  ['supplies count', 'coordinator', '/supplies?tab=count'],
  ['supplies count, a vendor', 'coordinator', '/supplies?tab=count', vendor(/Midwest Packaging/)],
  ['supplies count, a past one', 'coordinator', '/supplies?tab=count', async (p) => { await press('Past counts')(p); await press(/^Open the count/)(p) }],
  ['supplies to order', 'coordinator', '/supplies?tab=orders&view=to-order'],
  ['supplies place an order', 'coordinator', '/supplies?tab=orders&view=to-order', press(/^Order placed$/)],
  ['supplies on the way', 'coordinator', '/supplies?tab=orders&view=on-the-way'],
  ['supplies an order', 'coordinator', '/supplies?tab=orders&view=on-the-way', (p) => p.locator('table button').first().click()],
  ['supplies receive', 'coordinator', '/supplies?tab=orders&view=on-the-way', press(/^Receive the/)],
  ['supplies new order', 'coordinator', '/supplies?tab=orders&view=on-the-way', press(/^New order/)],
  ['supplies requests', 'supervisor', '/supplies?tab=orders&view=requests'],
  ['supplies order history', 'supervisor', '/supplies?tab=orders&view=history'],
  ['supplies stock', 'supervisor', '/supplies?tab=supplies'],
  ['supplies setup', 'supervisor', '/supplies?tab=supplies&view=setup'],
  ['supplies edit a supply', 'supervisor', '/supplies?tab=supplies&view=setup', press(/^Edit /)],
  ['supplies vendors', 'supervisor', '/supplies?tab=supplies&view=vendors'],
  ['supplies one supply', 'supervisor', '/supplies?tab=supplies', async (p) => { await p.locator('a[href^="/supplies/"]').first().click(); await p.waitForURL(/supplies\/[0-9a-f-]{36}/) }],
  ['supplies reports', 'supervisor', '/supplies?tab=reports'],
  ['supplies change log', 'supervisor', '/supplies?tab=reports&view=log'],
  ['supplies settings', 'supervisor', '/supplies', async (p) => { const menu = p.getByRole('button', { name: 'Menu', exact: true }); if (await menu.isVisible()) await menu.click(); await press(/^Settings$/)(p) }],
  ['purchase requests', 'lead', '/purchase-requests'],
  // View only: a 403 is a console error, so these also fail when a page asks for more than it may.
  ['view only account', 'viewer', '/account'],
  ['view only what you can do', 'viewer', '/account', press(/^What you can do/)],
  ['view only supplies overview', 'viewer', '/supplies'], ['view only count', 'viewer', '/supplies?tab=count', vendor(/Midwest Packaging/)],
  ['view only to order', 'viewer', '/supplies?tab=orders&view=to-order'], ['view only on the way', 'viewer', '/supplies?tab=orders&view=on-the-way'],
  ['view only an order', 'viewer', '/supplies?tab=orders&view=on-the-way', (p) => p.locator('table button').first().click()],
  ['view only requests', 'viewer', '/supplies?tab=orders&view=requests'], ['view only stock', 'viewer', '/supplies?tab=supplies'],
  ['view only setup', 'viewer', '/supplies?tab=supplies&view=setup'], ['view only vendors', 'viewer', '/supplies?tab=supplies&view=vendors'],
  ['view only one supply', 'viewer', '/supplies?tab=supplies', async (p) => { await p.locator('a[href^="/supplies/"]').first().click(); await p.waitForURL(/supplies\/[0-9a-f-]{36}/) }],
  ['view only reports', 'viewer', '/supplies?tab=reports'], ['view only site metrics', 'viewer', '/site-metrics'],
  ['view only schedule day', 'engineer', `/schedule/${DATE}`], ['view only schedule, one job', 'engineer', `/schedule/${DATE}?view=jobs`, oneJob], ['view only outlook', 'engineer', '/staffing-outlook'],
  ['users give view only', 'admin', '/users', async (p) => { await press(/^Add user$/)(p); await p.locator('#new-user-role').selectOption('viewer') }],
  ['users what each role can do', 'admin', '/users', press(/^What each role can do/)],
  ['menu, open', 'admin', '/details', openMenu], ['menu, sites and teams', 'admin', '/details', async (p) => { await openMenu(p); await press(/Change site or team/)(p) }], ['menu, pinned', 'admin', '/schedule/tomorrow?tab=targets', pinned], ['menu pinned, schedule day', 'admin', `/schedule/${DATE}`, pinned], ['menu pinned, supplies', 'manager', '/supplies?tab=supplies', pinned], ['menu pinned, site metrics', 'manager', '/site-metrics', pinned], ['menu pinned, pto calendar', 'admin', '/pto-calendar', pinned],
  ['home', 'admin', '/'], ['home, choosing a background', 'admin', '/', homeChoices], ['home, choosing with the menu pinned', 'admin', '/', async (p) => { await pinned(p); await homeChoices(p) }], ['home, choosing from another page', 'admin', '/details', homeChoices],
  ['home, build box ship', 'admin', '/', homeLook('ship', 'white')], ['home, the road', 'viewer', '/', homeLook('road', 'blue')], ['home, heartbeat', 'coordinator', '/', homeLook('pulse', 'pale')],
  ['sign in', null, '/login'],
  ['my account', 'admin', '/account'], ['team request rules', 'admin', '/details?tab=request-rules'], ['users', 'admin', '/users'], ['users, teams', 'admin', '/users?tab=teams'],
  ['how-to guides', 'manager', '/how-to'], ['how-to guides, view only', 'viewer', '/how-to'], ['a how-to guide', 'manager', '/how-to/weekly-count'], ['a how-to guide, last step', 'viewer', '/how-to/find-your-way', (p) => p.locator('ol button').last().click()],
  ['team employees', 'admin', '/details?tab=employees'], ['team training matrix', 'admin', '/details?tab=training-matrix'], ['team job functions', 'admin', '/details?tab=job-functions'], ['team shifts', 'admin', '/details?tab=shifts'],
  ['pto calendar', 'admin', '/pto-calendar'], ['pto calendar, a month', 'admin', '/pto-calendar?view=month'], ['employee overview', 'admin', '/employee-overview'], ['employee overview, finding a person', 'admin', '/employee-overview', (p) => p.getByRole('combobox', { name: 'Find a person' }).click()],
  ['employee overview, summary', 'manager', '/employee-overview', fullOverview()], ['employee overview, attendance', 'manager', '/employee-overview?tab=attendance', fullOverview(async (p) => { await press(/Mon, Dec 14/)(p); await press(/^Show all \d+ weeks/)(p).catch(() => {}) })],
  ['employee overview, errors', 'manager', '/employee-overview?tab=work', fullOverview()], ['employee overview, notes', 'manager', '/employee-overview?tab=notes', fullOverview()],
  ['employee overview, give a point', 'manager', '/employee-overview', fullOverview(press(/^Give a point/))], ['employee overview, record a call-in', 'manager', '/employee-overview', fullOverview(press(/^Record a call-in/))], ['employee overview, log an error', 'manager', '/employee-overview?tab=work', fullOverview(press(/^Log an error$/))],
  ['upload errors', 'manager', '/employee-overview', uploadErrors],
  ['upload errors, what the sheet needs', 'manager', '/employee-overview', async (p) => { await uploadErrors(p); await press(/^What the Excel sheet needs$/)(p) }], ['upload errors, pasting', 'manager', '/employee-overview', async (p) => { await uploadErrors(p); await press(/^Copy paste entire sheet$/)(p) }], ['upload errors, the check', 'manager', '/employee-overview', errorLog],
  ['create schedule', 'admin', '/schedule/tomorrow'],
  ['create schedule preview', 'admin', '/schedule/tomorrow', async (p) => { await p.getByRole('button', { name: 'Build schedule' }).click(); await p.getByText('Not saved yet').waitFor({ timeout: 15000 }); await p.getByRole('button', { name: 'Which jobs?' }).click({ timeout: 3000 }).catch(() => {}) }],
  ['targets', 'admin', '/schedule/tomorrow?tab=targets'], ['targets one job', 'admin', '/schedule/tomorrow?tab=targets', async (p) => { const job = p.locator('main button[aria-expanded], section button[aria-expanded]').first(); if (await job.isVisible()) await job.click() }],
  ['required assignments', 'admin', '/schedule/tomorrow?tab=required'], ['required assignments add', 'admin', '/schedule/tomorrow?tab=required', async (p) => { await press(/^Add$/)(p); await p.locator('#required-person').selectOption({ index: 1 }); await press(/^Use other times$/)(p) }],
  ['schedule day', 'admin', `/schedule/${DATE}`], ['old schedule day', 'admin', `/schedule-old/${DATE}`],
  ['schedule day, by job', 'admin', `/schedule/${DATE}?view=jobs`], ['schedule day, one job', 'admin', `/schedule/${DATE}?view=jobs`, oneJob],
  ['schedule day, a job pressed', 'admin', `/schedule/${DATE}`, press(/Change it$/)], ['schedule day, a person', 'admin', `/schedule/${DATE}`, press(/^Smith, /)],
  ['attendance, which shift', 'admin', `/schedule/${TODAY}`, press(/^Take attendance$/)], ['attendance, a shift', 'admin', `/schedule/${TODAY}`, async (p) => { await press(/^Take attendance$/)(p); await p.getByRole('dialog').getByRole('button', { name: /^(?!Cancel)/ }).first().click() }],
  ['display board', 'admin', '/display'], ['display board, a full day', 'admin', '/display', fullBoard], ['site metrics', 'admin', '/site-metrics'], ['site metrics, five teams', 'manager', '/site-metrics'], ['site metrics, year to date', 'manager', '/site-metrics', (p) => p.getByLabel('Period').selectOption('ytd')], ['staffing outlook', 'admin', '/staffing-outlook'], ['old targets address', 'admin', '/admin/business-rules'],
]

/**
 * Pages not brought up to the standard yet (docs/UI-CLEANUP.md): sideways scrolling here is
 * reported, not failed. One that no longer scrolls must come off this list.
 */
const NOT_YET = ['old schedule day']

const browser = await chromium.launch({ executablePath, headless: true })
const signedIn = {}
for (const [who, [email, password]] of Object.entries(PEOPLE)) {
  const c = await browser.newContext({ extraHTTPHeaders: { 'x-real-ip': `10.90.0.${Object.keys(signedIn).length + 1}` } })
  const r = await c.request.post(`${BASE}/api/auth/login`, { data: { email, password } })
  if (!r.ok() && who === 'engineer') { console.log('  not opened  the View only schedule and outlook: no engineer@ account here'); await c.close(); continue }
  if (!r.ok()) { console.error(`${email} can't sign in to ${BASE} (${r.status()}). Are the mock sites there? npm run seed:supplies, npm run seed:metrics`); process.exit(1) }
  signedIn[who] = await c.storageState()
  await c.close()
}

/** What is wider than the room it has. */
const tooWide = (width) => {
  const out = []
  const page = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
  if (page > width + 1) out.push(`the page is ${page} px`)
  for (const e of document.querySelectorAll('*')) {
    if (e.scrollWidth <= e.clientWidth + 1 || !/auto|scroll/.test(getComputedStyle(e).overflowX) || !e.getBoundingClientRect().height) continue
    out.push(`a ${e.scrollWidth} px ${e.tagName.toLowerCase()} in ${e.clientWidth} px`)
  }
  return out
}

const OPENED = SCREENS.filter(([name, who]) => (!ONLY || ONLY.test(name)) && (!who || signedIn[who]))
const jobs = WIDTHS.flatMap((width) => OPENED.map((s) => ({ width, s })))
const wide = new Map(), broken = []
let done = 0
const worker = async (n) => {
  for (let job; (job = jobs.shift());) {
    const { width, s: [name, who, path, act] } = job, phone = width < 600
    // Its own address each: the app allows 200 calls a minute per address.
    const ctx = await browser.newContext({
      viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: width < 900, storageState: who ? signedIn[who] : undefined,
      extraHTTPHeaders: { 'x-real-ip': `10.9${n % 10}.${Math.floor(done / 250)}.${(done++ % 250) + 1}` },
    })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => broken.push(`${name} at ${width}: ${e.message.split('\n')[0]}`))
    page.on('console', (m) => { if (m.type() === 'error') broken.push(`${name} at ${width}: ${m.text().split('\n')[0].slice(0, 200)}`) })
    try {
      await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: LOAD_MS })
      if (act) { await act(page); await page.waitForLoadState('networkidle') }
      await page.waitForTimeout(250)
      const found = await page.evaluate(tooWide, width)
      if (found.length) wide.set(name, [...(wide.get(name) ?? []), `${width}: ${found[0]}`])
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name.replace(/\W+/g, '-')}-${width}.png`, fullPage: !act })
    } catch (e) { broken.push(`${name} at ${width}: ${e.message.split('\n')[0]}`) }
    await ctx.close()
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, (_, n) => worker(n)))
await browser.close()

const failed = [...wide].filter(([name]) => !NOT_YET.includes(name))
const fixed = NOT_YET.filter((n) => OPENED.some(([name]) => name === n) && !wide.has(n))
console.log(`${done} screens opened (${OPENED.length} at ${WIDTHS.length} widths, ${AT_ONCE} at a time)`)
for (const [name, at] of wide) if (NOT_YET.includes(name)) console.log(`  not yet    ${name}: ${at.length} widths, first ${at[0]}`)
for (const [name, at] of failed) console.log(`  SIDEWAYS   ${name}\n             ${at.join('\n             ')}`)
for (const b of new Set(broken)) console.log(`  ERROR      ${b}`)
for (const n of fixed) console.log(`  FIXED      ${n} didn't scroll sideways with this data. If that holds with real data, take it off NOT_YET in this file`)
process.exit(failed.length || broken.length ? 1 : 0)
