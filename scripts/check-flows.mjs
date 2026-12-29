/**
 * The Supplies jobs a mistake would hurt most, done in a real browser: counting through
 * lost Wi-Fi, ordering exactly what's on screen, a number changed days later. Part of
 * `npm run check`; on its own against a running app with the mock site:
 *
 *   node scripts/check-flows.mjs --base http://localhost:3005
 *
 * It changes the mock site's data (npm run seed:supplies builds it again).
 */
import { existsSync } from 'node:fs'

const at = process.argv.indexOf('--base')
const BASE = at > 0 ? process.argv[at + 1] : 'http://localhost:3000'
const { chromium } = await import('playwright-core').catch(() => { console.error('Run: npm i --no-save playwright-core'); process.exit(1) })
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => existsSync(p))
const browser = await chromium.launch({ executablePath, headless: true })

let failed = 0
const say = (what, ok, detail = '') => {
  if (!ok) failed++
  console.log(`  ${ok ? 'ok      ' : 'NOT OK  '}${what}${detail ? ` (${detail})` : ''}`)
}
let people = 0
const signIn = async (phone, email = 'supplies@mock.dc.example.com') => {
  const context = await browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: !!phone, hasTouch: !!phone,
    extraHTTPHeaders: { 'x-real-ip': `10.70.0.${++people}` },
  })
  await context.request.post(`${BASE}/api/auth/login`, { data: { email, password: 'testpass123' } })
  const page = await context.newPage()
  page.on('pageerror', (e) => say('no script errors', false, e.message.split('\n')[0]))
  return { page, context }
}
const settle = (page, ms = 900) => page.waitForTimeout(ms)
const openVendor = async (page, name) => {
  await page.goto(`${BASE}/supplies?tab=count`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.getByRole('button', { name: new RegExp(name) }).click()
  await settle(page, 300)
}
const box = (page, i) => page.locator('[data-count-box] input').nth(i)
const type = async (input, value) => { await input.fill(value); await input.press('Enter') }
/** Type a count and press Enter; if it was counted on an earlier day, say it's a typo. */
const enterCount = async (page, input, value) => {
  await type(input, value)
  await settle(page, 300)
  const typo = page.getByRole('button', { name: /^Fixing/ })
  if (await typo.count()) await typo.click()
}
const onDevice = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('kept:')).length)

const countingWithoutWifi = async () => {
  const { page, context } = await signIn('phone')
  await openVendor(page, 'CleanSource')
  await context.setOffline(true)
  await type(box(page, 0), '31')
  await settle(page)
  say('count: Enter moves to the next box', await box(page, 1).evaluate((e) => e === document.activeElement))
  await type(box(page, 1), '7')
  await settle(page)
  say('count: offline, it says what is waiting', await page.getByText('2 waiting to save').isVisible())
  say('count: and keeps it on the device', (await onDevice(page)) === 1)
  await context.setOffline(false)
  await settle(page, 2500)
  say('count: back online, it sends by itself', !(await page.getByText('waiting to save').isVisible()) && (await onDevice(page)) === 0)
  const third = await box(page, 2).getAttribute('id')
  await context.setOffline(true)
  await type(box(page, 2), '12')
  await settle(page)
  await context.setOffline(false)
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /CleanSource/ }).click()
  await settle(page)
  say('count: typed offline, then the page reloaded: still there', (await page.locator(`#${third}`).inputValue()) === '12')
  await type(box(page, 3), '1.234')
  await settle(page, 300)
  say('count: a number that can\'t be saved says why', await page.getByText('At most 2 decimal places').isVisible())
}

const orderingWhatIsOnScreen = async () => {
  const { page } = await signIn()
  await page.goto(`${BASE}/supplies?tab=orders&view=to-order`, { waitUntil: 'networkidle', timeout: 60000 })
  const card = page.locator('section[aria-label^="To order from"]').first()
  const input = card.locator('input[type=number]').first()
  let down = true, sent = null
  await page.route('**/api/supply-order-suggestions/*', (r) => r.request().method() === 'PUT' && down
    ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Server trouble"}' }) : r.continue())
  await page.route('**/place', (r) => {
    sent = JSON.parse(r.request().postData())
    return r.fulfill({ status: 409, contentType: 'application/json', body: '{"message":"Refused for the check"}' })
  })
  await input.fill('50')
  await card.getByRole('button', { name: 'Review and place' }).click()
  await settle(page)
  say('order: a quantity that didn\'t save stops it', await card.getByText("A quantity hasn't saved").isVisible() && !(await page.locator('[role=dialog]').count()))
  down = false
  await card.getByRole('button', { name: 'Retry' }).click()
  await settle(page)
  await card.getByRole('button', { name: 'Review and place' }).click()
  await settle(page, 500)
  const dialog = page.locator('[role=dialog]')
  say('order: the window shows the new quantity', /\b50\b/.test(await dialog.innerText()))
  await dialog.getByRole('button', { name: 'Place order' }).click()
  await settle(page, 500)
  say('order: it carries its own id, so a repeat makes one order', /^[0-9a-f-]{36}$/.test(sent?.request_id ?? ''))
  say('order: a refusal shows in the window', await dialog.getByText('Refused for the check').isVisible())
}

const tabsAgree = async () => {
  const { page } = await signIn()
  const toOrder = async () => Number(/(\d+)/.exec(await page.getByRole('button', { name: /^To order/ }).first().innerText())?.[1])
  await page.goto(`${BASE}/supplies?tab=orders&view=to-order`, { waitUntil: 'networkidle', timeout: 60000 })
  const before = await toOrder()
  await page.getByRole('button', { name: 'Count', exact: true }).click()
  await page.waitForLoadState('networkidle')
  await page.getByRole('button', { name: /Summit Industrial/ }).click()
  await settle(page, 300)
  await type(box(page, 0), '0')
  await settle(page)
  await page.getByRole('button', { name: 'Orders', exact: true }).click()
  await settle(page, 1200)
  const after = await toOrder()
  say('tabs: what was just counted low is on Orders, no reload', after === before + 1, `${before}, then ${after}`)
  await page.goBack()
  await settle(page, 400)
  say('tabs: Back goes to the tab before', /tab=count/.test(page.url()))
}

const changedDaysLater = async () => {
  const { page, context } = await signIn('phone')
  await openVendor(page, 'Great Lakes')
  const { today, counts } = await context.request.get(`${BASE}/api/supply-counts`).then((r) => r.json())
  const { lines } = await context.request.get(`${BASE}/api/supply-counts/${counts[0].id}`).then((r) => r.json())
  const id = (await box(page, 1).getAttribute('id')).replace('count-', '')
  if (lines.find((l) => l.id === id).stock_on >= today) return say('count: a change on a later day (skipped: the mock count is from today)', true)
  const was = await box(page, 1).inputValue()
  await type(box(page, 1), '9')
  await settle(page, 500)
  const dialog = page.locator('[role=dialog]')
  say('count: a change on a later day asks "typo, or counted again?"', /counted again/i.test(await dialog.innerText()))
  say('count: with the question in front, not the next box', await dialog.evaluate((d) => d.contains(document.activeElement)))
  await page.keyboard.press('Escape')
  await settle(page, 300)
  say('count: Escape puts the old number back', (await box(page, 1).inputValue()) === was)
  // Typed, then straight to Next vendor: the question comes first, and the number isn't dropped.
  await box(page, 1).fill('9')
  await press(page, page.getByRole('button', { name: /^(Next vendor|All vendors)$/ }).last())
  await settle(page, 500)
  say('count: Next vendor waits for the answer', /counted again/i.test((await dialog.count()) ? await dialog.innerText() : ''))
  if (await dialog.count()) await page.keyboard.press('Escape')
}

const receiveKeepsWhatWasTyped = async () => {
  const { page } = await signIn()
  await page.goto(`${BASE}/supplies?tab=orders&view=on-the-way`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.getByRole('button', { name: /^Receive the/ }).first().click()
  const input = page.locator('[role=dialog] input[type=number]').first()
  await input.fill('0')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await settle(page, 2000)
  say('orders: back from another app, the delivery being typed is as it was', (await input.inputValue()) === '0', await input.inputValue())
}

/** Press and hold as long as a finger does: something that moves in between loses the press. */
const press = async (page, button) => {
  const b = await button.boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(150)
  await page.mouse.up()
}

const buttonsStayPut = async () => {
  const { page } = await signIn('phone')
  const vendor = () => page.getByLabel('Vendor', { exact: true }).inputValue()
  let pressed = 0, taken = 0
  await openVendor(page, 'Summit')
  for (let i = 0; i < 4; i++) {
    const before = await vendor()
    const empty = await page.locator('[data-count-box] input').evaluateAll((all) => all.findLastIndex((e) => !e.value))
    const next = page.getByRole('button', { name: 'Next vendor' })
    if (!(await next.count())) break
    if (empty >= 0) await box(page, empty).fill(String(20 + i))
    pressed++
    await press(page, next)
    await settle(page, 500)
    if ((await vendor()) !== before) taken++
  }
  say('count: Next vendor right after typing works every time', pressed >= 2 && taken === pressed, `${taken} of ${pressed}`)
  await page.goto(`${BASE}/supplies?tab=orders&view=to-order`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.locator('section[aria-label^="To order from"] input[type=number]').first().fill('30')
  await press(page, page.getByRole('button', { name: 'Review and place' }).first())
  await settle(page, 1500)
  say('orders: Review and place right after typing opens the order', (await page.locator('[role=dialog]').count()) === 1)
}

const datesTypedByHand = async () => {
  const { page } = await signIn()
  await page.goto(`${BASE}/supplies?tab=orders&view=on-the-way`, { waitUntil: 'networkidle', timeout: 60000 })
  const saved = []
  page.on('request', (r) => { if (r.method() === 'PUT' && r.url().includes('/api/supply-orders/')) saved.push(JSON.parse(r.postData()).confirmed_arrival) })
  say('orders: the date is only text until Change is pressed', !(await page.locator('input[type=date]').count()))
  await page.getByRole('button', { name: /the expected date of the/ }).nth(2).click()
  const input = page.locator('input[type=date]')
  const year = new Date().getFullYear() + 1
  await input.click({ position: { x: 14, y: 12 } })
  await page.keyboard.type(`1228${year}`, { delay: 120 })
  await settle(page, 1300)
  say('orders: a date typed by hand waits until it is finished', saved.length === 0, saved.join(', '))
  await page.keyboard.press('Enter')
  await settle(page)
  say('orders: then exactly that date is saved, once', saved.length === 1 && saved[0] === `${year}-12-28`, saved.join(', '))
  say('orders: and its box closes', !(await input.count()) && await page.getByText(/^Mon, Dec 28|^Tue, Dec 28/).first().isVisible())
  await page.getByRole('button', { name: /the expected date of the/ }).first().click()
  await page.keyboard.press('Escape')
  await settle(page, 300)
  say('orders: Escape closes it and saves nothing', !(await input.count()) && saved.length === 1)
}

/** The Overview's four numbers each open the tab that has them, and what Needs attention counted is on top there. */
const overviewOpensTheWork = async () => {
  const { page, context } = await signIn(false, 'supervisor@mock.dc.example.com')
  const tile = (name) => page.locator('button.panel', { hasText: name })
  // A filter left on Stock must not hide what the tile counted.
  await page.goto(`${BASE}/supplies?tab=supplies&view=stock`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.getByLabel('Find a supply').fill('zzz')
  await page.getByRole('button', { name: 'Overview', exact: true }).click()
  await tile('Needs attention').waitFor()
  await page.waitForLoadState('networkidle')
  const said = Number(/(\d+) suppl/.exec(await tile('Needs attention').innerText())?.[1] ?? 0)
  await tile('Needs attention').click()
  await page.locator('table [role=img]').first().waitFor({ timeout: 8000 })
  const { supplies } = await context.request.get(`${BASE}/api/supply-outlook`).then((r) => r.json())
  const urgent = supplies.filter((s) => ['critical', 'order_now'].includes(s.status)).map((s) => s.name).sort()
  const top = (await page.locator('table tbody th a').allInnerTexts()).slice(0, urgent.length).sort()
  say('overview: Needs attention opens Stock with exactly those on top', said > 0 && said === urgent.length && top.join() === urgent.join(), `${said} said, ${urgent.length} there`)
  for (const [name, where] of [['Weekly count', 'tab=count'], ['Deliveries', 'view=on-the-way'], ['Requests', 'view=requests']]) {
    await page.goto(`${BASE}/supplies`, { waitUntil: 'networkidle' })
    await tile(name).click()
    await settle(page, 300)
    say(`overview: ${name} opens its tab`, page.url().includes(where), page.url())
  }
  await page.goto(`${BASE}/supplies`, { waitUntil: 'networkidle' })
  const late = Number(/(\d+) late/.exec(await tile('Deliveries').innerText())?.[1] ?? 0)
  await tile('Deliveries').click()
  await page.locator('table tbody tr').first().waitFor()
  const rows = await page.locator('table tbody tr').allInnerTexts()
  say('orders: as many late as the Overview says, and first', late > 0 && rows.filter((t) => /days? late/.test(t)).length === late && rows.slice(0, late).every((t) => /days? late/.test(t)), `${late} on the Overview`)
}

const newerNumbersStand = async () => {
  const [mine, theirs] = [await signIn('phone'), await signIn(false, 'supervisor@mock.dc.example.com')]
  await openVendor(mine.page, 'SafeHands')
  const input = box(mine.page, 4)
  const id = (await input.getAttribute('id')).replace('count-', '')
  const api = (path) => theirs.context.request.get(`${BASE}${path}`).then((r) => r.json())
  const count = (await api('/api/supply-counts')).counts[0].id
  await mine.context.setOffline(true)
  await enterCount(mine.page, input, '5')
  await settle(mine.page)
  await theirs.context.request.put(`${BASE}/api/supply-counts/${count}/lines/${id}`, { data: { counted_qty: 7 } })
  await mine.context.setOffline(false)
  await settle(mine.page, 2500)
  const now = (await api(`/api/supply-counts/${count}`)).lines.find((l) => l.id === id)
  say("count: a number typed offline doesn't replace a newer one", now.counted_qty === 7, String(now.counted_qty))
  say('count: and it says whose is newer', await mine.page.getByText('Counted as 7 by Chris Alvarez').isVisible())
  await mine.page.getByRole('button', { name: 'Undo' }).click()
  say('count: Undo shows the newer number', (await input.inputValue()) === '7')
}

const slowRefresh = async () => {
  const { page } = await signIn('phone')
  await openVendor(page, 'Lakeshore')
  let slow = false
  await page.route(/\/api\/supply-counts\/[0-9a-f-]{36}$/, async (r) => {
    if (!slow || r.request().method() !== 'GET') return r.continue()
    const answer = await r.fetch()
    await new Promise((ok) => setTimeout(ok, 1500))
    return r.fulfill({ response: answer })
  })
  slow = true
  const was = await box(page, 3).inputValue()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await settle(page, 200)
  const value = String(Number(was || 0) + 1)
  await enterCount(page, box(page, 3), value)
  await settle(page, 2500)
  say('count: a slow refresh doesn\'t undo what was just saved', (await box(page, 3).inputValue()) === value)
}

const batteryFollowsTheSetting = async () => {
  const { page } = await signIn(false, 'supervisor@mock.dc.example.com')
  await page.goto(`${BASE}/supplies?tab=supplies`, { waitUntil: 'networkidle', timeout: 60000 })
  /** Every battery on screen, as [bars, working days it lasts]. */
  const read = () => page.locator('table [role=img]').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label').match(/^(\d) of 4 bars\. (?:Out now|Lasts (\d+))/)).filter(Boolean).map((m) => [Number(m[1]), Number(m[2] ?? 0)]))
  const right = (list, weeks) => list.length > 10 && list.every(([bars, days]) => bars === Math.min(4, Math.ceil(days / (weeks * 5))))
  say('stock: each battery bar is a week', right(await read(), 1))
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Each battery bar on Stock is').selectOption('2')
  await settle(page, 1500)
  say('stock: Settings says what a full battery is', await page.getByText('is 8 weeks of stock or more').isVisible())
  await page.getByRole('button', { name: 'Done' }).click()
  say('stock: the batteries follow the setting at once', right(await read(), 2))
}

/** A supervisor makes a View only account with one page; that person gets the page, and nothing to press on it. */
const viewOnlyFromScratch = async () => {
  const { page: boss } = await signIn(null, 'supervisor@mock.dc.example.com')
  await boss.goto(`${BASE}/settings?tab=users`, { waitUntil: 'networkidle' })
  await boss.getByRole('button', { name: '+ Create user' }).click()
  const email = `look.${Date.now()}@mock.dc.example.com`
  await boss.locator('#new-user-email').fill(email)
  await boss.locator('#new-user-password').fill('testpass123')
  await boss.locator('#new-user-name').fill('Lou Looker')
  await boss.locator('#new-user-role').selectOption('viewer')
  const create = boss.getByRole('button', { name: 'Create user', exact: true })
  say('view only: no page ticked, no account', await create.isDisabled())
  await boss.getByLabel(/^Supplies/).check()
  await create.click()
  await boss.getByText('Lou Looker').waitFor({ timeout: 8000 })
  await boss.locator('tr', { hasText: 'Lou Looker' }).getByRole('button', { name: 'Edit' }).click()
  say('view only: Edit shows what they have', await boss.getByRole('dialog').getByLabel(/^Supplies/).isChecked() && !(await boss.getByRole('dialog').getByLabel(/^Schedule/).isChecked()))
  await boss.keyboard.press('Escape')
  say('one i explains the roles, beside the Role heading', await boss.getByRole('button', { name: 'What each role can do' }).count() === 1)

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, extraHTTPHeaders: { 'x-real-ip': `10.70.0.${++people}` } })
  const page = await context.newPage()
  const refused = []
  page.on('response', (r) => { if (r.status() === 403) refused.push(r.url().replace(BASE, '')) })
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[type=password]').fill('testpass123')
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/supplies/, { timeout: 15000 }).catch(() => {})
  say('view only: signs in straight to the one page', new URL(page.url()).pathname === '/supplies', page.url())
  const saves = /^(Receive|New order|Settings|Request a purchase|Add |Start |Edit |Change|Review and place|Take |Mark |Decline|Correct|Cancel |Reactivate|Cases)/
  const found = []
  for (const q of ['', '?tab=count', '?tab=orders&view=to-order', '?tab=orders&view=on-the-way', '?tab=orders&view=requests', '?tab=supplies', '?tab=supplies&view=setup', '?tab=supplies&view=vendors', '?tab=reports']) {
    await page.goto(`${BASE}/supplies${q}`, { waitUntil: 'networkidle' })
    for (const b of await page.getByRole('button', { name: saves }).allInnerTexts()) found.push(`${q || 'overview'}: ${b}`)
    if (await page.locator('input[type=number], input[type=date]').count()) found.push(`${q || 'overview'}: a box`)
  }
  say('view only: nothing to press or type in on any tab', !found.length, found.slice(0, 4).join('; '))
  say('view only: the pages ask for nothing they may not have', !refused.length, refused.slice(0, 3).join(' '))
  for (const path of ['/', '/details', '/employee-overview', '/schedule/tomorrow', '/pto-calendar', '/display']) {
    await page.goto(BASE + path, { waitUntil: 'networkidle' })
    const now = new URL(page.url()).pathname
    if (now !== '/supplies') say(`view only: ${path} goes back to Supplies`, false, now)
  }
  say('view only: every other address goes back to it', true)
}

// First, while the mock site is as it was made: the others change it.
await overviewOpensTheWork().catch((e) => say('overviewOpensTheWork', false, e.message.split('\n')[0]))
await Promise.all([viewOnlyFromScratch, countingWithoutWifi, orderingWhatIsOnScreen, tabsAgree, changedDaysLater, datesTypedByHand, newerNumbersStand, slowRefresh, receiveKeepsWhatWasTyped, batteryFollowsTheSetting].map((flow) =>
  flow().catch((e) => say(flow.name, false, e.message.split('\n')[0]))))
// By itself: it walks through the vendors the others are counting.
await buttonsStayPut().catch((e) => say('buttonsStayPut', false, e.message.split('\n')[0]))
await browser.close()
process.exit(failed ? 1 : 0)
