/**
 * The jobs a mistake would hurt most, done in a real browser: counting supplies through
 * lost Wi-Fi, ordering exactly what's on screen, a number changed days later, and typing
 * staffing targets and required assignments. Part of `npm run check`; on its own against a running app with the mock site:
 *
 *   node scripts/check-flows.mjs --base http://localhost:3005
 *
 * It changes the mock site's data (npm run seed:supplies builds it again).
 */
import { existsSync } from 'node:fs'
import { freemem } from 'node:os'

const at = process.argv.indexOf('--base')
const BASE = at > 0 ? process.argv[at + 1] : 'http://localhost:3000'
const pw = process.argv.indexOf('--password')
/** The Super Admin's, for the side menu's list of every site: scripts/check.mjs makes that account. */
const ADMIN_PASSWORD = pw > 0 ? process.argv[pw + 1] : 'admin123'
const { chromium } = await import('playwright-core').catch(() => { console.error('Run: npm i --no-save playwright-core'); process.exit(1) })
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => existsSync(p))
const browser = await chromium.launch({ executablePath, headless: true })

let failed = 0
const say = (what, ok, detail = '') => {
  if (!ok) failed++
  console.log(`  ${ok ? 'ok      ' : 'NOT OK  '}${what}${detail ? ` (${detail})` : ''}`)
}
let people = 0
const signIn = async (phone, email = 'supplies@mock.dc.example.com', password = 'testpass123') => {
  const context = await browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: !!phone, hasTouch: !!phone,
    extraHTTPHeaders: { 'x-real-ip': `10.70.0.${++people}` },
  })
  await context.request.post(`${BASE}/api/auth/login`, { data: { email, password }, maxRetries: 2 })
  const page = await context.newPage()
  page.on('pageerror', (e) => say('no script errors', false, e.message.split('\n')[0]))
  return { page, context }
}
const settle = (page, ms = 900) => page.waitForTimeout(ms)
/** Is it on the page, given a moment to get there. */
const seen = (locator) => locator.first().waitFor({ timeout: 5000 }).then(() => true, () => false)
/** Waits for it to come true, 10 seconds at most: on a busy computer one save can take four. */
const comesTrue = async (is) => {
  for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await is()) return true
  return false
}
/** Press a vendor in the count; the counted ones are folded away. */
const toVendor = async (page, name) => {
  const row = page.getByRole('button', { name: new RegExp(name) })
  await page.getByText(/^(Left to count|Nothing left to order|Now place the orders)/).first().waitFor()
  if (!(await row.count())) await page.getByRole('button', { name: /^Show the vendors counted/ }).click()
  await row.click()
}
const openVendor = async (page, name) => {
  await page.goto(`${BASE}/supplies?tab=count`, { waitUntil: 'networkidle', timeout: 60000 })
  await toVendor(page, name)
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
  say('count: back online, it sends by itself', await comesTrue(async () => !(await page.getByText('waiting to save').isVisible()) && (await onDevice(page)) === 0))
  const third = await box(page, 2).getAttribute('id')
  await context.setOffline(true)
  await type(box(page, 2), '12')
  await settle(page)
  await context.setOffline(false)
  await page.reload({ waitUntil: 'networkidle' })
  await toVendor(page, 'CleanSource')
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
  await card.getByRole('button', { name: 'Order placed' }).click()
  await settle(page)
  say('order: a quantity that didn\'t save stops it', await card.getByText("A quantity hasn't saved").isVisible() && !(await page.locator('[role=dialog]').count()))
  down = false
  await card.getByRole('button', { name: 'Retry' }).click()
  await settle(page)
  await card.getByRole('button', { name: 'Order placed' }).click()
  await settle(page, 500)
  const dialog = page.locator('[role=dialog]')
  say('order: the window shows the new quantity', /\b50\b/.test(await dialog.innerText()))
  const year = new Date().getFullYear() + 1
  say('order: the window says what runs out first', await dialog.getByText(/^(Runs out first|Out now): /).isVisible())
  await dialog.getByLabel('Expected delivery').fill(`${year}-12-28`)
  say('order: a delivery date after that says so', await dialog.getByText(/^(Too late|Out now): /).isVisible())
  await dialog.getByRole('button', { name: 'Order placed' }).click()
  await settle(page, 500)
  say('order: it goes with the delivery date typed', sent?.confirmed_arrival === `${year}-12-28`, String(sent?.confirmed_arrival))
  say('order: it carries its own id, so a repeat makes one order', /^[0-9a-f-]{36}$/.test(sent?.request_id ?? ''))
  say('order: a refusal shows in the window', await dialog.getByText('Refused for the check').isVisible())
}

const tabsAgree = async () => {
  const { page } = await signIn()
  // This vendor's lines, not the tab's total: the jobs beside this one change other vendors.
  const toOrder = () => page.locator('section[aria-label^="To order from Summit"] li').count()
  await page.goto(`${BASE}/supplies?tab=orders&view=to-order`, { waitUntil: 'networkidle', timeout: 60000 })
  const before = await toOrder()
  await page.getByRole('button', { name: 'Count', exact: true }).click()
  await page.waitForLoadState('networkidle')
  await toVendor(page, 'Summit Industrial')
  await settle(page, 300)
  const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/supply-counts/due/'), { timeout: 15000 })
  await type(box(page, 0), '0')
  await saved
  await settle(page, 300)
  await page.getByRole('button', { name: 'Orders', exact: true }).click()
  await comesTrue(async () => (await toOrder()) === before + 1)
  const after = await toOrder()
  say('tabs: what was just counted low is on Orders, no reload', after === before + 1, `${before}, then ${after}`)
  await page.goBack()
  await settle(page, 400)
  say('tabs: Back goes to the tab before', /tab=count/.test(page.url()))
}

const changedDaysLater = async () => {
  const { page, context } = await signIn('phone')
  await openVendor(page, 'Great Lakes')
  const { today } = await context.request.get(`${BASE}/api/supply-counts`).then((r) => r.json())
  const { lines } = await context.request.get(`${BASE}/api/supply-counts/this-week`).then((r) => r.json())
  const id = (await box(page, 1).getAttribute('id')).replace('count-', '')
  if (lines.find((l) => l.supply_id === id).stock_on >= today) return say('count: a change on a later day (skipped: the mock count is from today)', true)
  const was = await box(page, 1).inputValue()
  await type(box(page, 1), '9')
  await settle(page, 500)
  const dialog = page.locator('[role=dialog]')
  say('count: a change on a later day asks "typo, or counted again?"', /counted again/i.test(await dialog.innerText()))
  say('count: with the question in front, not the next box', await dialog.evaluate((d) => d.contains(document.activeElement)))
  await page.keyboard.press('Escape')
  await settle(page, 300)
  say('count: Escape puts the old number back', (await box(page, 1).inputValue()) === was)
  // Typed, then straight to All vendors: the question comes first, and the number isn't dropped.
  await box(page, 1).fill('9')
  await press(page, page.getByRole('button', { name: 'All vendors' }))
  await settle(page, 500)
  say('count: All vendors waits for the answer', /counted again/i.test((await dialog.count()) ? await dialog.innerText() : ''))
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
  // The mouse only reaches what is on the screen.
  await button.scrollIntoViewIfNeeded()
  const b = await button.boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(150)
  await page.mouse.up()
}

const buttonsStayPut = async () => {
  const { page } = await signIn('phone')
  await page.goto(`${BASE}/supplies?tab=count`, { waitUntil: 'networkidle', timeout: 60000 })
  const left = (await page.getByRole('button', { name: /\d+ of \d+ ?›?$/ }).filter({ hasNotText: '✓' }).allInnerTexts()).map((t) => t.split('\n')[0]).slice(0, 3)
  let taken = 0
  for (const [i, name] of left.entries()) {
    await openVendor(page, name)
    const empty = await page.locator('[data-count-box] input').evaluateAll((all) => all.findLastIndex((e) => !e.value))
    const saved = page.waitForResponse((r) => r.request().method() === 'PUT' && r.url().includes('/supply-counts/due/') && r.ok(), { timeout: 10000 }).then(() => true, () => false)
    await box(page, empty).fill(String(20 + i))
    await press(page, page.getByRole('button', { name: 'All vendors' }))
    if (await seen(page.getByText('Left to count')) && await saved) taken++
  }
  say('count: All vendors right after typing works every time', left.length >= 2 && taken === left.length, `${taken} of ${left.length}`)
  await page.goto(`${BASE}/supplies?tab=orders&view=to-order`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.locator('section[aria-label^="To order from"] input[type=number]').first().fill('30')
  await press(page, page.getByRole('button', { name: 'Order placed' }).first())
  await settle(page, 1500)
  say('orders: Order placed right after typing opens the order', (await page.locator('[role=dialog]').count()) === 1)
}

/** The rest counted elsewhere, the last one here, found by name: then the page says what to order. */
const finishingTheCount = async () => {
  const { page, context } = await signIn('phone')
  const api = (path) => context.request.get(`${BASE}${path}`).then((r) => r.json())
  const { due_date: due, lines } = await api('/api/supply-counts/this-week')
  const [last, ...rest] = lines.filter((l) => l.counted_qty == null)
  for (const l of rest) await context.request.put(`${BASE}/api/supply-counts/due/${due}/${l.supply_id}`, { data: { counted_qty: l.min_qty } })
  await page.goto(`${BASE}/supplies?tab=count`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.getByLabel('Find a supply').fill(last.supply_name)
  say('count: Find shows its box, whoever the vendor is, and no expected number', await seen(page.locator(`#count-${last.supply_id}`)) && !(await page.getByText(/expected/i).count()))
  await type(page.locator(`#count-${last.supply_id}`), '0')
  say('count: the last number finishes it and the orders come up', await seen(page.getByText("This week's count is done")) && await seen(page.getByText('Now place the orders')))
  const now = (await api('/api/supply-counts/this-week')).lines.filter((l) => l.to_order_qty).length
  say('count: with every supply it says to order', await page.getByRole('link', { name: `Order ${now} supplies` }).isVisible(), String(now))
  await page.getByRole('button', { name: 'Correct a number' }).click()
  await page.getByLabel('Find a supply').fill(last.supply_name)
  say('count: and a number can still be corrected', (await page.locator(`#count-${last.supply_id}`).inputValue()) === '0')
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
  say('orders: a moved date says what it was first', await page.getByText(/^moved from \w{3}, /).count() > 0)
  say('orders: and its box closes', await comesTrue(async () => !(await input.count()) && await page.getByText(/^\w{3}, Dec 28/).first().isVisible()))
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
  const { due_date: due } = await api('/api/supply-counts')
  await mine.context.setOffline(true)
  await enterCount(mine.page, input, '5')
  await settle(mine.page)
  await theirs.context.request.put(`${BASE}/api/supply-counts/due/${due}/${id}`, { data: { counted_qty: 7 } })
  await mine.context.setOffline(false)
  await settle(mine.page, 2500)
  const now = (await api('/api/supply-counts/this-week')).lines.find((l) => l.supply_id === id)
  say("count: a number typed offline doesn't replace a newer one", now.counted_qty === 7, String(now.counted_qty))
  say('count: and it says whose is newer', await mine.page.getByText('Counted as 7 by Chris Alvarez').isVisible())
  await mine.page.getByRole('button', { name: 'Undo' }).click()
  say('count: Undo shows the newer number', (await input.inputValue()) === '7')
}

const slowRefresh = async () => {
  const { page } = await signIn('phone')
  await openVendor(page, 'Lakeshore')
  let slow = false
  await page.route('**/api/supply-counts/this-week', async (r) => {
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
  const lasts = (await read()).map(([, days]) => days)
  say('stock: the lowest stock is first', lasts.every((d, i) => !i || d >= lasts[i - 1]), lasts.slice(0, 8).join(', '))
  // The color is the bars, whatever is on order; hovering says whether an order is in.
  const seen = await page.locator('table [role=img]').evaluateAll((all) => all.map((e) => ({ bars: Number(e.title[0]), color: ['red', 'orange', 'green'].find((c) => e.firstElementChild.className.includes(`border-${c}`)), title: e.title })))
  const wrong = seen.filter((b) => b.color !== (b.bars <= 1 ? 'red' : b.bars === 2 ? 'orange' : 'green'))
  say('stock: the color is what is on site, orders or not', seen.some((b) => b.color === 'red' && /An order is in: .*(due|expected|late)/.test(b.title)) && !wrong.length, wrong.slice(0, 2).map((b) => b.title).join('; '))
  say('stock: hovering says whether an order is in', seen.every((b) => /An order is in: |No order is in\./.test(b.title)))
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Each battery bar on Stock is').selectOption('2')
  await settle(page, 1500)
  say('stock: Settings says what a full battery is', await page.getByText('is 8 weeks of stock or more').isVisible())
  await page.getByRole('button', { name: 'Done' }).click()
  say('stock: the batteries follow the setting', await comesTrue(async () => right(await read(), 2)))
}

/** A supervisor makes a View only account with one page; that person gets the page, and nothing to press on it. */
const viewOnlyFromScratch = async () => {
  const { page: boss } = await signIn(null, 'supervisor@mock.dc.example.com')
  await boss.goto(`${BASE}/users`, { waitUntil: 'networkidle' })
  await boss.getByRole('button', { name: 'Add user', exact: true }).click()
  const email = `look.${Date.now()}@mock.dc.example.com`
  await boss.locator('#new-user-email').fill(email)
  await boss.locator('#new-user-password').fill('testpass123')
  await boss.locator('#new-user-name').fill('Lou Looker')
  say('users: a supervisor can pick a Team Lead, coordinator or kiosk, not a Supervisor', (await boss.locator('#new-user-role option:not([disabled])').evaluateAll((all) => all.map((o) => o.value))).join() === 'team_lead,supplies_coordinator,viewer,kiosk')
  await boss.locator('#new-user-role').selectOption('viewer')
  const create = boss.getByRole('dialog').getByRole('button', { name: 'Add user', exact: true })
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
  await page.waitForURL((u) => u.pathname === '/', { timeout: 15000 }).catch(() => {})
  say('view only: signs in to Home', new URL(page.url()).pathname === '/' && await page.locator('.home-scene').count() === 1, page.url())
  const saves = /^(Receive\b|New order|Settings|Request a purchase|Add |Start |Edit |Change|Order placed|Not coming|Cancel it|Take |Mark |Decline|Correct|Cancel |Reactivate|Cases)/
  const found = []
  for (const q of ['', '?tab=count', '?tab=orders&view=to-order', '?tab=orders&view=on-the-way', '?tab=orders&view=requests', '?tab=supplies', '?tab=supplies&view=setup', '?tab=supplies&view=vendors', '?tab=reports']) {
    await page.goto(`${BASE}/supplies${q}`, { waitUntil: 'networkidle' })
    for (const b of await page.getByRole('button', { name: saves }).allInnerTexts()) found.push(`${q || 'overview'}: ${b}`)
    if (await page.locator('input[type=number], input[type=date]').count()) found.push(`${q || 'overview'}: a box`)
  }
  say('view only: nothing to press or type in on any tab', !found.length, found.slice(0, 4).join('; '))
  say('view only: the pages ask for nothing they may not have', !refused.length, refused.slice(0, 3).join(' '))
  for (const path of ['/details', '/employee-overview', '/schedule/tomorrow', '/schedule/2030-01-07', '/schedule-old/2030-01-07', '/pto-calendar', '/display']) {
    await page.goto(BASE + path, { waitUntil: 'networkidle' })
    const now = new URL(page.url()).pathname
    if (now !== '/') say(`view only: ${path} goes back to Home`, false, now)
  }
  say('view only: every other address goes back to Home', true)
}

/** A Team Lead has purchase requests and the calendar; Supplies Management isn't on offer, and its address goes there. */
const teamLeadsAskForSupplies = async () => {
  const { page } = await signIn(null, 'lead@mock.dc.example.com')
  const refused = []
  page.on('response', (r) => { if (r.status() === 403) refused.push(r.url().replace(BASE, '')) })
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })
  say('team lead: starts on Home, and the menu has Purchase requests, not Supplies', new URL(page.url()).pathname === '/' && await page.getByRole('link', { name: 'Purchase requests' }).isVisible() && !(await page.getByRole('link', { name: 'Supplies' }).count()))
  for (const path of ['/supplies', '/supplies?tab=orders', '/supplies/00000000-0000-4000-8000-000000000000']) {
    await page.goto(BASE + path, { waitUntil: 'networkidle' })
    say(`team lead: ${path} goes to Purchase requests`, new URL(page.url()).pathname === '/purchase-requests', page.url())
  }
  say("team lead: what's coming in is there, and no way into Supplies", await page.getByText("What's coming in").first().isVisible() && !(await page.locator('a[href^="/supplies"]').count()))
  await page.getByRole('button', { name: 'Request a purchase' }).click()
  say('team lead: can ask for a purchase', await page.getByRole('dialog').isVisible())
  say('team lead: nothing was refused', !refused.length, refused.slice(0, 3).join(' '))
}

/** Create Schedule from the first look to Save, on made-up answers: nothing real is saved. */
const createASchedule = async () => {
  const { page } = await signIn(null, 'supervisor@mock.dc.example.com')
  const DAY = '2031-01-07' // a Tuesday
  const people = [['p1', 'Ann', 'Able'], ['p2', 'Bo', 'Baker'], ['p3', 'Cy', 'Cole']].map(([id, first_name, last_name]) => ({ id, first_name, last_name, shift_id: 's1', is_active: true }))
  const jobs = [['j1', 'Pick'], ['j2', 'Pack']].map(([id, name]) => ({ id, name, is_active: true, color_code: '#225588' }))
  const answers = {
    '/api/employees': people, '/api/job-functions': jobs,
    '/api/shifts': [{ id: 's1', name: 'Day', start_time: '08:00:00', end_time: '16:30:00', lunch_start: '12:00:00', lunch_end: '12:30:00', is_active: true }],
    '/api/staffing-targets': Array.from({ length: 8 }, (_, i) => ({ job_function_id: 'j1', hour_start: `${String(i + 8).padStart(2, '0')}:00:00`, headcount: 5 })),
    '/api/employees/training': [['p1', 'j1'], ['p1', 'j2'], ['p2', 'j1'], ['p3', 'j1']].map(([employee_id, job_function_id]) => ({ employee_id, job_function_id })),
    '/api/preferred-assignments': [{ id: 'r1', employee_id: 'p1', employee: people[0], job_function_id: 'j1', is_required: true, blocks: [{ start_time: '17:00:00', end_time: '18:00:00', job_function_id: 'j1' }] }],
    '/api/schedule/calendar': { today: '2031-01-06', next: DAY, closed_days: [], open_weekend: [] },
    [`/api/schedule/${DAY}`]: [{ id: 'old1' }, { id: 'old2' }],
    '/api/schedule/copy': { source_empty: true, rows: [], swapped: [] },
  }
  let targetsDown = true, savesDown = false, someoneElse = false
  const sent = [], copied = []
  await page.route((url) => url.pathname in answers || /^\/api\/(schedule|pto|shift-swaps|preferred-assignments)\//.test(url.pathname), (route) => {
    const request = route.request(), { pathname } = new URL(request.url())
    if (request.method() !== 'GET') {
      if (savesDown) return route.fulfill({ status: 500, json: { message: 'no database' } })
      if (someoneElse) { someoneElse = false; return route.fulfill({ status: 409, json: { statusCode: 409, message: 'changed', data: { saved_by: 'Dana Lee', saved_at: null } } }) }
      sent.push({ what: `${request.method()} ${pathname}`, body: JSON.parse(request.postData() ?? 'null') })
      if (pathname.endsWith('/r1')) answers['/api/preferred-assignments'][0].blocks = sent.at(-1).body.blocks
      return route.fulfill({ json: [] })
    }
    if (pathname === '/api/schedule/copy') copied.push(new URL(request.url()).searchParams.get('from'))
    if (targetsDown && pathname === '/api/staffing-targets') return route.fulfill({ status: 500, json: { message: 'no database' } })
    return route.fulfill({ json: answers[pathname] ?? [] })
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.goto(`${BASE}/schedule/tomorrow`, { waitUntil: 'networkidle' })
  say('create: opens on the next working day, and says it has a schedule', await seen(page.getByRole('heading', { name: 'Tue, Jan 7' })) && await seen(page.getByText('Already scheduled')))
  say('create: no Start empty for a day that has one', !(await page.getByRole('link', { name: 'Start empty' }).count()))

  // Dates that can't be scheduled.
  const date = page.locator('#schedule-date')
  await date.fill('2020-01-06')
  await date.blur()
  say('create: a day that has passed is refused, with the reason', await seen(page.getByText('That day has passed.')) && await button('Build schedule').isDisabled())
  await date.fill('')
  await date.blur()
  say('create: and so is no day at all', await seen(page.getByText('Pick a day first.')) && await button('Copy another day').isDisabled())
  await date.fill('2031-01-11')
  await date.blur()
  say('create: a closed Saturday says so', await seen(page.getByText('Not a working day')))
  await date.fill(DAY)
  await date.blur()

  // Something didn't load: nothing is built.
  await button('Build schedule').click()
  say('create: something not loaded stops it, by name', await seen(page.getByText("Couldn't load staffing targets")))
  targetsDown = false
  await button('Copy another day').click()
  say('create: copying an empty day says so', await seen(page.getByText("There's no schedule on Mon, Jan 6 to copy")))
  // A date typed digit by digit passes through the years 2, 20 and 203.
  answers['/api/schedule/copy'] = { source_empty: false, rows: [{ employee_id: 'p2', job_function_id: 'j1', shift_id: 's1', start_time: '08:00:00', end_time: '12:00:00' }], swapped: [], excluded: [], adjusted: [], inactive: [] }
  await page.locator('[role=alert] input[type=date]').click({ position: { x: 20, y: 15 } })
  await page.keyboard.type('01032031', { delay: 60 })
  await page.getByText('Not saved yet').waitFor()
  say('copy: a typed date is read when the typing stops, and shown before it is saved', (await page.locator('input[type=date]').inputValue()) === '2031-01-03' && copied.join() === '2031-01-06,2031-01-03' && !sent.length, copied.join())
  await button("Don't save").click()

  await button('Build schedule').click()
  await page.getByText('Not saved yet').waitFor()
  say('preview: one line on what is short', await seen(page.getByText('Up to 2 people short at 8 AM')))
  say('preview: everybody is on it, and nothing is saved', (await page.locator('li', { hasText: /Ann Able|Bo Baker|Cy Cole/ }).count()) >= 3 && !sent.length)
  await page.goBack()
  say('preview: the Back button goes to the day', await seen(button('Build schedule')))
  await button('Build schedule').click()
  await page.getByText('Not saved yet').waitFor()

  // Fix what it reported, in place, and come back to a day built again.
  say('preview: says what to fix, in plain times', await seen(page.getByText("Ann Able's required Pick, 5 to 6 PM, is outside their shift")))
  await button('Fix it').click()
  await page.getByText('Works 8 AM to 4:30 PM.').waitFor()
  const from = page.locator('input[type=time]').first(), to = page.locator('input[type=time]').nth(1)
  await button('Save').click()
  say('required: hours outside the shift are refused, with the shift', await seen(page.getByText('is outside Ann Able’s shift')) && !sent.length)
  await from.fill('08:00')
  await to.fill('12:00')
  await button('Add another time').click()
  await page.locator('input[type=time]').nth(2).fill('12:30')
  await page.locator('input[type=time]').nth(3).fill('16:30')
  await button('Save').click()
  say('required: a block with no job is said, not dropped', await seen(page.getByText('needs a start, an end and a job')) && !sent.length)
  await page.locator('fieldset select').nth(1).selectOption({ label: 'Pack' })
  await button('Save').click()
  await page.getByText('Not saved yet').waitFor()
  await settle(page, 1500)
  say('preview: built again after the fix, and it is gone', !(await page.getByText('To fix:').count()) && sent.length === 1 && sent[0].body.blocks.length === 2)

  // Targets, each box on its own.
  await page.goto(`${BASE}/schedule/tomorrow?tab=targets`, { waitUntil: 'networkidle' })
  const box = page.locator('#target-j1-8')
  await box.click()
  await page.mouse.wheel(0, 300)
  await settle(page, 200)
  say('targets: the mouse wheel changes nothing', (await box.inputValue()) === '5')
  await box.fill('7')
  await box.press('Enter')
  await settle(page, 400)
  say('targets: Enter saves that box alone and moves on', sent.at(-1).what === 'POST /api/staffing-targets' && sent.at(-1).body.items.length === 1 && sent.at(-1).body.items[0].headcount === 7 && await page.locator('#target-j1-9').evaluate((e) => e === document.activeElement))
  await page.locator('#target-j1-9').fill('-3')
  await page.locator('#target-j1-9').press('Enter')
  say('targets: -3 is refused, with the box named', await seen(page.getByText('Pick at 9 AM: “-3” isn’t a whole number')))
  await button('Undo').click()
  savesDown = true
  await box.fill('8')
  await box.press('Enter')
  await settle(page, 400)
  let asked = ''
  page.once('dialog', (d) => { asked = d.message(); d.dismiss() })
  await page.getByRole('link', { name: 'Team Setup' }).click()
  await settle(page, 400)
  say('targets: one not saved says so, and leaving asks first', await seen(page.getByText('Pick at 8 AM: no database')) && /haven't saved/.test(asked) && /tab=targets/.test(page.url()))
  savesDown = false
  await button('Try again').click()
  await settle(page, 400)

  // Required assignments.
  await page.getByRole('button', { name: 'Required assignments' }).click()
  await button('Add').click()
  const person = page.locator('#required-person')
  say('required: nobody can be picked twice', await person.locator('option', { hasText: 'Ann Able' }).evaluate((o) => o.disabled))
  await person.selectOption({ label: 'Bo Baker' })
  say('required: before and after lunch, and only jobs they can do', (await page.locator('#required-part-0 option').allInnerTexts()).join() === 'Builder decides,Pick' && await seen(page.getByText('After lunch, 12:30 to 4:30 PM')))
  await button('Cancel').click()
  const before = sent.length
  await page.getByRole('button', { name: 'Edit Ann Able' }).click()
  await button('Remove').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  say('required: Remove asks first', sent.length === before)

  // Save: exactly what was shown, and never over somebody else's newer save unasked.
  await page.getByRole('navigation', { name: 'Create Schedule' }).getByRole('button', { name: 'Schedule', exact: true }).click()
  await button('Build schedule').click()
  await page.getByText('Not saved yet').waitFor()

  // Ann's jobs are required. Everybody is on Pick, so there is nothing to shuffle; then two people with four jobs.
  const onScreen = async () => (await page.locator('li .sr-only').allInnerTexts()).join(' | ')
  const first = await onScreen()
  await button('Shuffle').click()
  say('shuffle: with one way to fill the day, it says so and keeps it', await seen(page.getByText('Shuffling found no other way')) && (await onScreen()) === first && !(await button('Undo shuffle').count()))
  answers['/api/job-functions'].push(...[['j3', 'Locus'], ['j4', 'Runner']].map(([id, name]) => ({ id, name, is_active: true, color_code: '#885522' })))
  answers['/api/staffing-targets'] = ['j1', 'j2', 'j3', 'j4'].flatMap((job_function_id) => Array.from({ length: 8 }, (_, i) => ({ job_function_id, hour_start: `${String(i + 8).padStart(2, '0')}:00:00`, headcount: 1 })))
  answers['/api/employees/training'] = ['p1', 'p2', 'p3'].flatMap((employee_id) => ['j1', 'j2', 'j3', 'j4'].map((job_function_id) => ({ employee_id, job_function_id })))
  await button("Don't save").click()
  await button('Build schedule').click()
  await page.getByText('Not saved yet').waitFor()
  const built = await onScreen(), sentSoFar = sent.length
  await button('Shuffle').click()
  say('shuffle: another day, and a way back', await seen(button('Undo shuffle')) && (await onScreen()) !== built && sent.length === sentSoFar)
  await button('Undo shuffle').click()
  say('shuffle: Undo brings back the one before', (await onScreen()) === built && !(await button('Undo shuffle').count()))
  await button('Shuffle').click()
  await button('Undo shuffle').waitFor()
  const shuffled = await onScreen()
  someoneElse = true
  await button('Replace schedule').click()
  say('save: somebody else saved first, it asks', await seen(page.getByRole('dialog').getByText('Dana Lee saved it, while you were looking at yours')) && sent.length === before)
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await button('Replace schedule').click()
  await page.waitForURL(new RegExp(`/schedule/${DAY}`))
  const saved = sent.at(-1)
  say('save: sends the day and what it replaces, then opens it', saved.what === 'POST /api/schedule/replace' && saved.body.date === DAY && saved.body.assignments.length > 3 && saved.body.seen_ids.join() === 'old1,old2')
  const jobOf = Object.fromEntries(answers['/api/job-functions'].map((j) => [j.id, j.name]))
  say('save: a shuffled day is saved as it was shown', ['p2', 'p3'].every((id) => saved.body.assignments.filter((a) => a.employee_id === id).every((a) => shuffled.includes(jobOf[a.job_function_id]))) && shuffled !== built)

  await page.goto(`${BASE}/admin/business-rules?open=required`, { waitUntil: 'networkidle' })
  say('the old address opens the right tab', /\/schedule\/tomorrow\?tab=required/.test(page.url()))
}

/** The new Schedule page (docs/SCHEDULE-PAGE.md), on made-up answers: what is pressed is what is sent. */
const newSchedulePage = async () => {
  const { page } = await signIn(null, 'supervisor@mock.dc.example.com')
  const DAY = '2030-01-07', NEXT = '2030-01-08'
  const shift = { id: 's1', name: 'Day', start_time: '08:00:00', end_time: '16:30:00', lunch_start: '12:00:00', lunch_end: '12:30:00', is_active: true }
  const jobs = [['j1', 'Pick', '#FFFF00'], ['j2', 'Pack', '#3B82F6']].map(([id, name, color_code]) => ({ id, name, color_code, is_active: true }))
  const people = [['p1', 'Ann', 'Able'], ['p2', 'Bo', 'Baker']].map(([id, first_name, last_name]) => ({ id, first_name, last_name, shift_id: 's1', is_active: true }))
  const row = (id, start_time, end_time) => ({ id, employee_id: 'p1', job_function_id: 'j1', shift_id: 's1', schedule_date: DAY, start_time, end_time, employee: people[0], job_function: jobs[0], shift })
  const answers = {
    '/api/employees': people, '/api/job-functions': jobs, '/api/shifts': [shift],
    '/api/employees/training': people.flatMap((p) => jobs.map((j) => ({ employee_id: p.id, job_function_id: j.id }))),
    '/api/staffing-targets': [{ job_function_id: 'j1', hour_start: '09:00:00', headcount: 2 }],
    [`/api/schedule/${DAY}`]: [row('a1', '08:00:00', '12:00:00'), row('a2', '12:30:00', '16:30:00')],
  }
  let down = false
  const sent = []
  await page.route((url) => url.pathname in answers || /^\/api\/(schedule|pto|shift-swaps|preferred-assignments|target-hours|daily-targets|attendance)(\/|$)/.test(url.pathname), (route) => {
    const { pathname } = new URL(route.request().url())
    if (route.request().method() === 'GET') return route.fulfill({ json: answers[pathname] ?? [] })
    if (down) return route.fulfill({ status: 500, json: { message: 'no database' } })
    sent.push(JSON.parse(route.request().postData()))
    // Kept, as the server would: the page reads the day again once nothing is unsaved.
    answers[`/api/schedule/${DAY}`] = (sent.at(-1).assignments ?? []).map((a, i) => ({ ...a, id: `s${sent.length}-${i}`, employee: people.find((p) => p.id === a.employee_id), job_function: jobs.find((j) => j.id === a.job_function_id), shift }))
    return route.fulfill({ json: answers[`/api/schedule/${DAY}`] })
  })
  const day = () => (sent.at(-1)?.assignments ?? []).map((a) => `${a.employee_id} ${a.job_function_id} ${a.start_time.slice(0, 5)}-${a.end_time.slice(0, 5)}`).sort().join(', ')
  const press = (name) => page.getByRole('button', { name }).click()
  const saidSo = () => page.getByText(/^Saved at |Your changes are still here/).first().isVisible()
  const save = async () => { await page.getByRole('button', { name: /^(Save|Try again)$/ }).click(); await comesTrue(saidSo) }
  const windowButton = (name) => page.getByRole('dialog').getByRole('button', { name, exact: true }).click()

  await page.goto(`${BASE}/schedule/${DAY}`, { waitUntil: 'networkidle' })
  say('new schedule: opened, nothing to save', await comesTrue(() => page.getByText('All saved').isVisible()))
  await press(/^Ann Able: Pick, 8 AM to 12 PM/)
  await page.getByLabel('To', { exact: true }).fill('10:00')
  await windowButton('Done')
  say('new schedule: a change is said beside Save', await comesTrue(() => page.getByText('Changes to 1 person not saved').first().isVisible()))
  await save()
  say('new schedule: a job made shorter is saved shorter', day() === 'p1 j1 08:00-10:00, p1 j1 12:30-16:30', day())
  say('new schedule: and says when it saved', await page.getByText(/^Saved at /).first().isVisible())

  await press(/^Bo Baker: no job 12:30 to/)
  await page.getByRole('dialog').getByRole('button', { name: 'Pack' }).click()
  await page.getByLabel('From', { exact: true }).fill('13:00')
  await page.getByLabel('To', { exact: true }).fill('15:00')
  await windowButton('Done')
  down = true
  await save()
  say("new schedule: a save that didn't work says so and keeps the change", await page.getByText('Your changes are still here').isVisible() && await page.getByRole('button', { name: /^Bo Baker: Pack, 1 to 3 PM/ }).isVisible())
  down = false
  await save()
  say('new schedule: Try again saves it', day() === 'p1 j1 08:00-10:00, p1 j1 12:30-16:30, p2 j2 13:00-15:00', day())
  await press(/^Ann Able: Pick, 12:30 to/)
  await windowButton('Remove this job')
  await save()
  say('new schedule: Remove takes the one that was pressed', day() === 'p1 j1 08:00-10:00, p2 j2 13:00-15:00', day())

  await press(/^By job$/)
  await page.getByText('1 of 2').first().waitFor({ timeout: 5000 })
  say('new schedule: By job says where a target is not met', (await page.getByText(/ of 2$/).count()) === 1)
  const pick = page.getByRole('group', { name: 'Job' }).getByRole('button', { name: 'Pick' })
  await pick.click()
  const line = page.locator('.panel > div').filter({ hasText: 'Able, Ann' })
  say('new schedule: one job shows who is on it, when, and their lunch', await comesTrue(async () => (await line.innerText()).includes('8 to 10 AM')) && await line.getByText('Lunch, 12 to 12:30 PM').count() === 1, await line.innerText())
  const bar = page.getByRole('slider', { name: 'People on it, by time of day' }), box = await bar.boundingBox()
  const over = async (hour) => { await page.mouse.move(box.x + (box.width * (hour - 8)) / 9, box.y + 60); return (await bar.innerText()).replace(/\s+/g, ' ') }
  const nine = await over(9.3), eight = await over(8.1)
  say('new schedule: the mouse over a quarter hour says how many are on it then', /9:15 AM 1 of 2$/.test(nine) && /8 AM 1 person$/.test(eight), `${nine} | ${eight}`)
  await page.mouse.move(5, 5)
  say('new schedule: and off it, only where it is short', (await bar.innerText()).trim() === '1 of 2', await bar.innerText())
  say('new schedule: and nobody who is on another job', !(await page.getByText('Baker, Bo').count()))
  await press(/^The day after$/)
  await page.waitForURL(`**/schedule/${NEXT}?view=jobs&job=j1`, { timeout: 10000 })
  say('new schedule: another day stays on that job', await comesTrue(() => page.getByText('Nobody is on Pick this day.').isVisible()))
  await page.goto(`${BASE}/schedule-new/${DAY}`, { waitUntil: 'networkidle' })
  say('new schedule: the address it was tried out at still opens it', await comesTrue(() => page.getByText('All saved').isVisible()))
}

/** Take attendance at 2:25 PM on a made-up day: one button, which shift, and only the people who should be here then. */
const takeAttendance = async () => {
  const { page } = await signIn(null, 'supervisor@mock.dc.example.com')
  const now = '2030-01-07T20:25:00.000Z', today = '2030-01-07' // a Monday, 2:25 PM where the team is
  await page.clock.setFixedTime(now)
  const shifts = [['s7', '7AM', '07:00:00', '15:30:00'], ['s6', '6AM', '06:00:00', '14:00:00'], ['s12', '12pm', '12:00:00', '20:30:00'], ['s4', '4pm', '16:00:00', '20:30:00']].map(([id, name, start_time, end_time]) => ({ id, name, start_time, end_time, is_active: true }))
  const people = [['Ann', 's7'], ['Bo', 's7'], ['Cy', 's7'], ['Di', 's7'], ['Ed', 's7'], ['Flo', 's12'], ['Gus', 's12'], ['Hal', 's6'], ['Ivy', 's4'], ['Joy', 's4']].map(([id, shift_id]) => ({ id, first_name: id, last_name: 'Able', shift_id, is_active: true }))
  const off = (employee_id, pto_type, start_time = null, end_time = null) => ({ id: `o-${employee_id}`, employee_id, pto_date: today, pto_type, start_time, end_time })
  const answers = {
    '/api/employees': people, '/api/shifts': shifts,
    // Bo left at noon, Cy is back at 3, Di called in, Flo comes at 3. Ed swapped to 4pm, Joy to 7AM.
    [`/api/pto/${today}`]: [off('Bo', 'leave_early', '12:00:00'), off('Cy', 'partial', '13:00:00', '15:00:00'), off('Di', 'call_in'), off('Flo', 'arrive_late', '00:00:00', '15:00:00')],
    [`/api/shift-swaps/${today}`]: [{ id: 'w1', employee_id: 'Ed', swap_date: today, original_shift_id: 's7', swapped_shift_id: 's4' }, { id: 'w2', employee_id: 'Joy', swap_date: today, original_shift_id: 's4', swapped_shift_id: 's7' }],
  }
  const checks = [], sent = []
  await page.route((url) => /^\/api\/(employees|job-functions|shifts|staffing-targets|schedule|pto|shift-swaps|preferred-assignments|target-hours|attendance)(\/|$)/.test(url.pathname), (route) => {
    const { pathname } = new URL(route.request().url())
    if (route.request().method() === 'GET') return route.fulfill({ json: pathname === `/api/attendance/${today}` ? checks : answers[pathname] ?? [] })
    const body = JSON.parse(route.request().postData())
    sent.push(body)
    const id = body.check_id ?? `c-${body.shift_id}`
    let c = checks.find((x) => x.id === id)
    if (!c) checks.push((c = { id, kind: body.kind, shift_id: body.shift_id ?? null, shift_name: null, shift_start: null, started_at: now, started_by_name: null, marks: [] }))
    for (const m of body.marks) c.marks = [...c.marks.filter((x) => x.employee_id !== m.employee_id), { employee_id: m.employee_id, here_at: m.state === 'here' ? now : null, not_here_at: m.state === 'here' ? null : now }]
    return route.fulfill({ json: c })
  })
  const dialog = page.getByRole('dialog')
  const press = (name) => dialog.getByRole('button', { name, exact: true }).click()
  const asked = async () => (await dialog.getByRole('button', { name: /^Not here: / }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label').split(', ')[1]))).sort().join()
  for (const path of ['schedule-old', 'schedule']) {
    await page.goto(`${BASE}/${path}/${today}`, { waitUntil: 'networkidle' })
    say(`attendance: /${path} has one button for it`, await comesTrue(async () => (await page.getByRole('button', { name: /attendance|roll call/i }).count()) === 1))
  }
  await page.getByRole('button', { name: 'Take attendance' }).click()
  const choices = (await dialog.getByRole('button').allInnerTexts()).slice(0, -1).map((t) => t.replace(/\s*\n\s*/g, ' | '))
  say('attendance: every shift and All, with who should be here at this minute', choices.join('; ') === '6AM | 6 AM to 2 PM | Over; 7AM | 7 AM to 3:30 PM, 3 people; 12pm | 12 to 8:30 PM, 2 people; 4pm | 4 to 8:30 PM, 2 people | Not started; All | Everyone on shift right now, 3 people', choices.join('; '))
  await press(/^7AM/)
  say('attendance: a shift leaves out who left, who called in and who swapped away', (await asked()) === 'Ann,Joy', await asked())
  say('attendance: and says who is due back and who has gone', await dialog.getByText('Approved, due 3:00 PM').isVisible() && await dialog.getByText('Gone for the day, not asked about: 1').isVisible())
  say('attendance: nobody can be marked all at once', !(await dialog.getByRole('button', { name: /are here/ }).count()))
  await press('Here: Able, Ann')
  await press('Not here: Able, Joy')
  await comesTrue(() => sent.flatMap((b) => b.marks).length === 2)
  say('attendance: each press is saved, for that shift', sent.every((b) => b.kind === 'shift' && b.shift_id === 's7') && sent.flatMap((b) => b.marks.map((m) => `${m.employee_id} ${m.state}`)).sort().join() === 'Ann here,Joy not_here', JSON.stringify(sent).slice(0, 200))
  await press('Back to shifts')
  say('attendance: back at the shifts, it says what was taken', await comesTrue(async () => /1 of 3 here/.test(await dialog.getByRole('button', { name: /^7AM/ }).innerText())))
  sent.length = 0
  await press(/^All/)
  say('attendance: All is who is on shift at this minute', (await asked()) === 'Ann,Gus,Joy', await asked())
  await press('Here: Able, Ann')
  await comesTrue(() => sent.length === 1)
  say('attendance: All is a roll call of its own, never a stand-up', sent[0]?.kind === 'roll_call' && !!sent[0].check_id)
  await press('Done')
  say('attendance: Done closes it', !(await dialog.count()))
}

/** A half-written note stays with the person it is about: it used to be saved on whoever was looked up next. */
const noteStaysWithThePerson = async () => {
  const { page, context } = await signIn(null, 'manager@lakeside.mock.example.com')
  const people = (await (await context.request.get(`${BASE}/api/employees`)).json()).filter((e) => e.is_active)
  const [, , a, b] = people
  const look = async (e) => {
    await page.getByRole('combobox', { name: 'Find a person' }).fill(`${e.first_name} ${e.last_name}`)
    await page.getByRole('option', { name: `${e.last_name}, ${e.first_name}` }).first().click()
    await page.getByText(`Write a note about ${e.first_name} ${e.last_name}`).waitFor()
  }
  await page.goto(`${BASE}/employee-overview?employee=${a.id}&tab=notes`, { waitUntil: 'networkidle' })
  const note = page.getByLabel('Note', { exact: true })
  await note.fill('Half a note')
  await look(b)
  say('overview: a half-written note does not follow to the next person', (await note.inputValue()) === '')
  await note.fill('About the second person')
  await page.getByRole('button', { name: 'Save note' }).click()
  await page.getByText('About the second person').waitFor()
  await look(a)
  say('overview: and is still there when you come back', (await note.inputValue()) === 'Half a note')
  const notes = async (e) => (await (await context.request.get(`${BASE}/api/performance/notes?employee_id=${e.id}`)).json()).map((n) => n.body).join()
  say('overview: the saved one is on the right person only', (await notes(a)) === '' && (await notes(b)) === 'About the second person')
}

/** A supervisor drops the error log in, answers what's asked, saves, sees it on the person, and takes it back. */
const uploadTheErrorLog = async () => {
  const { page, context } = await signIn(null, 'manager@lakeside.mock.example.com')
  const people = (await (await context.request.get(`${BASE}/api/employees`)).json()).filter((e) => e.is_active)
  const user = (e, n) => `${e.last_name.slice(0, 5)}${e.first_name[0]}x${n}`.toLowerCase()
  const [a, b] = people
  await context.request.post(`${BASE}/api/job-functions`, { data: { name: 'Locus', color_code: '#2563eb' } })
  const name = `${a.last_name}, ${a.first_name}`
  const row = (who, username, date, operation, note) => `${who},${username},${date},Quantity Short,${operation},80400,${note}`
  const text = ['Name,Username,Date,Error Type,Operation,Delivery Number,Comments', row(`${a.first_name} ${a.last_name}`, user(a, 1), '12/28/2026', 'Locus', 'Underpick x2'),
    row('', user(b, 7), '12/29/2026', 'High Bay', 'Overpick x1'), row('', '', '12/29/2026', 'Locus', ''), row('Else Where', 'whereex1', '12/29/2026', 'Locus', '')].join('\n')
  const drop = async (content, file) => {
    const data = await page.evaluateHandle(([c, f]) => { const d = new DataTransfer(); d.items.add(new File([c], f)); return d }, [content, file])
    await page.getByText('Drag the Excel file here').dispatchEvent('drop', { dataTransfer: data })
    await settle(page, 1500)
  }
  await page.goto(`${BASE}/employee-overview?employee=${a.id}&tab=work`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Upload errors' }).click()
  await drop('Name,Date,Error Type,Operation\nx,1/2/2026,y,z', 'renamed.csv')
  say('error log: a missing column is named, and nothing saved', await page.getByText('This has no "Username" column').isVisible())
  await page.getByRole('button', { name: 'What the Excel sheet needs' }).click()
  say('error log: the i says what the sheet needs', await page.getByRole('rowheader', { name: 'Username' }).isVisible() && await page.getByText('Underpick x2').isVisible())
  await page.getByRole('dialog', { name: 'What the Excel sheet needs' }).getByRole('button', { name: 'Close' }).click()
  await drop(text, 'log.csv')
  say('error log: dropped, it counts and asks once', await page.getByRole('button', { name: 'Save 1 error', exact: true }).isEnabled() && await page.getByText(`Is ${user(b, 7)}`).isVisible())
  await page.getByRole('button', { name: 'Yes', exact: true }).click()
  await settle(page, 1200)
  await page.getByLabel(/What job is/).selectOption({ label: 'Locus' })
  await settle(page, 1200)
  say('error log: a row that can’t be read is named', await page.getByText('See the rows to fix in Excel').click().then(() => page.getByText('Row 4: no username').isVisible()))
  await page.getByRole('button', { name: 'Save 2 errors' }).click()
  await page.getByText('2 errors saved').waitFor({ timeout: 8000 })
  await page.getByRole('button', { name: 'Done' }).click()
  await settle(page)
  say('error log: it is on the person at once', await page.getByText('Underpick x2').isVisible() && await page.getByText('Counted through Tue, Dec 29').isVisible(), name)
  await page.getByRole('button', { name: 'Upload errors' }).click()
  await drop(text, 'log.csv')
  const nothingNew = async () => await page.getByText('already saved, left alone').isVisible() && await page.getByRole('button', { name: 'Save', exact: true }).isVisible() && !(await page.getByText(/quick question/i).count())
  say('error log: the same one again adds nothing and asks nothing', await nothingNew())
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Copy paste entire sheet' }).click()
  await page.getByLabel('Paste the sheet here').fill(text.replaceAll(',', '\t'))
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await settle(page, 1500)
  say('error log: pasted instead of dropped, it reads the same', await nothingNew())
  await page.getByRole('button', { name: 'Back' }).click()
  // Renamed all through the sheet, in two spellings: one question, one press, and nothing is saved twice.
  await drop(text.replaceAll(',Locus,', ',Locus Picking,').replaceAll(',High Bay,', ',Locus-Picking,'), 'log.csv')
  await page.getByRole('group', { name: /the job Locus/ }).getByRole('button', { name: 'Yes' }).click()
  await settle(page, 1200)
  say('error log: one answer covers both spellings', !(await page.getByText(/^with no job/).count()))
  say('error log: a renamed Operation updates, it adds nothing', await page.getByText('changed in Excel since, updated here').isVisible() && await page.getByText(/^new for /).isVisible())
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Undo it' }).click()
  await page.getByRole('dialog', { name: 'Undo this upload?' }).getByRole('button', { name: 'Undo it' }).click()
  await settle(page, 1500)
  say('error log: undone, it is gone', !(await page.getByText('Underpick x2').count()) && !(await page.getByText('Last upload').count()))
}

/** The side menu: how it opens, and that one list changes site and team together, from a page the new site hasn't got. */
const changeSite = async () => {
  const { context, page } = await signIn(null, 'supervisor@mock.dc.example.com')
  await page.goto(`${BASE}/details`, { waitUntil: 'networkidle' })
  const aside = page.getByRole('complementary', { name: 'Menu' })
  say('menu: one team, so its name and nothing to press', await seen(aside.getByText('Mock DC')) && !(await page.getByRole('button', { name: /Change site or team/ }).count()))
  say('menu: the page you are on is marked, and it alone', await aside.locator('[aria-current="page"]').allInnerTexts().then((t) => t.join().trim() === 'Team Setup'))
  // The mouse opens it over the page, a passing one doesn't, and the pin keeps it open beside the page.
  const wide = () => aside.evaluate((e) => e.getBoundingClientRect().width), left = () => page.locator('h1').evaluate((e) => Math.round(e.getBoundingClientRect().left))
  const away = () => page.mouse.move(900, 500)
  await page.setViewportSize({ width: 1440, height: 900 })
  await away(); await settle(page, 600)
  const before = await left()
  await page.mouse.move(30, 300); await page.waitForTimeout(40); await away(); await settle(page, 400)
  say('menu: a mouse passing by leaves it folded', await wide() === 64, String(await wide()))
  await page.mouse.move(30, 300); await settle(page, 600)
  say('menu: the mouse on it opens it over the page, which stays put', await wide() === 248 && await left() === before, `${await wide()} ${await left()} ${before}`)
  await away(); await settle(page, 600)
  say('menu: the mouse gone, it folds', await wide() === 64, String(await wide()))
  await page.mouse.move(30, 300); await settle(page, 600)
  await page.getByRole('button', { name: 'Keep the menu open' }).click()
  await away(); await settle(page, 600)
  say('menu: pinned, it stays and the page moves over', await wide() === 248 && await left() > before)
  await page.reload({ waitUntil: 'networkidle' })
  say('menu: still pinned after a reload', await comesTrue(async () => await wide() === 248))
  await page.setViewportSize({ width: 1024, height: 800 }); await settle(page, 600)
  say('menu: a narrow window folds it all the same', await wide() === 64, String(await wide()))
  await page.keyboard.press('Tab'); await settle(page, 600)
  say('menu: Tab opens it, Escape closes it', await wide() === 248 && await page.keyboard.press('Escape').then(() => settle(page, 600)).then(wide) === 64)
  await page.setViewportSize({ width: 390, height: 844 }); await settle(page, 600)
  const line = aside.getByRole('link', { name: 'PTO Calendar' })
  say('menu: on a phone it is out of sight', !(await line.isVisible()))
  await page.getByRole('button', { name: 'Open the menu' }).first().click(); await settle(page, 600)
  await line.click(); await page.waitForURL(/pto-calendar/); await settle(page, 600)
  say('menu: on a phone it opens, goes there and closes', !(await line.isVisible()))
  await context.close()
  const { page: boss } = await signIn(null, 'admin@example.com', ADMIN_PASSWORD)
  const menu = boss.getByRole('button', { name: /Change site or team/ }), teams = boss.getByRole('group', { name: 'Sites and teams' })
  const go = async (site, team) => {
    await menu.click()
    await teams.getByRole('region', { name: site }).getByRole('button', { name: team }).click()
    await boss.waitForURL(/supplies$/, { timeout: 15000 })
    await boss.waitForLoadState('networkidle')
  }
  await boss.goto(`${BASE}/supplies`, { waitUntil: 'networkidle' })
  await go('Mock DC', 'Days')
  say('menu: picking a team names it and its site', await comesTrue(async () => /Mock DC\s*Days/.test(await menu.innerText())), await menu.innerText())
  await boss.goto(`${BASE}/supplies?tab=supplies`, { waitUntil: 'networkidle' })
  await boss.locator('a[href^="/supplies/"]').first().click()
  await boss.waitForURL(/supplies\/[0-9a-f-]{36}/)
  await go(/Lakeside/, 'Returns')
  say("menu: from one supply's page, the other site's list, not an error", /Lakeside/.test(await menu.innerText()) && !(await boss.getByText(/not found/i).count()))
  await boss.getByRole('button', { name: /Admin/ }).click()
  await boss.getByRole('button', { name: 'Log out' }).click()
  await boss.getByRole('dialog').getByRole('button', { name: 'Log out' }).click()
  say('menu: Log out asks, then signs out', await boss.waitForURL(/login/, { timeout: 15000 }).then(() => true, () => false))
}

/** Home: each person's own background, kept on their account, moving only when it should. */
const homeBackground = async () => {
  const { page, context } = await signIn(null, 'supplies@mock.dc.example.com')
  // .small is a preview in the list of choices, which always stands still.
  const moving = () => page.evaluate(() => document.querySelector('.home-scene:not(.small)').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length)
  const has = (look) => page.locator(`.home-scene.${look}:not(.small)`).isVisible()
  const aside = page.getByRole('complementary', { name: 'Menu' }), you = aside.locator('> div').last().locator('> button').last()
  const choose = async () => { await you.click(); await aside.getByRole('button', { name: 'Background' }).click(); await page.getByRole('region', { name: 'Background' }).waitFor() }
  await page.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })
  say('home: a supplies coordinator has it too, and nothing is written on it', (await page.getByRole('heading').allInnerTexts()).filter((t) => t !== 'Home' && t !== 'Site').length === 0 && await has('pale'))
  say('home: starts as the logo on pale blue, still', await has('pale') && !(await page.locator('.home-stage').count()) && !(await moving()))
  for (const scene of ['The road', 'Heartbeat', 'Build, box, ship']) {
    await choose()
    await page.getByRole('radio', { name: scene }).check()
    say(`home: ${scene} moves at once`, await comesTrue(async () => await moving() > 0), String(await moving()))
    await page.keyboard.press('Escape')
  }
  say('home: Escape shuts the choices, back on your name, the menu folded', !(await page.getByRole('radio').count()) && await you.evaluate((e) => e === document.activeElement) && await comesTrue(async () => await aside.evaluate((e) => e.getBoundingClientRect().width) === 64))
  // From another page: the choices open there, and Home has them afterwards.
  await page.goto(`${BASE}/supplies`, { waitUntil: 'networkidle' })
  await choose()
  await page.getByRole('button', { name: 'Abbott blue' }).click()
  await page.getByRole('button', { name: 'Pause' }).click()
  say('home: chosen from another page without leaving it', new URL(page.url()).pathname === '/supplies' && await page.getByRole('button', { name: 'Play' }).isVisible())
  await page.mouse.click(900, 300)
  say('home: a press elsewhere shuts them too', !(await page.getByRole('radio').count()))
  await page.goto(BASE, { waitUntil: 'networkidle' })
  say('home: then Home has the same scene and that color, paused', await has('blue') && await page.locator('.home-stage').count() === 1 && !(await moving()))
  // Another computer: nothing of it in that browser, only on the account.
  const { page: other, context: others } = await signIn(null, 'supplies@mock.dc.example.com')
  await other.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })
  say('home: the same background on another computer', await other.locator('.home-scene.blue:not(.small)').isVisible() && await other.locator('.home-stage').count() === 1)
  await others.close()
  // Somebody else's own is still the first one.
  const { page: lead, context: leads } = await signIn(null, 'lead@mock.dc.example.com')
  await lead.goto(BASE, { waitUntil: 'networkidle', timeout: 60000 })
  say("home: nobody else's changes", await lead.locator('.home-scene.pale:not(.small)').isVisible())
  await leads.close()
  const account = async (home_look) => {
    await page.unroute('**/api/auth/me')
    await page.route('**/api/auth/me', async (route) => { const r = await route.fetch(), json = await r.json(); json.user.home_look = home_look; await route.fulfill({ response: r, json }) })
  }
  await account({ scene: 'gone', color: 'gone' })
  await page.reload({ waitUntil: 'networkidle' })
  say('home: a background not offered any more goes back to the first', await has('pale') && !(await page.locator('.home-stage').count()))
  await account({ scene: 'ship', color: 'pale', paused: false })
  await page.evaluate(() => localStorage.clear())
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload({ waitUntil: 'networkidle' })
  say('home: a computer that asks for less motion gets a still one', await page.locator('.home-stage').count() === 1 && !(await moving()))
  await context.close()
}
await homeBackground().catch((e) => say('homeBackground', false, e.message.split('\n')[0]))

// First, while the mock site is as it was made: the others change it.
await overviewOpensTheWork().catch((e) => say('overviewOpensTheWork', false, e.message.split('\n')[0]))
/** Edit on a supply's page: the days from ordering to delivery are its vendor's, so the vendor's other supplies get it too. */
const leadTimeFromASupply = async () => {
  const { page } = await signIn()
  const { supplies } = await (await page.request.get(`${BASE}/api/supply-outlook`)).json()
  const [one, other] = supplies.filter((s) => s.vendor_name.startsWith('OfficeLine'))
  const arrives = (text) => page.locator('dl div', { hasText: 'From ordering to delivery' }).getByText(text)
  await page.goto(`${BASE}/supplies/${one.id}`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByLabel('From ordering to delivery', { exact: true }).fill('13')
  await page.getByLabel('Max', { exact: true }).fill('0')
  await page.getByRole('button', { name: 'Save' }).click()
  say('supply: a max below the min is refused, and the lead time with it', await seen(page.getByRole('alert')) && (await (await page.request.get(`${BASE}/api/supply-vendors`)).json()).find((v) => v.id === one.vendor_id).lead_time_days !== 13)
  await page.getByLabel('Max', { exact: true }).fill(String(one.max_qty))
  await page.getByRole('button', { name: 'Save' }).click()
  say('supply: Edit changes the lead time', await seen(arrives('13 working days')))
  await page.goto(`${BASE}/supplies/${other.id}`, { waitUntil: 'networkidle' })
  say("supply: and it's the same for the vendor's other supplies", await seen(arrives('13 working days')))
}

/** Setup: a min too low for its vendor's wait, and the two ways to settle it. */
const minsThatAreTooLow = async () => {
  const { page } = await signIn()
  await page.goto(`${BASE}/supplies?tab=supplies&view=setup`, { waitUntil: 'networkidle', timeout: 60000 })
  const strip = page.getByText(/^\d+ supplies have a min that's too low/)
  const said = Number(/^\d+/.exec(await strip.innerText())[0])
  await page.getByRole('button', { name: 'Show them' }).click()
  const row = (name) => page.locator('table tbody tr', { has: page.getByText(name, { exact: true }) })
  const name = async () => (await page.locator('table tbody tr').first().locator('th span').first().innerText()).trim()
  const first = await name()
  const [min, max] = /Try ([\d,]+) and ([\d,]+)\./.exec(await row(first).innerText()).slice(1).map((n) => Number(n.replaceAll(',', '')))
  await row(first).getByRole('button', { name: /^Use the suggested/ }).click()
  await row(first).waitFor({ state: 'detached', timeout: 8000 })
  const second = await name()
  await row(second).getByRole('button', { name: /^Keep my/ }).click()
  await row(second).waitFor({ state: 'detached', timeout: 8000 })
  const all = await (await page.request.get(`${BASE}/api/supplies`)).json()
  const [a, b] = [first, second].map((n) => all.find((s) => s.name === n))
  say('setup: Use these saves the min and max it showed', a.min_qty === min && a.max_qty === max && !a.own_min_max, `${first}: ${a.min_qty} and ${a.max_qty}`)
  say('setup: Keep mine changes no number', b.own_min_max)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  say('setup: and both are off the list', await seen(page.getByText(new RegExp(`^${said - 2} supplies have a min`))))
  // The suggestion follows what is typed.
  await page.goto(`${BASE}/supplies/${a.id}`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.getByLabel('Used a working day').fill('10')
  await page.getByLabel('From ordering to delivery', { exact: true }).fill('9')
  say('supply: the suggestion follows the usage and the wait typed', await seen(page.getByRole('dialog').getByText(/^Suggested: 200 and /)))
}

/** An order from To order to the last box, as the coordinator does it: it stays in sight for everyone, and no Enter saves by accident. */
const orderPlacedAndFollowed = async () => {
  const { page, context } = await signIn()
  const api = (path) => context.request.get(`${BASE}${path}`).then((r) => r.json())
  const list = await api('/api/supply-order-suggestions')
  // A vendor the jobs beside this one leave alone.
  const from = [...new Set(list.lines.filter((l) => !l.dismissed_at && l.vendor_active).map((l) => l.vendor_name))].filter((v) => !/Summit|CleanSource|Great Lakes/.test(v)).at(-1)
  if (!from) return say('order: a vendor to order from (skipped: none waits in the mock site today)', true)
  await page.goto(`${BASE}/supplies?tab=orders&view=to-order`, { waitUntil: 'networkidle', timeout: 60000 })
  const card = page.locator(`section[aria-label="To order from ${from}"]`)
  const amount = card.locator('input[type=number]').first()
  await amount.fill('9000')
  say('order: far over the max says so, without stopping it', await seen(card.getByText(/^Brings it to .*over the max of/)))
  await amount.press('Enter')
  await settle(page)
  await card.getByRole('button', { name: 'Order placed' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('PO number').fill('FLOW-77')
  await dialog.getByRole('button', { name: 'Order placed' }).click()
  const done = page.getByRole('region', { name: 'Ordered this week' }).or(page.getByLabel('Ordered this week'))
  say('order: placed, the vendor stays in sight with who and when', await seen(done.locator('li', { hasText: from }).filter({ hasText: 'FLOW-77' })) && await seen(done.getByText(/ by .*PO FLOW-77/)))
  const line = (await api('/api/supply-order-week'))
  say('order: and counts as placed for the managers', line.orders.some((o) => o.po_number === 'FLOW-77'))

  // Receiving: Enter walks the boxes, only the button saves.
  await page.goto(`${BASE}/supplies?tab=orders&view=on-the-way`, { waitUntil: 'networkidle', timeout: 60000 })
  let sent = 0
  page.on('request', (r) => { if (r.method() === 'POST') sent++ })
  await page.locator('tr', { hasText: 'FLOW-77' }).getByRole('button', { name: /^Receive the/ }).click()
  const came = dialog.locator('input[type=number]')
  await came.first().fill('99999')
  say('receive: more than ordered asks if it is right', await seen(dialog.getByText(/more than ordered\. Is it right\?/)))
  for (let i = 0; i < await came.count() + 2; i++) await page.keyboard.press('Enter')
  await settle(page, 500)
  say('receive: Enter never saves', sent === 0 && await dialog.isVisible())
  await dialog.getByRole('button', { name: 'Clear all' }).click()
  say('receive: Clear all empties the boxes', (await came.evaluateAll((all) => all.every((e) => !e.value))))
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  // A new order by hand.
  await page.getByRole('button', { name: 'New order' }).click()
  await dialog.getByLabel('Vendor').selectOption({ label: from })
  const added = list.lines.find((l) => l.vendor_name === from && !l.dismissed_at)
  await dialog.getByLabel('Add a supply').selectOption({ label: added.supply_name })
  say('new order: says what is already on the way', await seen(dialog.getByText(/^Already on the way: /)))
  await dialog.locator('input[type=number]').first().fill('1')
  await page.keyboard.press('Enter')
  await settle(page, 500)
  say('new order: Enter does not place it', sent === 0 && await dialog.isVisible())
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  // History finds an order by what was on it.
  const past = (await api('/api/supply-orders?past=1')).orders
  await page.goto(`${BASE}/supplies?tab=orders&view=history`, { waitUntil: 'networkidle', timeout: 60000 })
  const wanted = past.find((o) => o.lines.length > 1).lines.at(-1).supply_name
  await page.getByLabel('Find a vendor, PO or supply').fill(wanted)
  await settle(page, 300)
  const rows = await page.locator('tbody tr').allInnerTexts()
  say('history: finds the orders a supply was on, and names it', rows.length > 0 && rows.every((t) => t.includes(wanted)), `${rows.length} for ${wanted}`)
}

/** Settings was split (Jan 2027): each part is where its people look, an old link finds it, and nobody sees more than they did. */
const settingsSplit = async () => {
  const at = async (page, path) => {
    await page.goto(BASE + path, { waitUntil: 'networkidle' })
    const u = new URL(page.url())
    return u.pathname + u.search
  }
  const { page: boss } = await signIn(null, 'supervisor@mock.dc.example.com')
  const lands = []
  for (const old of ['/settings', '/settings?tab=account', '/settings?tab=rules', '/settings?tab=users', '/settings#user-management', '/settings?tab=teams']) lands.push(await at(boss, old))
  say('settings: old links open the part they meant', lands.slice(0, 5).join() === '/account,/account,/details?tab=request-rules,/users,/users' && lands[5].startsWith('/users'), lands.join())
  say('users: a supervisor has no Teams tab', await seen(boss.locator('#users-title')) && !(await boss.locator('#teams-title').count()))

  // A rule half changed stays while another tab is looked at, and leaving the page asks.
  await at(boss, '/details?tab=request-rules')
  const swaps = boss.locator('input[type=number]:not([id^=hours-])').first()
  await swaps.waitFor({ timeout: 8000 })
  const typed = String(Number(await swaps.inputValue() || 0) + 3)
  await swaps.fill(typed)
  const tab = (name) => boss.getByRole('navigation', { name: 'Team Setup' }).getByRole('button', { name })
  await tab(/Shifts/).click()
  await boss.locator('#shifts-title').waitFor()
  await tab(/Request rules/).click()
  say('request rules: a change not saved yet is still there after looking at another tab', await swaps.inputValue() === typed)
  let asked = ''
  boss.on('dialog', (d) => { asked = d.message(); d.dismiss() })
  await boss.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Users', exact: true }).click()
  await settle(boss, 400)
  say('request rules: leaving with it asks first', /haven't saved/.test(asked) && boss.url().includes('request-rules'), asked)

  const { page: lead } = await signIn(null, 'lead@mock.dc.example.com')
  say('request rules: a team lead sees them, locked', await at(lead, '/details?tab=request-rules') === '/details?tab=request-rules' && await seen(lead.getByText('A supervisor changes these.')) && await lead.locator('#hours-mon').isDisabled())
  say('users: not for a team lead', await at(lead, '/users') === '/' && !(await lead.getByRole('navigation', { name: 'Pages' }).getByText('Users', { exact: true }).count()))
  const { page: coordinator } = await signIn(null)
  say('my account: a supplies coordinator still has it', await at(coordinator, '/account') === '/account' && await seen(coordinator.locator('#current-password')))
  say('users: not for a supplies coordinator', (await at(coordinator, '/users')).startsWith('/supplies'))
}

/** The iPad on the floor looks after itself: lost Wi-Fi, midnight, an open form, no schedule. Its answers are made up here, so the day is always the same. */
const displayBoard = async () => {
  const shifts = [{ id: 's7', name: '7AM', start_time: '07:00:00', end_time: '15:30:00', is_active: true }, { id: 's12', name: '12pm', start_time: '12:00:00', end_time: '20:30:00', is_active: true }]
  const employees = [['Ann', 's7'], ['Bo', 's7'], ['Cy', 's12']].map(([id, shift_id]) => ({ id, first_name: id, last_name: 'Able', shift_id, is_active: true }))
  const work = (employee_id, name, start_time, end_time) => ({ id: `${employee_id}-${start_time}`, employee_id, job_function_id: name, job_function: { name, color_code: '#FFD400' }, start_time, end_time })
  const answers = {
    '/api/employees': employees, '/api/shifts': shifts,
    '/api/schedule/2030-01-07': [work('Ann', 'Pick', '07:00:00', '09:45:00'), work('Ann', 'Pick', '10:00:00', '12:00:00'), work('Bo', 'Pack', '07:00:00', '12:00:00'), work('Cy', 'Pick', '12:00:00', '16:00:00')],
  }
  const open = async (now, email, more = {}) => {
    const { page, context } = await signIn(null, email)
    const { user } = await (await context.request.get(`${BASE}/api/auth/me`)).json()
    await page.clock.install({ time: new Date(now) })
    await page.route((url) => /^\/api\/(employees|shifts|schedule|pto|shift-swaps|auth\/me)(\/|$)/.test(url.pathname), (route) => {
      const { pathname } = new URL(route.request().url())
      return route.fulfill({ json: pathname === '/api/auth/me' ? { user: { ...user, team_timezone: 'America/Chicago', ...more }, teams: [] } : answers[pathname] ?? [] })
    })
    await page.goto(`${BASE}/display`, { waitUntil: 'networkidle', timeout: 60000 })
    return { page, context }
  }
  const pass = async (page, seconds) => { await page.clock.runFor(seconds * 1000); await settle(page, 400) }
  const kiosk = { is_display_user: true, is_super_admin: false, is_admin: false, is_team_lead: false }
  const MORNING = '2030-01-07T16:15:00Z' // a Monday, 10:15 AM where the team is

  const { page, context } = await open(MORNING, 'lead@mock.dc.example.com', kiosk)
  say('board: everyone under their shift, the clock, and the job each is on now', await seen(page.getByText('10:15 AM', { exact: true })) && await page.locator('h1').innerText() === 'Monday, January 7'
    && (await page.locator('main h2').allInnerTexts()).join() === '7AM,12pm' && await page.locator('[data-person]').count() === 3 && await page.locator('[data-when=now]').count() === 2 && await page.locator('[data-when=past]').count() === 1)
  say('board: a kiosk has no way off it', !(await page.locator('a').count()))
  const ask = () => page.getByRole('button', { name: 'Time off or schedule change' }).click()
  await ask()
  await pass(page, 100)
  await page.keyboard.press('Tab')
  await pass(page, 100)
  const stillOpen = await page.getByRole('dialog').count()
  await pass(page, 30)
  say('board: a form closes two minutes after the last touch, not before', stillOpen === 1 && !(await page.getByRole('dialog').count()))
  await page.route('**/api/**', () => {}) // dead Wi-Fi: no answer at all
  await pass(page, 150)
  await pass(page, 90)
  say('board: no answers, and it says so and from when it is', /^Can't reach the schedule. This is how it was at 10:\d\d AM.$/.test(await page.getByRole('alert').innerText().catch(() => '')) && await page.locator('[data-person]').count() === 3)
  await context.close()

  const { page: night, context: nights } = await open('2030-01-08T05:57:30Z', 'lead@mock.dc.example.com', kiosk)
  await nights.setOffline(true)
  await night.route('**/api/**', (r) => r.abort())
  await pass(night, 200)
  say("board: past midnight with no network, yesterday's schedule isn't shown as today's", await night.locator('h1').innerText() === 'Tuesday, January 8' && !(await night.locator('[data-person]').count()) && await seen(night.getByText("Can't reach the schedule")))
  await nights.close()

  const { page: lead, context: leads } = await open('2030-01-06T16:15:00Z', 'lead@mock.dc.example.com')
  say('board: a day with no schedule says so, and lists nobody', await seen(lead.getByText('No schedule for today yet')) && !(await lead.getByText('Able').count()))
  await lead.getByRole('link', { name: 'Home' }).click()
  await lead.waitForURL((u) => u.pathname === '/', { timeout: 15000 }).catch(() => {})
  say('board: a lead who opens it gets back Home', new URL(lead.url()).pathname === '/')
  await leads.close()
}

/** The week on the request form: its dates, its boxes and the day picked always agree, however late an answer comes. The hours are made up here. */
const requestFormWeek = async () => {
  const { page, context } = await signIn(null, 'lead@mock.dc.example.com')
  const plus = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
  const words = (iso, more = {}) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC', ...more })
  // The first answer asked for after each press comes last, which is when an older one could win.
  let asked = 0
  await page.route('**/api/pto/availability?*', async (route) => {
    const q = new URL(route.request().url()).searchParams
    const wait = Math.max(50, 700 - 300 * asked++)
    const days = Array.from({ length: 7 }, (_, i) => ({ date: plus(q.get('date_from'), i), cap: 8, used: 0, remaining: q.get('employee_id') ? 4 : 8, open: i < 5, eligible: i < 5 }))
    await new Promise((r) => setTimeout(r, wait))
    await route.fulfill({ json: { days, openWeekendDays: [] } }).catch(() => {})
  })
  await page.route('**/api/employees?*', (route) => route.fulfill({ json: [{ id: 'ann', first_name: 'Ann', last_name: 'Able', is_active: true }] }))
  await page.goto(`${BASE}/pto-calendar`, { waitUntil: 'networkidle', timeout: 60000 })
  await page.getByRole('button', { name: 'New request' }).click()
  const form = page.locator('#request-form'), boxes = form.locator('button[aria-pressed]'), date = form.locator('#request-date')
  await boxes.first().waitFor()
  await settle(page)
  const first = await date.inputValue()
  const monday = plus(first, -((new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7))
  const next = form.getByRole('button', { name: 'Next week' }), back = form.getByRole('button', { name: 'Previous week' })
  /** Do this, wait for every answer, then compare what's on the form with the week and the day it should show. */
  const then = async (what, act, week, picked, loads, left = '8h left') => {
    asked = 0
    await act()
    await settle(page, 1200)
    const shown = { label: await form.getByText(/^\w+ \d+ to \w+ \d+$/).innerText(), boxes: (await boxes.evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).join('; '), pressed: (await form.locator('button[aria-pressed=true]').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).join('; '), date: await date.inputValue() }
    const box = (iso) => `${words(iso, { weekday: 'short' })}: ${left}`
    const right = shown.label === `${words(week)} to ${words(plus(week, 6))}` && shown.boxes === [0, 1, 2, 3, 4].map((i) => box(plus(week, i))).join('; ')
      && shown.date === picked && shown.pressed === (picked >= week && picked <= plus(week, 4) ? box(picked) : '')
    say(`request form: ${what}`, right && asked <= loads, right ? `asked ${asked} times` : JSON.stringify(shown))
  }
  const week = (n) => plus(monday, 7 * n), pick = (i) => () => boxes.nth(i).click()
  await then('→ shows the next week', () => next.click(), week(1), first, 1)
  await then('a day picked there is the day shown', pick(2), week(1), plus(week(1), 2), 0)
  await then('← goes back a week', () => back.click(), week(0), plus(week(1), 2), 1)
  await then('a day picked there is the day shown too', pick(4), week(0), plus(week(0), 4), 0)
  await then('→ pressed twice, fast, shows the second week', async () => { await next.click(); await next.click() }, week(2), plus(week(0), 4), 2)
  await then('a date typed brings its own week', () => date.fill(plus(week(4), 1)), week(4), plus(week(4), 1), 1)
  await then('→, then another person: that week, with their hours', async () => { await next.click(); await form.locator('#request-person').selectOption({ index: 1 }) }, week(5), plus(week(4), 1), 2, '4h left')
  await context.close()
}

const flows = [newSchedulePage, displayBoard, requestFormWeek, settingsSplit, takeAttendance, createASchedule, viewOnlyFromScratch, teamLeadsAskForSupplies, changeSite, countingWithoutWifi, orderingWhatIsOnScreen, tabsAgree, changedDaysLater, datesTypedByHand, newerNumbersStand, slowRefresh, receiveKeepsWhatWasTyped, batteryFollowsTheSetting, leadTimeFromASupply, minsThatAreTooLow, orderPlacedAndFollowed, uploadTheErrorLog, noteStaysWithThePerson]
// As many together as the free memory takes, like the screens: on a starved computer the waits run out, which looks like a broken page.
const AT_ONCE = Math.max(2, Math.min(flows.length, Math.floor(freemem() / 400e6)))
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let flow; (flow = flows.shift());) await flow().catch((e) => say(flow.name, false, e.message.split('\n')[0]))
}))
// By themselves, in this order: they walk through the vendors the others are counting, and finish the count.
for (const flow of [buttonsStayPut, finishingTheCount]) await flow().catch((e) => say(flow.name, false, e.message.split('\n')[0]))
await browser.close()
process.exit(failed ? 1 : 0)
