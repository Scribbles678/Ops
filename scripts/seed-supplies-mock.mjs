/**
 * Mock Supplies Management data: one site ("Mock DC") with its own two teams and accounts,
 * filled as if a coordinator had been counting, ordering and receiving for months.
 *
 *   npm run seed:supplies                 the dev database (localhost:5433)
 *   npm run seed:supplies -- --clear      take it away again
 *   node scripts/seed-supplies-mock.mjs [--db <url>] [--weeks 26] [--supplies 104] [--site "Mock DC"]
 *
 * Refuses any database that isn't on this machine. Nothing outside the mock site is touched:
 * a re-run deletes and rebuilds that site only. Every rule (due day, expected, what to
 * order) is the app's own utils/supplyMath.ts, bundled here, never copied.
 */
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)
const flag = (n, d = null) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')
const DB = flag('db', 'postgresql://postgres:postgres@localhost:5433/scheduling')
const SITE = flag('site', 'Mock DC')
const WEEKS = Number(flag('weeks', 26))
const WANT = Number(flag('supplies', 104))
const TAG = SITE.toLowerCase().replace(/[^a-z0-9]+/g, '.')
const PASSWORD = 'testpass123'

if (!['localhost', '127.0.0.1', '::1'].includes(new URL(DB).hostname)) {
  console.error('Refusing: this only runs against a database on this machine.'); process.exit(1)
}
const req = createRequire(ROOT + '/package.json')
const { Client } = req('pg')
const bcrypt = req('bcryptjs')
const esbuild = req('esbuild')
const bundled = await esbuild.build({ entryPoints: [ROOT + '/utils/supplyMath.ts'], bundle: true, format: 'esm', write: false, logLevel: 'silent' })
const M = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64'))

// Same data every run.
let seed = 20261226
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
const between = (a, b) => a + rnd() * (b - a)
const int = (a, b) => Math.floor(between(a, b + 1))
const chance = (p) => rnd() < p
const pick = (a) => a[int(0, a.length - 1)]
const near = (spread) => 1 + (rnd() + rnd() + rnd() - 1.5) / 1.5 * spread

const c = new Client({ connectionString: DB })
await c.connect()

async function clear() {
  const s = (await c.query('SELECT id FROM sites WHERE name = $1', [SITE])).rows[0]
  if (!s) return
  await c.query('BEGIN')
  for (const t of ['supply_closed_days', 'supply_order_suggestions', 'purchase_requests', 'supply_receipts', 'supply_order_date_changes', 'supply_order_lines', 'supply_orders',
    'supply_count_lines', 'supply_counts', 'supply_changes', 'supply_log', 'supplies', 'supply_vendors', 'supply_options']) {
    await c.query(`DELETE FROM ${t} WHERE site_id = $1`, [s.id])
  }
  await c.query(`DELETE FROM user_profiles WHERE email LIKE $1`, [`%@${TAG}.example.com`])
  await c.query('DELETE FROM teams WHERE site_id = $1', [s.id])
  await c.query('DELETE FROM sites WHERE id = $1', [s.id])
  await c.query('COMMIT')
}

async function insert(table, rows) {
  if (!rows.length) return
  const cols = Object.keys(rows[0])
  for (let i = 0; i < rows.length; i += 4000) {
    await c.query(`INSERT INTO ${table} (${cols.join(',')}) SELECT ${cols.join(',')} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [JSON.stringify(rows.slice(i, i + 4000))])
  }
}

// ---- The catalogue: [name, vendor, category, uom, per day, price, case size, cases/pallet, sold by] --------------
const VENDORS = [
  ['Midwest Packaging Co.', 5, 'Ariba', 'Tara Olsen', 0.9],
  ['Lakeshore Label & Print', 7, 'Email', 'Ben Whitlock', 0.75],
  ['Great Lakes Tape & Wrap', 4, 'Ariba', 'Monica Reyes', 0.92],
  ['PalletWorks of Illinois', 3, 'Email', 'Gus Petrakis', 0.95],
  ['SafeHands PPE & Safety', 6, 'Website', 'Renee Fowler', 0.7],
  ['Summit Industrial Supply', 5, 'Website', 'Kyle Brandt', 0.85],
  ['CleanSource Janitorial', 4, 'Email', 'Sofia Marsh', 0.9],
  ['OfficeLine Business Products', 2, 'Website', 'Priya Nair', 0.97],
]
const CAT = []
const add = (v, cat, uom, rows) => rows.forEach(([name, use, price, cs = null, pal = null, by = 'uom']) => CAT.push({ v, cat, uom, name, use, price, cs, pal, by }))
add(0, 'Boxes & cartons', 'each', [
  ['Corrugated shipper 8 x 6 x 4 in', 420, 0.31, 25, 40, 'case'], ['Corrugated shipper 10 x 8 x 6 in', 510, 0.42, 25, 40, 'case'],
  ['Corrugated shipper 12 x 9 x 6 in', 380, 0.55, 25, 30, 'case'], ['Corrugated shipper 14 x 10 x 8 in', 260, 0.71, 25, 24, 'case'],
  ['Corrugated shipper 16 x 12 x 10 in', 190, 0.94, 25, 20, 'case'], ['Corrugated shipper 18 x 14 x 12 in, double wall, 275 lb test', 110, 1.68, 20, 16, 'case'],
  ['Corrugated shipper 24 x 16 x 14 in, double wall', 65, 2.35, 15, 12, 'case'], ['Literature mailer 11 x 8 x 2 in', 145, 0.48, 50, 24, 'case'],
  ['Tote lid seals, tamper evident, red', 240, 0.09, 1000], ['Corrugated divider set, 12 cell', 85, 0.37, 50]])
add(0, 'Void fill & cushioning', 'roll', [
  ['Kraft paper void fill 15 in x 1,500 ft', 6, 34.5, 2, 24, 'case'], ['Air pillow film 8 x 4 in, 2,000 ft', 4, 41.2, 1], ['Bubble wrap 3/16 in, 12 in perforated', 5, 28.75, 4, 12, 'case'],
  ['Bubble wrap 1/2 in, 24 in perforated', 2.5, 39.9, 2, 12, 'case'], ['Foam wrap 1/8 in, 12 in x 550 ft', 1.5, 46.1, 6]])
add(0, 'Bags & pouches', 'case', [
  ['Poly bag 6 x 9 in, 2 mil', 1.5, 24.6], ['Poly bag 9 x 12 in, 2 mil', 2, 31.8], ['Poly bag 12 x 18 in, 3 mil', 1, 48.25],
  ['Zip top bag 8 x 10 in with write-on block', 0.75, 52.4], ['Packing list envelope 4.5 x 6 in, "Packing List Enclosed"', 1.25, 38.9]])
add(1, 'Labels & tags', 'roll', [
  ['Thermal label 4 x 6 in, 1,000 per roll', 14, 11.4, 4, 40, 'case'], ['Thermal label 4 x 3 in, 1,900 per roll', 8, 12.85, 4, 40, 'case'], ['Thermal label 2 x 1 in, 5,500 per roll', 6, 9.7, 8, 24, 'case'],
  ['Thermal label 3 x 2 in, removable adhesive', 3, 13.2, 6], ['UDI label 2 x 2 in, polypropylene, matte', 5, 21.4, 4], ['GHS hazard label, mixed, 500 per roll', 0.5, 26],
  ['"Fragile" label 3 x 5 in', 1.5, 8.6, 12], ['"This side up" label 3 x 5 in', 1.2, 8.6, 12], ['"Medical device, handle with care" label 4 x 4 in', 2.5, 14.95, 6], ['Lithium battery mark UN3481', 0.8, 18.3]])
add(1, 'Printer supplies', 'roll', [
  ['Thermal transfer ribbon 4.33 in x 1,476 ft, wax-resin', 7, 16.2, 6, 48, 'case'], ['Thermal transfer ribbon 2.36 in x 984 ft, resin', 2.5, 19.9, 12], ['Receipt paper 3-1/8 in x 230 ft', 1.8, 2.15, 50]])
add(1, 'Printer supplies', 'each', [['Printhead 203 dpi for 4 in industrial printer', 0.05, 412], ['Platen roller for 4 in industrial printer', 0.04, 138.5], ['Printhead cleaning pen', 0.6, 6.4, 12]])
add(2, 'Tape & adhesives', 'roll', [
  ['Carton sealing tape 2 in x 110 yd, clear', 26, 2.35, 36, 48, 'case'], ['Carton sealing tape 3 in x 110 yd, clear', 12, 3.4, 24, 48, 'case'], ['Water-activated tape 3 in x 450 ft, reinforced', 9, 9.8, 10, 40, 'case'],
  ['Filament strapping tape 1 in x 60 yd', 3, 4.15, 36], ['Masking tape 1 in x 60 yd', 1.5, 1.9, 36], ['Floor marking tape 2 in, yellow', 0.6, 17.4], ['Floor marking tape 2 in, red', 0.3, 17.4], ['Double-sided foam tape 1/2 in', 0.4, 7.7]])
add(2, 'Stretch wrap & strapping', 'roll', [
  ['Stretch wrap, machine, 20 in x 5,000 ft, 80 gauge', 5, 42.5, 1, 50, 'pallet'], ['Stretch wrap, hand, 18 in x 1,500 ft', 8, 11.9, 4, 48, 'case'], ['Bundling film 5 in x 1,000 ft', 3, 5.6, 12],
  ['Poly strapping 1/2 in x 7,200 ft', 0.7, 58.3, 1, 28], ['Polyester strapping 5/8 in x 4,200 ft', 0.4, 71.5, 1, 28]])
add(2, 'Stretch wrap & strapping', 'each', [['Strapping seal 1/2 in, open', 180, 0.03, 1000], ['Edge protector 2 x 2 x 48 in', 55, 0.44, 90, 12, 'case'], ['Dessicant-free top sheet 60 x 60 in, 1.5 mil', 90, 0.29, 500]])
add(3, 'Pallets & slip sheets', 'each', [
  ['Pallet 48 x 40 in, heat treated, grade A', 85, 13.75, null, null, 'uom'], ['Pallet 48 x 40 in, grade B', 40, 8.9], ['Pallet 42 x 42 in, heat treated', 12, 14.6], ['Export pallet 48 x 40 in, ISPM 15 stamped', 18, 16.2],
  ['Half pallet 24 x 40 in, plastic', 6, 21.9], ['Slip sheet 48 x 40 in, corrugated', 30, 1.35, 100], ['Pallet cap 48 x 40 x 6 in', 22, 2.1, 50], ['Gaylord box 48 x 40 x 36 in, triple wall', 4, 24.8, 5]])
add(4, 'Safety & PPE', 'box', [
  ['Nitrile gloves, small, 100 per box', 3, 9.4, 10, 60, 'case'], ['Nitrile gloves, medium, 100 per box', 8, 9.4, 10, 60, 'case'], ['Nitrile gloves, large, 100 per box', 9, 9.4, 10, 60, 'case'], ['Nitrile gloves, X-large, 100 per box', 4, 9.9, 10, 60, 'case'],
  ['Earplugs, corded, 100 pair', 0.8, 21.4], ['Disposable masks, 3-ply, 50 per box', 2, 7.25, 40]])
add(4, 'Safety & PPE', 'pair', [['Cut-resistant gloves A4, medium', 3, 6.8, 12], ['Cut-resistant gloves A4, large', 4, 6.8, 12], ['Cut-resistant gloves A4, X-large', 2, 6.8, 12]])
add(4, 'Safety & PPE', 'each', [
  ['Safety glasses, clear, anti-fog', 4, 2.95, 12], ['Hi-vis vest, class 2, large', 1, 7.6], ['Hi-vis vest, class 2, X-large', 1, 7.6], ['Hard hat, white', 0.15, 18.4], ['First aid kit refill, 50 person', 0.05, 64.9], ['Eyewash bottle, 32 oz', 0.08, 14.2]])
add(5, 'Tools & equipment', 'each', [
  ['Safety cutter, auto-retract', 1.8, 9.95, 10], ['Safety cutter blades, 100 per pack', 0.5, 22.5], ['Tape gun 2 in', 0.4, 14.3], ['Tape gun 3 in', 0.25, 17.8], ['Pallet jack wheel kit', 0.05, 48], ['RF scanner holster', 0.3, 19.5],
  ['RF scanner battery, extended', 0.2, 61.25], ['Box sizer tool', 0.1, 26.7], ['LED dock light bulb', 0.06, 88], ['Extension cord 25 ft, 12 AWG', 0.07, 39.4]])
add(5, 'Other', 'each', [['Rack label holder 4 in, magnetic', 2, 1.15, 25], ['Zip tie 11 in, 100 per pack', 1, 6.3], ['Lockout tag, "Do not operate"', 0.6, 0.85, 25], ['AA battery, industrial, 24 per pack', 0.9, 13.4], ['Bungee cord 36 in', 0.4, 3.6]])
add(6, 'Cleaning & janitorial', 'case', [
  ['Isopropyl alcohol wipes 70%, 12 tubs per case', 0.6, 78.5], ['Paper towel roll, 12 per case', 0.9, 44.2], ['Trash liner 55 gal, 100 per case', 0.7, 36.9], ['Trash liner 33 gal, 250 per case', 0.4, 41.3], ['Toilet tissue, 80 per case', 0.35, 52.8],
  ['Hand soap refill, 4 per case', 0.25, 58], ['Hand sanitizer refill, 6 per case', 0.4, 72.6]])
add(6, 'Cleaning & janitorial', 'each', [['Floor scrubber pad 20 in, red', 0.8, 5.9, 5], ['Floor cleaner concentrate, 1 gal', 0.5, 23.7, 4], ['Absorbent sock 3 in x 4 ft', 1.2, 4.1, 40], ['Dust mop head 36 in', 0.2, 17.3]])
add(7, 'Office supplies', 'each', [
  ['Copy paper 8.5 x 11 in, ream', 6, 5.2, 10, 40, 'case'], ['Permanent marker, black, fine', 3, 0.92, 12], ['Clipboard, letter size', 0.3, 3.4], ['Dry erase marker set', 0.4, 7.8], ['Stapler refill, 5,000 pack', 0.2, 4.6], ['Whiteboard cleaner, 8 oz', 0.15, 6.1]])
add(7, 'Labels & tags', 'pack', [['Hang tag, "Quality hold", 100 per pack', 0.5, 15.9], ['Hang tag, "Damaged", 100 per pack', 0.4, 15.9]])

const base = CAT.length
for (let i = 0; CAT.length < WANT; i++) { const s = CAT[i % base]; CAT.push({ ...s, name: `${s.name}, style ${2 + Math.floor(i / base)}`, use: Math.max(0.05, +(s.use * between(0.3, 1.2)).toFixed(2)) }) }
CAT.length = Math.min(CAT.length, WANT)

await clear()
if (argv.includes('--clear')) { console.log(`Cleared "${SITE}".`); await c.end(); process.exit(0) }

const t0 = Date.now()
const today = flag('today', (await c.query(`SELECT (now() AT TIME ZONE 'America/Chicago')::date::text AS d`)).rows[0].d)
const at = (iso, h, m = 0) => `${iso}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00-06:00`

// ---- Site, teams, accounts -----------------------------------------------------------------
const siteId = randomUUID()
const teamDay = randomUUID(), teamNight = randomUUID()
const hash = await bcrypt.hash(PASSWORD, 10)
const person = (key, full_name, flags, team = teamDay) => ({
  id: randomUUID(), username: `${key}.${TAG}`, email: `${key}@${TAG}.example.com`, password_hash: hash, full_name, team_id: team,
  is_super_admin: false, is_admin: false, is_display_user: false, is_active: true, created_at: at(today, 0), updated_at: at(today, 0),
  is_team_lead: false, is_supplies_coordinator: false, is_site_manager: false, ...flags,
})
const coord = person('supplies', 'Dana Whitfield', { is_supplies_coordinator: true })
const boss = person('supervisor', 'Chris Alvarez', { is_admin: true })
const lead = person('lead', 'Jordan Lee', { is_team_lead: true })
const lead2 = person('lead2', 'Morgan Price', { is_team_lead: true }, teamNight)

const firstDue = M.addDaysISO(M.countDueDate(today), -7 * (WEEKS - 1))
const start = M.addDaysISO(firstDue, -6)

const vendors = VENDORS.map(([name, days, how, contact], i) => ({
  id: randomUUID(), site_id: siteId, name, lead_time_days: days, contact_name: contact, contact_phone: `(555) 01${10 + i}-${2000 + i * 137}`,
  contact_email: `orders@${name.toLowerCase().replace(/[^a-z]+/g, '').slice(0, 18)}.example`, website: `https://www.${name.toLowerCase().replace(/[^a-z]+/g, '').slice(0, 18)}.example/shop`,
  account_number: `MDC-${40210 + i * 311}`, notes: [null, 'Label proofs need 2 days. Send artwork changes to Ben before noon.', null, 'Delivers Tuesdays and Thursdays only. Call ahead for dock 4.', null, 'Free freight over $500.', null, null][i],
  order_method: how, is_active: true, created_by: coord.id, created_at: at(start, 9), updated_at: at(start, 9),
}))
vendors.push({ ...vendors[5], id: randomUUID(), name: 'Tri-County Paper (old)', is_active: false, notes: 'Replaced by Midwest Packaging Co. in the spring.', contact_name: null, contact_phone: null, contact_email: null, website: null })

const log = []
const say = (when, who, area, action, entity_id, summary) => log.push({ id: randomUUID(), site_id: siteId, created_at: when, actor_id: who.id, actor_name: who.full_name, area, action, entity_id, summary: summary.slice(0, 2000) })
const q = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })
vendors.forEach((v, i) => say(at(start, 9, i), coord, 'vendor', 'add', v.id, `Added vendor ${v.name}`))

// ---- Supplies -------------------------------------------------------------------------------
const DRIFT = { 1: 1.38, 14: 0.68, 26: 1.3, 45: 1.25, 60: 0.72, 88: 1.45 }   // planning number is wrong for these
const LOW_MIN = new Set([20, 36, 44, 53, 63])                                 // min set too low for the lead time
const NEW = new Set([CAT.length - 1])                                         // added this week, never counted
const NO_USE = new Set([39, 101])                                             // no daily usage entered
const nice = (n) => (n >= 1000 ? Math.round(n / 50) * 50 : n >= 100 ? Math.round(n / 10) * 10 : n >= 10 ? Math.round(n) : Math.max(1, Math.ceil(n)))
const supplies = CAT.map((s, i) => {
  const leadDays = VENDORS[s.v][1]
  const min = nice(s.use * (LOW_MIN.has(i) ? leadDays * 0.6 : leadDays + int(6, 10)))
  const size = s.by === 'uom' ? 1 : s.by === 'case' ? s.cs : s.cs * s.pal
  const max = nice(Math.max(min + s.use * int(14, 24), min + size))
  return {
    row: {
      id: randomUUID(), site_id: siteId, vendor_id: vendors[s.v].id, name: s.name, description: i % 7 === 0 ? 'Used at pack-out on both shifts. Reorder the same spec only; substitutes need quality approval first.' : null,
      vendor_part_number: `${VENDORS[s.v][0].slice(0, 2).toUpperCase()}-${10440 + i * 13}`, sap_part_number: `400${10000 + i * 7}`, category: s.cat, uom: s.uom, min_qty: min, max_qty: max,
      daily_usage: NO_USE.has(i) ? null : s.use, moq: s.by === 'case' && i % 3 === 0 ? 2 : null, case_pack: s.cs, pallet_cases: s.pal, order_unit: s.by, order_unit_size: s.by === 'uom' ? null : size,
      price: i === 30 ? null : s.price, is_active: true, created_by: coord.id, created_at: at(NEW.has(i) ? M.addDaysISO(today, -2) : start, 10, i % 60), updated_at: at(start, 10, i % 60),
    },
    i, v: s.v, real: s.use * (DRIFT[i] ?? near(0.06)), level: Math.round(max - s.use * between(0, 7)), counts: [], receipts: [], inbound: [], isNew: NEW.has(i),
  }
})
supplies.forEach((s) => say(s.row.created_at, coord, 'supply', 'add', s.row.id, `Added supply "${s.row.name}" (${VENDORS[s.v][0]}, ${s.row.uom}; min ${q(s.row.min_qty)}, max ${q(s.row.max_qty)}${s.row.price != null ? `, $${s.row.price}` : ''})`))

// ---- Week by week ----------------------------------------------------------------------------
const counts = [], lines = [], orders = [], orderLines = [], receipts = [], moves = [], suggestions = [], changes = []
const missedWeek = WEEKS - 5, lateWeeks = new Set([4, 11, WEEKS - 8]), coverWeeks = new Set([9, WEEKS - 8])
const REASONS_DOWN = ['Big kit order on Thursday used more than usual', 'Two cases damaged in the aisle, thrown out', 'Night shift borrowed some for the returns area', 'Used up on the relabel project']
const REASONS_UP = ['Found a full case behind the baler', 'Slow week, fewer shipments', 'Returned from the pack line at end of shift', 'Last count missed the overflow rack']
const lastWeek = WEEKS - 1
const open = []
let po = 45001

const receive = (d) => {
  for (const o of open.filter((x) => x.arrive === d)) {
    const partial = o.partial && !o.split
    for (const l of o.lines) {
      const left = l.qty - l.got
      const got = partial ? (o.lines.length > 1 && l === o.lines[0] ? 0 : Math.max(1, Math.floor(left * 0.6 / l.size) * l.size)) : left
      if (got <= 0) continue
      l.got += got
      receipts.push({ id: randomUUID(), site_id: siteId, line_id: l.id, supply_id: l.s.row.id, qty: got, received_on: d, received_by: coord.id, received_by_name: coord.full_name, created_at: at(d, 13, int(0, 50)) })
      l.s.receipts.push({ date: d, qty: got }); l.s.level += got
    }
    const full = o.lines.every((l) => l.got >= l.qty)
    say(at(d, 13, 55), coord, 'order', 'receive', o.row.id, `Recorded a delivery on ${M.dayLabel(d)} for the ${o.vendor} order of ${M.dayLabel(o.row.ordered_on)} (PO ${o.row.po_number}): ${o.lines.slice(0, 6).map((l) => `${l.s.row.name} ${q(l.got)} ${l.s.row.uom}`).join(', ')}${o.lines.length > 6 ? ` and ${o.lines.length - 6} more` : ''} — ${full ? 'received in full' : 'the rest stays open'}`)
    if (full) { o.row.received_on = d; open.splice(open.indexOf(o), 1) } else { o.split = true; o.arrive = week >= lastWeek - 1 ? '9999-01-01' : M.addWorkingDays(d, int(2, 5)) }
  }
}
const place = (v, list, d, who) => {
  const vendor = vendors[v], id = randomUUID(), good = VENDORS[v][4]
  const lead = VENDORS[v][1]
  const promised = M.addWorkingDays(d, Math.max(1, lead + int(-1, 1)))
  const slip = chance(good) ? (chance(0.25) ? -1 : 0) : int(1, 3)
  let arrive = slip < 0 ? M.subtractWorkingDays(promised, 1) : M.addWorkingDays(promised, slip)
  if (arrive <= d) arrive = M.addWorkingDays(d, 1)
  const confirmed = chance(0.9)
  const moved = slip > 1 && confirmed && chance(0.6)
  const row = { id, site_id: siteId, vendor_id: vendor.id, ordered_on: d, po_number: String(po++), confirmed_arrival: confirmed ? (moved ? M.addWorkingDays(promised, slip - 1) : promised) : null, notes: null, received_on: null,
    closed_on: null, closed_reason: null, closed_by: null, closed_by_name: null, created_by: who.id, created_by_name: who.full_name, created_at: at(d, 14, int(0, 55)), updated_at: at(d, 15) }
  const ls = list.map(({ s, qty }) => ({ id: randomUUID(), s, qty, got: 0, size: M.orderUnitSize(s.row) ?? 1 }))
  orders.push(row)
  ls.forEach((l) => orderLines.push({ id: l.id, site_id: siteId, order_id: id, supply_id: l.s.row.id, qty_ordered: l.qty, price_paid: l.s.row.price }))
  if (confirmed) moves.push({ id: randomUUID(), site_id: siteId, order_id: id, old_date: null, new_date: promised, changed_by: who.id, changed_by_name: who.full_name, changed_at: at(M.addDaysISO(d, 1) > today ? d : M.addDaysISO(d, 1), 9) })
  if (moved) { const on = M.subtractWorkingDays(promised, 1); moves.push({ id: randomUUID(), site_id: siteId, order_id: id, old_date: promised, new_date: row.confirmed_arrival, changed_by: coord.id, changed_by_name: coord.full_name, changed_at: at(on > today ? today : on, 11) }) }
  const total = ls.reduce((t, l) => t + l.qty * (l.s.row.price ?? 0), 0)
  say(row.created_at, who, 'order', 'add', id, `Placed an order with ${vendor.name} (PO ${row.po_number}) on ${M.dayLabel(d)} from To order: ${ls.slice(0, 6).map((l) => `${l.s.row.name} ${q(l.qty)} ${l.s.row.uom}`).join(', ')}${ls.length > 6 ? ` and ${ls.length - 6} more` : ''} — ${total.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}`)
  const o = { row, lines: ls, arrive, partial: chance(0.14), vendor: vendor.name }
  // The last two weeks leave real life on the board: one delivery overdue, one part-delivered, one never confirmed.
  if (week === lastWeek - 1 && v === 4) { row.confirmed_arrival = M.addWorkingDays(d, 6); o.arrive = '9999-01-01' }
  if (week === lastWeek - 1 && v === 1) { o.partial = true; o.arrive = M.addWorkingDays(d, 7) }
  if (week === lastWeek && v === 2) row.confirmed_arrival = null
  open.push(o)
  return o
}

let week = 0
for (let d = firstDue; d <= today; d = M.addDaysISO(d, 1)) {
  const due = M.addDaysISO(firstDue, 7 * week)
  const missed = week === missedWeek
  const countDay = missed ? null : lateWeeks.has(week) ? M.addDaysISO(due, week === 11 ? 2 : 1) : due
  if (week < WEEKS && d === countDay) {
    const who = coverWeeks.has(week) ? boss : coord
    const current = week === lastWeek
    const id = randomUUID()
    const counted = (s) => !current || s.v <= 4 && !(s.v === 4 && s.i % 3 === 0)
    const active = supplies.filter((s) => !s.isNew || current)
    const row = { id, site_id: siteId, due_date: due, count_date: d, started_by: who.id, started_by_name: who.full_name, started_at: at(d, 8), finished_by: current ? null : who.id, finished_by_name: current ? null : who.full_name,
      finished_at: current ? null : at(d, 11, 20), finished_on: current ? null : d, late_reason: null }
    counts.push(row)
    say(at(d, 8), who, 'count', 'add', id, `Started the count due ${M.dayLabel(due)} (${active.length} supplies)`)
    const toOrder = new Map()
    active.forEach((s, n) => {
      const last = s.counts.at(-1)
      const expected = last ? M.expectedOnHand({ count: last, receipts: s.receipts, dailyUsage: s.row.daily_usage, onDate: d }) : null
      const line = { id: randomUUID(), site_id: siteId, count_id: id, supply_id: s.row.id, expected_qty: expected, counted_qty: null, note: null, counted_by: null, counted_at: null, first_counted_on: null, stock_on: null, stock_at: null }
      lines.push(line)
      if (!counted(s)) return
      const onDay = current && s.v >= 3 ? M.addDaysISO(d, 1) : d
      const qty = Math.max(0, Math.round(s.level))
      Object.assign(line, { counted_qty: qty, counted_by: who.id, counted_at: at(onDay, 8 + Math.floor(n / 35), n % 60), first_counted_on: onDay, stock_on: onDay, stock_at: at(onDay, 8 + Math.floor(n / 35), n % 60) })
      if (M.needsVarianceNote(expected, qty, s.row.max_qty)) line.note = current && s.i % 4 === 1 ? null : pick(qty < expected ? REASONS_DOWN : REASONS_UP)
      s.counts.push({ date: d, qty }); s.level = qty
      say(line.counted_at, who, 'count', 'edit', id, `Counted ${q(qty)} ${s.row.uom} of "${s.row.name}" (count due ${M.dayLabel(due)})${expected == null ? '' : ` — expected ${q(expected)}`}`)
      const onOrder = open.flatMap((o) => o.lines).filter((l) => l.s === s).reduce((t, l) => t + l.qty - l.got, 0)
      const sug = M.suggestOrder({ ...s.row, counted: qty, onOrder, min: s.row.min_qty, max: s.row.max_qty, moq: s.row.moq })
      if (sug) { if (!toOrder.has(s.v)) toOrder.set(s.v, []); toOrder.get(s.v).push({ s, qty: sug.qty, onOrder, count: qty, countId: id }) }
    })
    if (!current) say(at(d, 11, 20), who, 'count', 'complete', id, `The count due ${M.dayLabel(due)} is complete — all ${active.length} supplies counted, ${d > due ? `late (completed ${M.dayLabel(d)})` : 'on time'}`)
    for (const [v, list] of toOrder) {
      if (current && v > 2) {   // still waiting on the Orders tab
        list.forEach((x, k) => suggestions.push({ id: randomUUID(), site_id: siteId, supply_id: x.s.row.id, count_id: id, counted_qty: x.count, on_order_qty: x.onOrder, suggested_qty: x.qty, qty: k === 1 ? x.qty * 2 : x.qty,
          adjusted_by: k === 1 ? coord.id : null, adjusted_by_name: k === 1 ? coord.full_name : null, adjusted_at: k === 1 ? at(d, 12) : null, dismissed_by_name: null, dismissed_at: null, estimated: false, created_at: at(d, 10), updated_at: at(d, 10) }))
      } else place(v, list, d, who)
    }
  }
  receive(d)
  if (M.isSupplyWorkingDay(d)) for (const s of supplies) s.level = Math.max(0, s.level - s.real * near(0.18))
  if (M.addDaysISO(d, 1) >= M.addDaysISO(due, 7)) week++
}
// One order called off, one never confirmed, one overdue: all happen in real life.
const stale = orders.length ? [open.find((o) => o.row.vendor_id === vendors[5].id && !o.row.received_on)].filter(Boolean) : []
stale.slice(0, 1).forEach((o) => { Object.assign(o.row, { closed_on: M.addDaysISO(today, -3), closed_reason: 'Vendor discontinued the item, replacement ordered from Midwest Packaging Co.', closed_by: coord.id, closed_by_name: coord.full_name }) })

// ---- History on the supplies ------------------------------------------------------------------
const change = (s, field, old_value, new_value, d, who, label) => {
  changes.push({ id: randomUUID(), site_id: siteId, supply_id: s.row.id, field, old_value: String(old_value), new_value: String(new_value), changed_by: who.id, changed_by_name: who.full_name, changed_at: at(d, 15) })
  say(at(d, 15), who, 'supply', 'edit', s.row.id, `Edited supply "${s.row.name}": ${label}`)
}
const back = (w) => M.addDaysISO(today, -7 * Math.min(w, WEEKS - 1))
supplies.filter((s) => s.v === 0 && s.i < 8 && s.row.price).forEach((s) => change(s, 'price', +(s.row.price * 0.93).toFixed(4), s.row.price, back(9), coord, `price $${(s.row.price * 0.93).toFixed(2)} → $${s.row.price}`))
supplies.filter((s) => s.v === 1 && s.i % 4 === 0 && s.row.price).forEach((s) => change(s, 'price', +(s.row.price * 0.9).toFixed(4), s.row.price, back(6), coord, `price $${(s.row.price * 0.9).toFixed(2)} → $${s.row.price}`))
supplies.filter((s) => s.i % 17 === 3).forEach((s) => change(s, 'min_qty', nice(s.row.min_qty * 0.8), s.row.min_qty, back(4), boss, `min ${q(nice(s.row.min_qty * 0.8))} → ${q(s.row.min_qty)}`))
supplies.filter((s) => s.i % 23 === 5 && s.row.daily_usage).forEach((s) => change(s, 'daily_usage', +(s.row.daily_usage * 0.85).toFixed(2), s.row.daily_usage, back(3), coord, `daily usage ${q(s.row.daily_usage * 0.85)} → ${q(s.row.daily_usage)}`))

// ---- Purchase requests ---------------------------------------------------------------------------
const ASK = [
  ['Anti-fatigue mat 3 x 5 ft', 6, 84.5, 'Pack stations 4 to 9, the old ones are curling at the edges', 'Pack line B', 'submitted', -2, 12],
  ['Rolling ladder, 5 step, 450 lb', 1, 389, 'Replaces the one tagged out by safety last week', 'Receiving', 'submitted', -5, 3],
  ['Label printer cart with power', 2, 1249.99, 'So relabel work can happen in the aisle instead of walking to the desk', 'Quality', 'submitted', -9, -1],
  ['Bluetooth ring scanner, right hand, medium', 4, 312.4, 'Two are failing daily and two are spares for peak season', 'Jordan Lee', 'ordered', -12, 6],
  ['Dock door curtain strip, 12 in x 10 ft', 18, 22.75, 'Door 7 loses heat, strips are torn', 'Facilities', 'ordered', -16, -2],
  ['Insulated work gloves, large', 24, 14.2, 'Dock crew, winter', 'Morgan Price', 'received', -20, -8],
  ['Wire shelving unit 48 x 18 x 72 in', 3, 164, 'Overflow for returns', 'Returns', 'received', -31, -18],
  ['Replacement caster set for tuggers', 2, 96.3, 'Flat spots, loud and hard to steer', 'Maintenance', 'received', -44, -30],
  ['Espresso machine', 1, 799, 'Break room', 'Jordan Lee', 'declined', -18, -4],
  ['Tablet mount for pallet jack', 5, 58.9, 'For the count and cycle work', 'Morgan Price', 'received', -60, -45],
]
const requests = ASK.filter((r) => -r[6] < WEEKS * 7).map(([item, quantity, price_each, reason, requested_for, status, asked, need], i) => {
  const who = i % 3 === 2 ? boss : i % 2 ? lead2 : lead
  const asked_on = M.addDaysISO(today, asked), ordered = M.addDaysISO(asked_on, 2)
  return { id: randomUUID(), site_id: siteId, team_id: who.team_id, team_name: who === lead2 ? 'Mock DC Nights' : 'Mock DC Days', requested_by: who.id, requested_by_name: who.full_name, item, link: i % 2 ? null : 'https://www.example.com/products/' + item.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    quantity, price_each, need_by: M.addDaysISO(today, need), reason, status, ordered_on: ['ordered', 'received'].includes(status) ? ordered : null, expected_on: ['ordered', 'received'].includes(status) ? M.addDaysISO(today, status === 'ordered' ? need : need - 1) : null,
    received_on: status === 'received' ? M.addDaysISO(today, need - 1) : null, declined_on: status === 'declined' ? M.addDaysISO(asked_on, 1) : null, decline_reason: status === 'declined' ? 'Not an operating supply. Ask facilities about break room equipment.' : null,
    handled_by: status === 'submitted' ? null : coord.id, handled_by_name: status === 'submitted' ? null : coord.full_name, created_at: at(asked_on, 10), updated_at: at(asked_on, 10), requested_for }
})
requests.forEach((r) => say(r.created_at, { id: r.requested_by, full_name: r.requested_by_name }, 'request', 'add', r.id, `Asked for ${q(r.quantity)} × "${r.item}" for ${r.requested_for}, needed by ${M.dayLabel(r.need_by)}: "${r.reason}"`))

// ---- Write it all, or nothing -----------------------------------------------------------------------
await c.query('BEGIN')
await c.query('INSERT INTO sites (id, name) VALUES ($1, $2)', [siteId, SITE])
await c.query('INSERT INTO teams (id, name, site_id) VALUES ($1, $2, $5), ($3, $4, $5)', [teamDay, `${SITE} Days`, teamNight, `${SITE} Nights`, siteId])
await insert('user_profiles', [coord, boss, lead, lead2])
await insert('supply_vendors', vendors)
await insert('supplies', supplies.map((s) => s.row))
await insert('supply_counts', counts)
await insert('supply_count_lines', lines)
await insert('supply_orders', orders)
await insert('supply_order_lines', orderLines)
await insert('supply_receipts', receipts)
await insert('supply_order_date_changes', moves)
await insert('supply_order_suggestions', suggestions)
await insert('supply_changes', changes)
await insert('purchase_requests', requests)
await insert('supply_log', log)
await c.query('COMMIT')
await c.query('ANALYZE')
await c.end()
console.log(`"${SITE}" in ${((Date.now() - t0) / 1000).toFixed(1)}s: ${supplies.length} supplies, ${vendors.length} vendors, ${counts.length} counts (${lines.length} lines), ${orders.length} orders (${open.length} open), ${receipts.length} receipts, ${suggestions.length} to order, ${requests.length} requests, ${log.length} log entries. today=${today}`)
console.log(`Sign in: supplies@ / supervisor@ / lead@${TAG}.example.com, password ${PASSWORD}`)
