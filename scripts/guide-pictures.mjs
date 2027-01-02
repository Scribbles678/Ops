/**
 * Takes the pictures of the how-to guides, by doing each one in the real app: on a computer and on
 * a phone. docs/HOW-TO-GUIDES.md.
 *
 *   node scripts/guide-pictures.mjs --base http://localhost:3077 --db <url> [--only add-vendor,add-supply]
 *   ... --check     only does every guide, without pictures: part of `npm run check`. A button that
 *                   is gone, or renamed, fails here, so a guide never goes out of date unseen
 *
 * It really saves what the guides save, so give it an app on a throwaway database with
 * seed-demo.mjs in it, never the one somebody works in. Needs playwright-core and Edge or Chrome.
 *
 * A guide is a walk here and its sentences in utils/howToGuides.ts, a `step()` for each sentence:
 *   press(x)        a picture with the pointer on x, then presses it
 *   type(x, words)  the same, and types into it
 *   look(x)         a picture of x, nothing pressed
 */
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { freemem } from 'node:os'
import { fileURLToPath } from 'node:url'
import { loadTs } from '../tests/load-ts.mjs'

const argv = process.argv.slice(2)
const flag = (n) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : null }
const BASE = flag('base'), DB = flag('db'), ONLY = flag('only')?.split(','), CHECK = argv.includes('--check')
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT = `${ROOT}public/how-to-pictures`
/** Guides done at the same time: as many as the free memory takes. */
const AT_ONCE = Math.max(2, Math.min(6, Math.floor(freemem() / 500e6)))
const MAIL = '@lakeside.mock.example.com', PASSWORD = 'testpass123'
const DEVICES = {
  computer: { viewport: { width: 1080, height: 720 }, deviceScaleFactor: 1.25 },
  phone: { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}
if (!BASE || !DB || !['localhost', '127.0.0.1'].includes(new URL(DB).hostname)) { console.error('Needs --base and --db, a throwaway database on this machine.'); process.exit(1) }

const { chromium } = await import('playwright-core').catch(() => { console.error('playwright-core is not installed. Run:\n  npm i --no-save playwright-core'); process.exit(1) })
const executablePath = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => existsSync(p))
const { ALL_GUIDES, guidesFor } = await loadTs('utils/howToGuides.ts')

// ---- The day it is done on --------------------------------------------------------------------
const iso = (d) => d.toLocaleDateString('en-CA')
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d }
/** The next Monday to Friday, at least `n` days from now. */
const workday = (n) => { let d = day(n); while (d.getDay() % 6 === 0) d = day(++n); return iso(d) }
/** Somebody on the lead's team with a request that was refused. */
let refused = ''
{
  // Any day of the year has to do: nobody is asked about on a closed day, and attendance is only for today.
  const { Client } = createRequire(import.meta.url)('pg')
  const c = new Client({ connectionString: DB })
  await c.connect()
  await c.query("DELETE FROM supply_closed_days WHERE day BETWEEN CURRENT_DATE - 1 AND CURRENT_DATE + 14")
  await c.query("DELETE FROM team_blocked_dates WHERE blocked_date BETWEEN CURRENT_DATE - 1 AND CURRENT_DATE + 14")
  // Take attendance needs a team that works today, a weekend included: one no other guide shows.
  const { rows: [working] } = await c.query('SELECT team_id FROM user_profiles WHERE email = $1', [`lead4${MAIL}`])
  await c.query("DELETE FROM team_settings WHERE team_id = $1 AND setting_key = 'open_weekend_days'", [working.team_id])
  await c.query("INSERT INTO team_settings (team_id, setting_key, setting_value) VALUES ($1, 'open_weekend_days', 'sat,sun')", [working.team_id])
  refused = (await c.query(`SELECT e.last_name FROM schedule_requests r JOIN employees e ON e.id = r.employee_id
    WHERE r.status = 'rejected' AND r.team_id = (SELECT team_id FROM user_profiles WHERE email = $1) ORDER BY r.created_at DESC LIMIT 1`, [`lead${MAIL}`])).rows[0].last_name
  await c.end()
}

// ---- Doing it ---------------------------------------------------------------------------------
const browser = await chromium.launch({ executablePath })
/** PNG to WebP, about a fifth of the size, by the browser itself. */
const studio = CHECK ? null : await (await browser.newContext()).newPage()
const webp = async (png) => Buffer.from(await studio.evaluate(async (b64) => {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob())
  const canvas = new OffscreenCanvas(image.width, image.height)
  canvas.getContext('2d').drawImage(image, 0, 0)
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.65 })).arrayBuffer())
  let out = ''; for (let i = 0; i < bytes.length; i += 30000) out += String.fromCharCode(...bytes.subarray(i, i + 30000))
  return btoa(out)
}, png.toString('base64')), 'base64')

/** Each account signs in once: more often than ten times a minute the app refuses. */
const signedIn = {}
const signIn = (as) => (signedIn[as] ??= (async () => {
  const context = await browser.newContext()
  const answer = await context.request.post(`${BASE}/api/auth/login`, { data: { email: as + MAIL, password: PASSWORD } })
  if (!answer.ok()) throw new Error(`${as} can't sign in: ${answer.status()}`)
  const cookies = await context.cookies()
  await context.close()
  return cookies
})())

/** What is on screen of it: a page often holds a second one for the other screen size. */
const seen = (x) => x.locator('visible=true').first()
const box = async (x) => { const b = await x.boundingBox(); return b && [b.x, b.y, b.width, b.height].map(Math.round) }
async function walk(id, device) {
  const phone = device === 'phone'
  const { as, go } = WALKS[id]
  const context = await browser.newContext({ ...DEVICES[device], reducedMotion: 'reduce', locale: 'en-US' })
  context.setDefaultTimeout(15_000)
  await context.addCookies(await signIn(as))
  const p = await context.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const cues = []
  let step = -1
  const settled = async () => { await p.waitForLoadState('networkidle'); await p.waitForTimeout(300) }
  const g = {
    p, phone,
    step: () => { step++ },
    open: async (path) => { await p.goto(BASE + path, { waitUntil: 'load' }); await p.locator('h1').first().waitFor(); await settled() },
    settled,
    buttons: (name, inside = p) => inside.getByRole('button', { name, exact: typeof name === 'string' }).locator('visible=true'),
    button: (name, inside = p) => g.buttons(name, inside).first(),
    window: () => p.getByRole('dialog').last(),
    async picture(x, press) {
      if (x) {
        await x.waitFor()
        await x.evaluate((el) => { const r = el.getBoundingClientRect(); if (r.top < 70 || r.bottom > innerHeight - 90) el.scrollIntoView({ block: 'center' }) })
      }
      await settled()
      const dialog = p.getByRole('dialog').last()
      const cue = { pic: `${phone ? 'p' : 'c'}${cues.length + 1}.webp`, step, at: x ? await box(x) : null, win: (await dialog.count()) ? await box(dialog) : null, press }
      if (x && !cue.at) throw new Error(`step ${step + 1}: it isn't on screen`)
      cues.push(cue)
      if (!CHECK) writeFileSync(`${OUT}/${id}/${cue.pic}`, await webp(await p.screenshot({ animations: 'disabled', caret: 'hide' })))
    },
    look: (x = null) => g.picture(x && seen(x), false),
    press: async (x) => { await g.picture(seen(x), true); await seen(x).click() },
    type: async (x, words) => { await g.picture(seen(x), true); await seen(x).fill(words) },
    /** The side menu, open: a finger presses ☰, a mouse only has to be there. */
    openMenu: async () => { if (phone) await g.button('Open the menu').click(); else await p.mouse.move(30, 400); await p.waitForTimeout(500) },
    /** A page, from the menu. */
    menu: async (name) => {
      await g.openMenu()
      await g.press(p.locator('aside').getByRole('link', { name, exact: true }))
      if (!phone) await p.mouse.move(900, 500)
      await p.waitForTimeout(400); await p.locator('h1').first().waitFor(); await settled()
    },
    /** One of a page's own buttons: on a phone they fold into Menu. */
    action: async (name) => { if (phone) await g.press(p.getByRole('button', { name: 'Menu', exact: true })); await g.press(g.button(name)) },
  }
  try {
    await go(g)
    const want = ALL_GUIDES.find((x) => x.id === id).steps.length
    if (step + 1 !== want) throw new Error(`the walk has ${step + 1} steps, its words in utils/howToGuides.ts ${want}`)
    if (errors.length) throw new Error(`the page broke: ${errors[0]}`)
    return { ...DEVICES[device].viewport, cues }
  } catch (e) {
    if (flag('shots')) await p.screenshot({ path: `${flag('shots')}/${id}-${device}.png` }).catch(() => {})
    throw new Error(`step ${step + 1}: ${e.message.split('\n').slice(0, 3).join(' ')}`)
  } finally { await context.close() }
}

// ---- The guides -------------------------------------------------------------------------------
const pickDay = async (g, date) => { const box = g.p.locator('#schedule-date'); await box.fill(date); await box.dispatchEvent('change'); await box.blur(); await g.settled() }
/** Makes and saves a schedule for that day, for a guide that starts with one. */
const haveSchedule = async (g, date) => {
  await g.open(`/schedule/tomorrow`)
  await pickDay(g, date)
  await g.button('Build schedule').click()
  await g.button(/^(Save|Replace) schedule$/).click()
  await g.p.waitForURL(/\/schedule\/\d/); await g.settled()
}
const NEXT = workday(1)
/** And the one after it: on one day, the phone would find the schedule the computer saved. */
const AFTER = workday(Math.round((new Date(`${NEXT}T12:00:00`) - day(0)) / 86_400_000) + 1)
/** Later days, for what is set ahead: one each, as a day can be blocked once. */
const LATER = [30, 37, 44, 51].map(workday)
/** A time today where the team is, as a moment. */
const todayAt = async (g, hour, minute) => {
  const { user } = await (await g.p.request.get(`${BASE}/api/auth/me`)).json()
  const noon = new Date(`${iso(day(0))}T12:00:00Z`)
  const there = Number(new Intl.DateTimeFormat('en-US', { timeZone: user.team_timezone, hour: '2-digit', hourCycle: 'h23' }).format(noon))
  return noon.getTime() + (hour - there) * 3_600_000 + minute * 60_000
}
/** One of a page's sections (UiTabs). */
const tab = (g, name) => g.p.locator('nav button', { hasText: new RegExp(`${name}\\s*$`) })
const blockDay = async (g, blocked_date, reason) => { await g.p.request.post(`${BASE}/api/team-blocked-dates`, { data: { dates: [blocked_date], reason } }) }
const newRequest = async (g, date, person) => {
  if (g.phone) await g.button('Menu').click()
  await g.button('New request').click()
  await g.p.locator('#request-person').selectOption({ index: person })
  await g.p.locator('#request-type').selectOption('pto_full_day')
  await g.p.locator('#request-date').fill(date)
}
const askFor = async (g) => {
  g.step()
  await g.type(g.p.locator('#request-item'), g.phone ? 'Hand truck, 500 lb' : 'Floor fan, 24 in')
  await g.p.locator('#request-quantity').fill('2'); await g.p.locator('#request-need-by').fill(workday(12))
  await g.p.locator('#request-for').fill('Dock 3'); await g.type(g.p.locator('#request-reason'), 'The old one is broken')
  g.step(); await g.press(g.button('Send request', g.window()))
  await g.p.getByRole('dialog').waitFor({ state: 'hidden' })
}
const WALKS = {
  'find-your-way': { as: 'supervisor', async go(g) {
    await g.open('/')
    g.step(); await g.picture(g.phone ? g.button('Open the menu') : g.p.locator('aside nav'), true)
    await g.openMenu()
    g.step(); await g.press(g.p.locator('aside').getByRole('link', { name: 'PTO Calendar' }))
    await g.settled(); if (g.phone) await g.openMenu()
    g.step(); await g.press(g.p.locator('aside > div:last-child > button:last-child'))
    await g.look(g.p.locator('aside').getByRole('link', { name: 'How-to guides' }))
  } },
  'make-schedule': { as: 'lead', async go(g) {
    await g.open('/')
    g.step(); await g.menu('Create Schedule')
    await pickDay(g, g.phone ? AFTER : NEXT)
    g.step(); await g.look(g.p.locator('section').filter({ has: g.p.locator('#schedule-date') }))
    g.step(); await g.press(g.button('Build schedule'))
    const save = g.button(/^(Save|Replace) schedule$/)
    await save.waitFor()
    g.step(); await g.look(g.p.getByRole('heading', { level: 1 }))
    g.step(); await g.press(save)
    await g.p.waitForURL(/\/schedule\/\d/); await g.look()
  } },
  'change-job': { as: 'lead2', async go(g) {
    await haveSchedule(g, NEXT)
    await g.open('/')
    g.step(); await g.menu('Schedule')
    await g.open(`/schedule/${NEXT}`)
    const jobs = g.p.getByRole('button', { name: /\. Change it$/ })
    await g.press(jobs.nth(2))
    g.step(); await g.press(g.window().locator('button[aria-pressed="false"]'))
    g.step(); await g.press(g.button('Done', g.window()))
    g.step(); await g.press(g.button('Save'))
    await seen(g.p.getByText(/^(Saved at|All saved)/)).waitFor(); await g.look()
  } },
  attendance: { as: 'lead4', async go(g) {
    await haveSchedule(g, iso(day(0)))
    // Its shift starts at 7: taken just before, and somebody comes in at 7:09, whatever the time is now.
    let at = await todayAt(g, 6, 58)
    await g.p.clock.setFixedTime(await todayAt(g, 7, 10))
    await g.p.route('**/api/attendance/mark', async (route) => {
      const body = route.request().postDataJSON()
      for (const m of body.marks) m.seconds_ago = Math.max(0, (Date.now() - at) / 1000)
      await route.continue({ postData: JSON.stringify(body) })
    })
    await g.open(`/schedule/${iso(day(0))}`)
    g.step(); await g.press(g.button('Take attendance'))
    g.step(); await g.press(g.window().locator('button', { hasText: /people|person/ }))
    g.step()
    for (const mark of [/^Here: /, /^Not here: /]) {
      const sent = g.p.waitForResponse('**/api/attendance/mark')
      await g.press(g.button(mark, g.window()))
      await sent
    }
    at = await todayAt(g, 7, 9)
    g.step(); await g.press(g.button(/^Here now: /, g.window()))
    g.step(); await g.press(g.button('Done', g.window()))
  } },
  'print-schedule': { as: 'lead3', async go(g) {
    await haveSchedule(g, NEXT)
    await g.open('/')
    g.step(); await g.menu('Schedule')
    await g.open(`/schedule/${NEXT}`)
    await g.look(g.button('The day after'))
    await g.p.evaluate(() => { window.print = () => {} })
    g.step(); await g.action('Print')
    await g.p.emulateMedia({ media: 'print' })
    if (g.phone) await g.p.setViewportSize({ width: 780, height: 1560 }) // paper is wider: the same shape, half the size
    g.step(); await g.look()
  } },
  'add-time-off': { as: 'lead', async go(g) {
    await g.open('/')
    g.step(); await g.menu('PTO Calendar')
    g.step(); await g.action('New request')
    await g.button('Next week', g.window()).click(); await g.settled()
    g.step(); await g.press(g.window().locator('button[aria-pressed]:enabled').nth(g.phone ? 3 : 2))
    g.step()
    await g.look(g.p.locator('#request-person'))
    await g.p.locator('#request-person').selectOption({ index: g.phone ? 4 : 2 })
    await g.look(g.p.locator('#request-type'))
    await g.p.locator('#request-type').selectOption('pto_full_day')
    g.step(); await g.press(g.button('Send request', g.window()))
    await g.button('Done', g.window()).waitFor(); await g.look(g.window())
  } },
  'why-refused': { as: 'lead', async go(g) {
    await g.open('/')
    g.step(); await g.menu('PTO Calendar')
    g.step(); await g.type(g.p.locator('#find-request'), refused)
    await g.settled()
    g.step(); await g.look(g.p.locator('tbody tr', { hasText: 'Not approved' }))
  } },
  'over-limits': { as: 'supervisor', async go(g) {
    await blockDay(g, LATER[g.phone ? 1 : 0], 'Inventory week')
    await g.open('/pto-calendar')
    await newRequest(g, LATER[g.phone ? 1 : 0], g.phone ? 6 : 5)
    g.step(); await g.press(g.button('Send request', g.window()))
    const anyway = g.button('Approve anyway', g.window())
    await anyway.waitFor()
    g.step(); await g.look(g.window().getByText('Not approved'))
    g.step(); await g.press(anyway)
    await g.window().getByText('Approved', { exact: true }).first().waitFor(); await g.look(g.window())
  } },
  'block-day': { as: 'supervisor', async go(g) {
    await g.open('/')
    g.step(); await g.menu('Team Setup')
    await g.press(tab(g, 'Request rules'))
    g.step(); await g.press(g.button('Add a date'))
    g.step(); await g.look(g.p.locator('#single-date'))
    await g.p.locator('#single-date').fill(LATER[g.phone ? 3 : 2])
    await g.type(g.p.locator('#single-reason'), 'Inventory week')
    g.step(); await g.press(g.button('Block it', g.window()))
    await g.p.getByRole('dialog').waitFor({ state: 'hidden' }); await g.look(g.p.getByText('Inventory week').last())
  } },
  'leave-of-absence': { as: 'supervisor', async go(g) {
    await g.open('/')
    g.step(); await g.menu('Team Setup')
    await g.press(g.buttons(/^Change /).nth(g.phone ? 5 : 0))
    g.step(); await g.press(g.button(/^Leave of absence for/))
    await g.press(g.button('Set a leave', g.window()))
    g.step()
    await g.look(g.window().locator('input[type=date]').first())
    await g.window().locator('input[type=date]').first().fill(LATER[2])
    await g.window().locator('input[type=date]').last().fill(workday(75))
    await g.look(g.window().locator('input[type=date]').last())
    g.step(); await g.press(g.window().locator('button[type=submit]'))
    await g.window().getByText('Coming up').waitFor(); await g.look(g.window().locator('[data-leave-id]'))
  } },
  'add-employee': { as: 'lead', async go(g) {
    const [first, last, upi] = g.phone ? ['Maria', 'Alvarez', '40771235'] : ['Tasha', 'Coleman', '40771234']
    await g.open('/')
    g.step(); await g.menu('Team Setup'); await g.press(g.button('Add employee'))
    g.step()
    await g.type(g.window().getByLabel('First name'), first)
    await g.window().getByLabel('Last name').fill(last)
    await g.type(g.window().getByLabel(/^UPI/), upi)
    g.step(); await g.press(g.button('Add employee', g.window()))
    await g.p.getByRole('dialog').waitFor({ state: 'hidden' })
    await g.p.locator('input[type=search]').fill(last); await g.settled()
    g.step(); await g.press(g.button(`Change ${last}, ${first}`))
    g.step(); await g.press(g.p.locator('fieldset label').nth(1))
    await g.look(g.p.getByLabel('Shift', { exact: true }))
    await g.p.getByLabel('Shift', { exact: true }).selectOption({ index: 1 }); await g.settled(); await g.look(g.p.getByLabel('Shift', { exact: true }))
  } },
  'change-training': { as: 'lead', async go(g) {
    await g.open('/')
    g.step(); await g.menu('Team Setup')
    const name = (await g.buttons(/^Change /).nth(g.phone ? 4 : 3).getAttribute('aria-label')).replace('Change ', '')
    g.step(); await g.type(g.p.locator('input[type=search]'), name.split(',')[0])
    await g.press(g.button(`Change ${name}`))
    g.step(); await g.press(g.p.locator('fieldset label').nth(2)); await g.look(g.p.locator('fieldset'))
  } },
  'look-someone-up': { as: 'lead', async go(g) {
    await g.open('/')
    g.step(); await g.menu('Employee Overview')
    g.step()
    const find = g.p.getByRole('combobox')
    await g.press(find)
    await find.fill('ra'); await g.press(g.p.getByRole('option'))
    await tab(g, 'Attendance').waitFor()
    g.step(); await g.look(g.p.getByText('Planned absence'))
    g.step(); await g.press(tab(g, 'Attendance')); await g.look()
  } },
  'give-account': { as: 'supervisor', async go(g) {
    await g.open('/')
    g.step(); await g.menu('Users'); await g.press(g.button('Add user'))
    g.step()
    await g.type(g.p.locator('#new-user-email'), g.phone ? `maria.alvarez${MAIL}` : `tasha.coleman${MAIL}`)
    await g.p.locator('#new-user-password').fill('a-long-password')
    await g.type(g.p.locator('#new-user-name'), g.phone ? 'Maria Alvarez' : 'Tasha Coleman')
    g.step(); await g.look(g.p.locator('#new-user-role'))
    await g.p.locator('#new-user-role').selectOption({ label: 'Team Lead / Coordinator' }); await g.look(g.p.locator('#new-user-role'))
    g.step(); await g.press(g.button('Add user', g.window()))
    await g.p.getByRole('dialog').waitFor({ state: 'hidden' }); await g.look()
  } },
  'upload-errors': { as: 'supervisor', async go(g) {
    // The phone's log still holds the computer's errors, as a real log would: what is missing counts as deleted.
    const people = await (await g.p.request.get(`${BASE}/api/employees`)).json()
    // The last ones by name: another guide adds employees near the start.
    const log = people.slice(g.phone ? -4 : -2).map((e) => `${e.first_name} ${e.last_name},${`${e.last_name.slice(0, 5)}${e.first_name[0]}x1`.toLowerCase()},${iso(day(0)).replace(/(\d+)-(\d+)-(\d+)/, '$2/$3/$1')},Quantity Short,Each Pick`)
    await g.open('/')
    g.step(); await g.menu('Employee Overview'); await g.action('Upload errors')
    g.step(); await g.look(g.button('Choose the file', g.window()))
    await g.p.locator('input[type=file]').setInputFiles({ name: 'log.csv', mimeType: 'text/csv', buffer: Buffer.from(['Name,Username,Date,Error Type,Operation', ...log].join('\n')) })
    const save = g.button(/^Save/, g.window())
    await save.waitFor()
    g.step()
    const yes = g.window().getByRole('button', { name: 'Yes', exact: true })
    await g.press(yes.nth(0)); await g.press(yes.nth(1))
    g.step(); await g.press(save)
    await g.button('Done', g.window()).waitFor(); await g.look(g.window())
  } },
  'running-low': { as: 'supplies', async go(g) {
    await g.open('/')
    g.step(); await g.menu('Supplies')
    g.step(); await g.press(g.button(/^Needs attention/))
    g.step(); await g.look()
  } },
  'weekly-count': { as: 'supplies', async go(g) {
    await g.open('/')
    g.step(); await g.menu('Supplies'); await g.press(tab(g, 'Count'))
    const vendor = g.p.locator('li button', { hasText: / of \d+/ }).locator('visible=true').nth(g.phone ? 1 : 0)
    g.step(); await g.press(vendor)
    const boxes = g.p.locator('[data-count-box] input').locator('visible=true')
    await boxes.first().waitFor()
    // Only the empty ones: some were counted on another day, and the app asks before it changes those.
    const empty = (await boxes.evaluateAll((all) => all.map((x, i) => (x.value ? -1 : i)))).filter((i) => i >= 0)
    g.step()
    for (const [n, i] of empty.entries()) {
      if (n < 2) await g.type(boxes.nth(i), ['24', '9'][n]); else await boxes.nth(i).fill('12')
      await boxes.nth(i).press('Enter'); await g.settled()
    }
    await g.p.getByText('✓ All counted').waitFor()
    g.step(); await g.press(g.button('All vendors'))
  } },
  'place-order': { as: 'supplies', async go(g) {
    await g.open('/')
    g.step(); await g.menu('Supplies'); await g.press(tab(g, 'Orders'))
    const vendor = g.p.locator('section[aria-label^="To order from"]').first()
    g.step(); await g.look(vendor.locator('li').first())
    g.step(); await g.look(vendor.locator('h3'))
    g.step(); await g.press(vendor.getByRole('button', { name: 'Order placed' }))
    g.step()
    await g.look(g.p.locator('#place-date'))
    await g.p.locator('#place-date').fill(workday(6))
    await g.press(g.button('Order placed', g.window()))
    await g.p.getByRole('dialog').waitFor({ state: 'hidden' }); await g.look()
  } },
  'receive-delivery': { as: 'supplies', async go(g) {
    await g.open('/supplies')
    g.step(); await g.press(tab(g, 'Orders')); await g.press(g.button(/^On the way/))
    g.step(); await g.press(g.button(/^Receive the /))
    g.step(); await g.press(g.button('All of it', g.window()))
    g.step(); await g.press(g.button('Record delivery', g.window()))
    await g.p.getByRole('dialog').waitFor({ state: 'hidden' }); await g.look()
  } },
  'add-supply': { as: 'supplies', async go(g) {
    await g.open('/supplies')
    g.step(); await g.press(tab(g, 'Supplies')); await g.press(g.button('Setup'))
    g.step(); await g.press(g.button('Add supply'))
    g.step()
    await g.type(g.p.locator('#supply-name'), g.phone ? 'Foam pouch, 8 x 10 in' : 'Corner protector, 2 x 2 x 48 in')
    await g.look(g.p.locator('#supply-vendor'))
    await g.p.locator('#supply-vendor').selectOption({ index: 1 }); await g.p.locator('#supply-uom').selectOption({ index: 1 })
    await g.look(g.p.locator('#supply-uom'))
    g.step(); await g.type(g.p.locator('#supply-usage'), '40')
    await g.press(g.button('Use these', g.window()))
    g.step(); await g.press(g.button('Add supply', g.window()))
    await g.p.getByRole('dialog').waitFor({ state: 'hidden' }); await g.look()
  } },
  'add-vendor': { as: 'supplies', async go(g) {
    const name = g.phone ? 'Prairie Pallet Supply' : 'Harbor Box & Crate'
    await g.open('/supplies')
    g.step(); await g.press(tab(g, 'Supplies')); await g.press(g.button('Vendors'))
    g.step(); await g.press(g.button('Add vendor'))
    g.step(); await g.type(g.p.locator('#vendor-name'), name)
    await g.look(g.p.locator('#vendor-order-method')); await g.p.locator('#vendor-order-method').selectOption({ index: 1 })
    g.step(); await g.type(g.p.locator('#vendor-lead'), '7')
    g.step(); await g.press(g.button('Add vendor', g.window()))
    await g.p.getByRole('dialog').waitFor({ state: 'hidden' }); await g.look(g.p.getByText(name))
  } },
  'answer-request': { as: 'supplies', async go(g) {
    await g.open('/supplies')
    g.step(); await g.press(tab(g, 'Orders')); await g.press(g.button(/^Requests/))
    g.step(); await g.press(g.button(/^Mark ordered: /))
    g.step(); await g.look(g.p.locator('#request-expected')); await g.p.locator('#request-expected').fill(workday(7))
    await g.press(g.window().locator('button[type=submit]'))
    await g.p.getByRole('dialog').waitFor({ state: 'hidden' })
    g.step(); await g.look(g.button(/^Mark received: /))
  } },
  'ask-purchase': { as: 'lead', async go(g) {
    await g.open('/')
    g.step(); await g.menu('Purchase requests'); await g.press(g.button('Request a purchase'))
    await askFor(g)
    g.step(); await g.look(g.p.locator('tbody tr').first())
  } },
  'ask-purchase-supplies': { as: 'supervisor', async go(g) {
    await g.open('/supplies')
    g.step(); await g.action('Request a purchase')
    await askFor(g)
    await g.look()
  } },
}

if (!CHECK) for (const g of ALL_GUIDES) if (!ONLY || ONLY.includes(g.id)) { rmSync(`${OUT}/${g.id}`, { recursive: true, force: true }); mkdirSync(`${OUT}/${g.id}`, { recursive: true }) }
const failed = []
const todo = ALL_GUIDES.filter((g) => !ONLY || ONLY.includes(g.id))
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let guide = todo.shift(); guide; guide = todo.shift()) {
    const { id } = guide
    try {
      if (!WALKS[id]) throw new Error('it has no walk in scripts/guide-pictures.mjs')
      const shots = {}
      for (const device of Object.keys(DEVICES)) shots[device] = await walk(id, device).catch((e) => { throw new Error(`on a ${device}, ${e.message}`) })
      const places = `${OUT}/${id}/places.json`
      if (CHECK) {
        const was = existsSync(places) ? JSON.parse(readFileSync(places, 'utf8')) : null
        const shape = (s) => JSON.stringify(Object.keys(DEVICES).map((d) => s?.[d]?.cues.map((c) => [c.step, c.press])))
        if (shape(was) !== shape(shots)) throw new Error('its pictures are from before the walk changed: take them again')
      } else writeFileSync(places, JSON.stringify(shots))
      console.log(`ok    ${id}`)
    } catch (e) { failed.push(id); console.log(`FAIL  ${id}: ${e.message}`) }
  }
}))

// Every kind of account reaches its own list: the page guard has a rule of its own for some of them.
if (!ONLY) await Promise.all(['manager', 'supervisor', 'lead', 'supplies', 'viewer'].map(async (as) => {
  const context = await browser.newContext()
  try {
    await context.addCookies(await signIn(as))
    const { user } = await (await context.request.get(`${BASE}/api/auth/me`)).json()
    const p = await context.newPage()
    await p.goto(`${BASE}/how-to`)
    const links = p.locator('a[href^="/how-to/"]')
    await links.first().waitFor({ timeout: 15_000 })
    const there = (await links.evaluateAll((all) => all.map((a) => a.getAttribute('href').split('/').pop()))).sort().join()
    const wanted = guidesFor(user).flatMap((g) => g.guides.map((x) => x.id)).sort().join()
    if (there !== wanted) throw new Error(`it shows ${there} instead of ${wanted}`)
    console.log(`ok    the list, as ${as}: ${wanted.split(',').length} guides`)
  } catch (e) { failed.push(as); console.log(`FAIL  the list, as ${as}: ${e.message}`) }
  await context.close()
}))
await browser.close()
if (failed.length) { console.log(`\nA guide no longer matches the app. Change its steps (utils/howToGuides.ts) and its walk (scripts/guide-pictures.mjs), then take its pictures again: docs/HOW-TO-GUIDES.md.`); process.exit(1) }
