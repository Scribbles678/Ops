/**
 * Mock Site Metrics data: one site ("Lakeside DC (mock)") with five teams, a team
 * lead on each, two supervisors and a Site Manager,
 * filled as if supervisors had been recording time off, leaves, hires and leavers for
 * eighteen months to two and a half years (since a January).
 *
 *   npm run seed:metrics                 the dev database (localhost:5433)
 *   npm run seed:metrics -- --clear      take it away again
 *   node scripts/seed-metrics-mock.mjs [--db <url>] [--site "Lakeside DC (mock)"]
 *
 * Refuses any database that isn't on this machine. Nothing outside the mock site is touched:
 * a re-run deletes and rebuilds that site only, and keeps its goals and attrition settings. Rows are written the way the app writes them
 * (a request creates its pto_days row, a call-in stands alone, someone who left has a last
 * day and a reason). It works out no metric itself: that is server/utils/siteMetrics.ts.
 * The people are made up, and there are no schedules: Site Metrics doesn't read them.
 * scripts/seed-demo.mjs (npm run seed:demo) fills the same site for every other page.
 */
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)
const flag = (n, d = null) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d }
const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')
const DB = flag('db', 'postgresql://postgres:postgres@localhost:5433/scheduling')
const SITE = flag('site', 'Lakeside DC (mock)')
const MAIL = 'lakeside.mock.example.com'
const PASSWORD = 'testpass123'
const ZONE = 'America/Chicago'

if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(new URL(DB).hostname)) {
  console.error('Refusing: this only runs against a database on this machine.'); process.exit(1)
}
const req = createRequire(ROOT + '/package.json')
const { Client } = req('pg')
const bcrypt = req('bcryptjs')

// Same data every run on the same day.
let seed = 20270104
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
const int = (a, b) => Math.floor(a + rnd() * (b - a + 1))
const chance = (p) => rnd() < p
const pick = (a) => a[int(0, a.length - 1)]
/** One of [value, weight]. */
const weighted = (pairs) => { let r = rnd() * pairs.reduce((n, [, w]) => n + w, 0); for (const [v, w] of pairs) { r -= w; if (r <= 0) return v } return pairs[0][0] }

// ---- dates as YYYY-MM-DD ------------------------------------------------------------
const DAY = 86_400_000
const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10)
const between = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY)
const dow = (d) => new Date(d + 'T00:00:00Z').getUTCDay()
const monday = (d) => add(d, dow(d) === 0 ? 1 : dow(d) === 1 ? 0 : 8 - dow(d)) // on or after
/** A moment on the site's clock, near enough: Central is 5 or 6 hours behind. */
const at = (d, hour, minute = int(0, 59)) => `${d}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-06:00`

const c = new Client({ connectionString: DB })
await c.connect()
const TODAY = (await c.query(`SELECT (now() AT TIME ZONE $1)::date::text AS d`, [ZONE])).rows[0].d
const YEAR = Number(TODAY.slice(0, 4))
/** The day the app went live at the mock site: its first record. */
const LIVE = `${add(TODAY, -548).slice(0, 4)}-01-02`
/** Time off already asked for goes this far ahead. */
const AHEAD = 60

async function clear() {
  const s = (await c.query('SELECT id FROM sites WHERE name = $1', [SITE])).rows[0]
  await c.query('DELETE FROM user_profiles WHERE email LIKE $1', [`%@${MAIL}`])
  if (!s) return
  // Supplies hold their site back on purpose, so they go first (scripts/seed-demo.mjs puts them there).
  for (const t of ['supply_order_suggestions', 'purchase_requests', 'supply_receipts', 'supply_order_date_changes', 'supply_order_lines', 'supply_orders',
    'supply_count_changes', 'supply_count_lines', 'supply_counts', 'supply_changes', 'supply_log', 'supplies', 'supply_vendors', 'supply_options']) {
    await c.query(`DELETE FROM ${t} WHERE site_id = $1`, [s.id])
  }
  await c.query('DELETE FROM teams WHERE site_id = $1', [s.id]) // everything on a team goes with it
  await c.query('DELETE FROM sites WHERE id = $1', [s.id])
}
async function insert(table, rows) {
  if (!rows.length) return
  const cols = Object.keys(rows[0])
  for (let i = 0; i < rows.length; i += 4000) {
    await c.query(`INSERT INTO ${table} (${cols.join(',')}) SELECT ${cols.join(',')} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [JSON.stringify(rows.slice(i, i + 4000))])
  }
}

// ---- The five teams -----------------------------------------------------------------
/**
 * people: at the start. contractors: their share. callIns: full days called in a year, per
 * person. leave / contractLeave: the share of employees / contractors who leave in a year.
 */
const TEAMS = [
  { name: 'Inbound & Receiving', people: 38, target: 40, contractors: 0.24, callIns: 6.2, leave: 0.17, contractLeave: 0.6, shifts: [['6AM', 6, 0.7], ['2PM', 14, 0.3]] },
  { name: 'Order Picking', people: 62, target: 66, contractors: 0.42, callIns: 9.6, leave: 0.34, contractLeave: 0.95, shifts: [['7AM', 7, 0.6], ['3PM', 15, 0.4]] },
  { name: 'Packing & Shipping', people: 47, target: 48, contractors: 0.33, callIns: 7.4, leave: 0.24, contractLeave: 0.75, shifts: [['8AM', 8, 0.6], ['4PM short', 16, 0.4]], saturday: true },
  { name: 'Inventory Control', people: 16, target: 16, contractors: 0.06, callIns: 3.1, leave: 0.08, contractLeave: 0.4, shifts: [['7AM', 7, 1]] },
  { name: 'Returns', people: 21, target: null, contractors: 0.28, callIns: 5.4, leave: 0.2, contractLeave: 0.7, shifts: [['8AM', 8, 1]] },
]
const HOURS = { full: 8.5, short: 4.5 } // a short shift has no lunch
const clock = (h) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${h % 1 ? '30' : '00'}:00`

/** The days the site was closed, `y` in: nobody works, nobody asks for time off. */
const nth = (y, m, weekday, n) => { let d = `${y}-${String(m).padStart(2, '0')}-01`; while (dow(d) !== weekday) d = add(d, 1); return add(d, 7 * (n - 1)) }
const holidays = (y) => {
  let memorial = nth(y, 5, 1, 4); if (add(memorial, 7).slice(5, 7) === '05') memorial = add(memorial, 7)
  const july = `${y}-07-04`, thanks = nth(y, 11, 4, 4)
  return [[`${y}-01-01`, "New Year's Day"], [memorial, 'Memorial Day'], [dow(july) === 6 ? add(july, -1) : dow(july) === 0 ? add(july, 1) : july, 'Independence Day'],
    [nth(y, 9, 1, 1), 'Labor Day'], [thanks, 'Thanksgiving'], [add(thanks, 1), 'Day after Thanksgiving'], [`${y}-12-24`, 'Christmas Eve'], [`${y}-12-25`, 'Christmas Day']]
}
const CLOSED = new Map(Array.from({ length: YEAR + 2 - Number(LIVE.slice(0, 4)) }, (_, i) => Number(LIVE.slice(0, 4)) + i).flatMap(holidays))

const FIRST = 'Aaliyah,Aaron,Abby,Adrian,Aisha,Alan,Alma,Amir,Andre,Angela,Anita,Antonio,Ben,Bianca,Brandon,Bruno,Carla,Carlos,Cassie,Cedric,Chloe,Clara,Corey,Dana,Darius,Deepa,Derek,Diana,Dmitri,Donna,Eddie,Elena,Eli,Emeka,Erin,Esther,Fatima,Felix,Fiona,Frank,Gabriela,Gary,Gina,Grace,Hamid,Hannah,Hector,Imani,Irene,Isaac,Jade,Jamal,Janet,Javier,Jenna,Joan,Jorge,Julia,Kareem,Kayla,Keith,Kira,Lamar,Laura,Leon,Lila,Luis,Lydia,Malik,Maria,Marvin,Maya,Miguel,Mina,Nadia,Nate,Nina,Noel,Olga,Omar,Oscar,Paige,Pedro,Priya,Rachel,Ramon,Rita,Rosa,Ruben,Ruth,Sam,Sara,Selena,Simon,Sofia,Tariq,Teresa,Tina,Tony,Vera,Victor,Wendy,Yusuf,Zoe'.split(',')
const LAST = 'Acosta,Adeyemi,Allen,Baker,Banerjee,Barnes,Bell,Boyd,Brooks,Burke,Campos,Carter,Chavez,Chen,Cole,Cruz,Davis,Diaz,Dixon,Doyle,Duarte,Ellis,Espinoza,Farah,Fields,Flores,Ford,Garza,Gibson,Gomez,Greene,Gupta,Hall,Harris,Hernandez,Hill,Holt,Hughes,Hussein,Jackson,James,Kaur,Kelly,Khan,Kim,King,Kumar,Lane,Lee,Lopez,Lowe,Mack,Martin,Medina,Mills,Mitchell,Morales,Myers,Nash,Nelson,Nunez,Oduya,Ortega,Osei,Page,Park,Perez,Perry,Phillips,Pierce,Porter,Price,Quintero,Ramos,Reed,Rhodes,Rivera,Robinson,Rojas,Ross,Russo,Salazar,Sanders,Santos,Scott,Shah,Shaw,Silva,Singh,Soto,Stone,Suarez,Taylor,Thomas,Tucker,Vega,Walker,Ward,Watts,Webb,Wells,White,Wood,Wright,Yang,Young,Zamora'.split(',')
const used = new Set()
const newName = () => { for (;;) { const n = `${pick(FIRST)}|${pick(LAST)}`; if (!used.has(n)) { used.add(n); return n.split('|') } } }
let nextUpi = 71040000

const people = [], separations = [], leaves = []
/** Everyone, over the whole time: what they were, from when to when. `gone` is their last day. */
function hire(team, start, contractor, extra = {}) {
  const [first, last] = extra.name ?? newName()
  const p = {
    id: randomUUID(), team, first, last, upi: extra.upi ?? String((nextUpi += int(3, 60))), start, contractor, becameEmployee: null, gone: null, back: null,
    shift: weighted(team.shifts.map((s) => [s, s[2]])),
    // Most people seldom call in; a few do often.
    often: weighted([[0.25, 25], [0.8, 50], [1.9, 18], [3.6, 7]]),
  }
  people.push(p); team.here.push(p)
  return p
}
const isContractor = (p, d) => p.contractor && (!p.becameEmployee || d < p.becameEmployee)
function leaves_team(p, d, reason) {
  p.gone = d; p.team.here = p.team.here.filter((x) => x !== p)
  const s = { p, last_day: d, reason, was_contractor: isContractor(p, d), reactivated_on: null }
  separations.push(s)
  return s
}

// ---- Who works there, day by day: hires, leavers, contractors hired on ---------------
const opening = () => (chance(0.3) ? add(LIVE, -int(20, 330)) : add(LIVE, -int(330, 330 + 365 * 11)))
for (const t of TEAMS) {
  t.id = randomUUID(); t.here = []; t.hiring = []
  t.shifts = t.shifts.map(([name, from, share]) => {
    const short = name.includes('short'), end = from + (short ? HOURS.short : HOURS.full)
    return Object.assign([name, from, share], { id: randomUUID(), short, start: clock(from), end: clock(end), lunch: short ? null : from + 4 })
  })
  for (let i = 0; i < t.people; i++) { const con = i < t.people * t.contractors; hire(t, con ? add(LIVE, -int(10, 420)) : opening(), con) }
}
const WORKDAYS = 250
for (let d = LIVE; d <= TODAY; d = add(d, 1)) {
  if (dow(d) === 0 || dow(d) === 6 || CLOSED.has(d)) continue
  for (const t of TEAMS) {
    for (const h of t.hiring.filter((x) => x.on <= d)) { t.hiring.splice(t.hiring.indexOf(h), 1); hire(t, d, h.contractor) }
    for (const p of [...t.here]) {
      const days = between(p.start, d), con = isContractor(p, d)
      const early = days < 90 ? 2.6 : days < 365 ? 1.3 : 0.75
      if (days > 5 && chance(((con ? t.contractLeave : t.leave) / WORKDAYS) * early)) {
        leaves_team(p, d, con ? weighted([['contract_ended', 60], ['resigned', 22], ['let_go', 18]]) : weighted([['resigned', 66], ['let_go', 24], ['other', 10]]))
        // Replaced a few weeks later, on a Monday; now and then not at all.
        if (chance(0.95)) t.hiring.push({ on: monday(add(d, int(8, 40))), contractor: chance(con ? 0.85 : t.contractors) })
      } else if (con && !p.becameEmployee && days > 120 && chance(0.32 / WORKDAYS)) p.becameEmployee = d
    }
  }
}
// Three people moved to another team at the site, one of them this month; one came back.
for (const [from, to, d] of [[1, 3, `${YEAR - 1}-08-15`], [1, 0, add(TODAY, -232)], [2, 4, add(TODAY, -16)]]) {
  let on = d; while (dow(on) !== 5) on = add(on, -1)
  const p = TEAMS[from].here.find((x) => !x.contractor && x.start < add(on, -200))
  leaves_team(p, on, 'moved_team')
  hire(TEAMS[to], add(on, 3), false, { name: [p.first, p.last], upi: p.upi })
}
const back = separations.find((s) => s.reason === 'resigned' && s.last_day > add(TODAY, -330) && s.last_day < add(TODAY, -90))
if (back) { back.reactivated_on = monday(add(back.last_day, 45)); back.p.back = back.reactivated_on; back.p.team.here.push(back.p) }

const onBooks = (p, d) => d >= p.start && (!p.gone || d <= p.gone || (p.back && d >= p.back))

// ---- Leaves of absence ---------------------------------------------------------------
const NOTES = ['Medical leave', 'Parental leave', 'Family leave', 'Military leave', null]
const addLeave = (p, start, end) => { leaves.push({ p, start, end }); (p.leaves ??= []).push({ start, end }) }
for (const p of people) {
  const from = p.start > LIVE ? p.start : LIVE, to = p.gone && !p.back ? p.gone : add(TODAY, -30)
  if (p.contractor || between(from, to) < 120 || !chance((between(from, to) / 365) * 0.07)) continue
  const start = monday(add(from, int(20, between(from, to) - 70)))
  addLeave(p, start, add(start, 7 * int(2, 12) - 3))
}
// Today: a few people out, one back within two weeks, one with no return date.
const free = (p) => !p.contractor && !p.gone && !p.leaves && p.start < add(TODAY, -200)
for (const [team, start, end] of [[0, -40, 25], [1, -19, 9], [1, -65, null], [2, -30, 47], [4, -12, 5]]) {
  const p = TEAMS[team].here.find(free)
  addLeave(p, add(TODAY, start), end === null ? null : add(TODAY, end))
}
const onLeave = (p, d) => p.leaves?.some((l) => d >= l.start && (!l.end || d <= l.end))

// ---- Time off ------------------------------------------------------------------------
const requests = [], ptoDays = []
const works = (p, d) => !CLOSED.has(d) && dow(d) !== 0 && (dow(d) !== 6 || p.team.saturday) && onBooks(p, d) && !onLeave(p, d)
const taken = new Set()
const claim = (p, d) => { const k = p.id + d; if (taken.has(k) || !works(p, d)) return false; taken.add(k); return true }
const h = (p, n) => clock(p.shift[1] + n)
const span = (p) => (p.shift.short ? HOURS.short : HOURS.full)

/** An approved request and the time-off row it creates (insertPtoForRequest in server/utils/timeOff.ts). */
function request(p, d, type, askedOn, { from = null, to = null, sick = false, status = 'approved', note = null } = {}) {
  const pto = status !== 'approved' ? null : {
    id: randomUUID(), employee_id: p.id, team_id: p.team.id, pto_date: d, is_protected_sick: sick, is_unplanned: null, notes: note ?? 'Approved via request system', created_at: at(askedOn, int(7, 15)),
    pto_type: { pto_full_day: 'full_day', pto_partial: 'partial', leave_early: 'leave_early', arrive_late: 'arrive_late' }[type],
    start_time: type === 'arrive_late' ? '00:00:00' : from, end_time: type === 'arrive_late' ? from : to,
  }
  if (pto) ptoDays.push(pto)
  requests.push({
    id: randomUUID(), employee_id: p.id, team_id: p.team.id, request_type: type, status, request_date: d, start_time: from, end_time: to,
    rejection_reason: status === 'rejected' ? 'Daily time-off limit reached' : null, created_pto_id: pto?.id ?? null, admin_override: false, notes: note, created_at: at(askedOn, int(7, 15)), is_protected_sick: sick,
  })
}
/** Time off or a call-in a supervisor entered on the schedule page. */
const byHand = (p, d, type, { from = null, to = null, sick = false, unplanned = null, note = null } = {}) =>
  ptoDays.push({ id: randomUUID(), employee_id: p.id, team_id: p.team.id, pto_date: d, pto_type: type, start_time: from, end_time: to, is_protected_sick: sick, is_unplanned: unplanned, notes: note, created_at: at(d, int(6, 9)) })

const END = add(TODAY, AHEAD)
// Vacations and days off: summer, Thanksgiving and the end of December are popular.
const MONTH_PULL = [0.5, 0.6, 1, 0.9, 1, 1.5, 1.9, 1.6, 0.8, 0.8, 1.2, 1.9]
for (const p of people) {
  const from = p.start > LIVE ? p.start : LIVE, to = p.gone && !p.back ? p.gone : END
  const years = between(from, to) / 365
  if (years <= 0) continue
  let left = Math.round((p.contractor ? int(2, 6) : Math.min(20, 9 + between(p.start, TODAY) / 365)) * years)
  for (let tries = 0; left > 0 && tries < 200; tries++) {
    const start = add(from, int(0, between(from, to)))
    if (!chance(MONTH_PULL[Number(start.slice(5, 7)) - 1] / 1.9)) continue
    const length = weighted([[1, 46], [2, 20], [3, 9], [4, 7], [5, 18]])
    let asked = add(start, -int(length > 2 ? 18 : 2, length > 2 ? 90 : 35))
    if (asked < LIVE) asked = LIVE
    if (asked > TODAY) asked = add(TODAY, -int(0, 12)) // only what's been asked for by now
    const first = length === 5 ? monday(start) : start
    if (first <= asked) continue
    for (let d = first, n = 0; n < length && left > 0; d = add(d, 1)) {
      if (between(first, d) > 9) break
      if (!works(p, d) || d > END) continue
      n++
      if (!claim(p, d)) continue
      left--
      if (chance(0.06)) byHand(p, d, 'full_day', { unplanned: false, note: 'Agreed with supervisor' })
      else request(p, d, 'pto_full_day', asked)
    }
  }
  // Appointments and errands asked for ahead: part days, some as protected sick time.
  for (let i = Math.round(years * int(1, 7)); i > 0; i--) {
    const d = add(from, int(0, between(from, to))), asked = add(d, -int(1, 14))
    if (asked < LIVE || asked > TODAY || !claim(p, d)) continue
    const type = pick(['leave_early', 'arrive_late', 'pto_partial']), sick = !isContractor(p, d) && chance(0.35)
    if (p.shift.short || type === 'leave_early') request(p, d, 'leave_early', asked, { from: h(p, span(p) - int(1, 3)), sick })
    else if (type === 'arrive_late') request(p, d, type, asked, { from: h(p, int(1, 3)), sick })
    else request(p, d, type, asked, { from: h(p, int(1, 2)), to: h(p, int(5, 6)), sick })
  }
}
// Call-ins, late arrivals and going home sick: Mondays, Fridays and winter are worst.
const WEEKDAY_PULL = [0, 1.45, 0.88, 0.76, 0.86, 1.3, 1.2]
const WINTER = [1.3, 1.25, 1.05, 0.9, 0.85, 0.85, 0.95, 0.95, 0.9, 1, 1.1, 1.25]
for (const p of people) {
  for (let d = p.start > LIVE ? p.start : LIVE; d <= TODAY; d = add(d, 1)) {
    if (!works(p, d) || taken.has(p.id + d)) continue
    // The last twelve months are a little better than before, except in Order Picking.
    const trend = d > add(TODAY, -365) && p.team !== TEAMS[1] ? 0.88 : 1
    const pull = (WEEKDAY_PULL[dow(d)] * WINTER[Number(d.slice(5, 7)) - 1] * p.often * trend) / WORKDAYS
    const sick = !isContractor(p, d)
    if (chance(p.team.callIns * pull)) { claim(p, d); byHand(p, d, 'call_in', { sick: sick && chance(0.28), note: chance(0.3) ? pick(['Flu', 'Child sick', 'Car trouble', 'Called at 5:40']) : null }) }
    else if (chance(1.7 * pull)) { claim(p, d); byHand(p, d, 'arrive_late', { from: '00:00:00', to: h(p, pick([1, 1, 1.5, 2])), unplanned: true }) }
    else if (chance(1.5 * pull)) { claim(p, d); byHand(p, d, 'leave_early', { from: h(p, span(p) - pick([1, 2, 3, 4])), unplanned: true, sick: sick && chance(0.3), note: 'Went home sick' }) }
    else if (chance(0.8 * pull)) { claim(p, d); request(p, d, 'pto_full_day', d) } // asked for on the day: unplanned
    else if (chance(0.002)) request(p, d, 'pto_full_day', add(d, -3), { status: 'rejected' })
  }
}

// ---- Write it ------------------------------------------------------------------------
try {
  await c.query('BEGIN')
  const kept = (await c.query('SELECT attrition_counts, attrition_over, goal_unplanned_pct, goal_attrition_pct FROM sites WHERE name = $1', [SITE])).rows[0]
  await clear()
  if (!argv.includes('--clear')) {
    const site = { id: randomUUID(), name: SITE, ...(kept ?? { attrition_counts: 'employees', attrition_over: 'last_12_months', goal_unplanned_pct: 3.5, goal_attrition_pct: 25 }) }
    await insert('sites', [site])
    await insert('teams', TEAMS.map((t) => ({ id: t.id, name: t.name, timezone: ZONE, site_id: site.id, target_headcount: t.target })))
    await insert('team_settings', TEAMS.filter((t) => t.saturday).map((t) => ({ id: randomUUID(), team_id: t.id, setting_key: 'open_weekend_days', setting_value: 'sat' })))
    await insert('supply_closed_days', [...CLOSED].map(([day, name]) => ({ site_id: site.id, day, name, created_by_name: 'Mock data', created_at: at(LIVE, 9) })))
    await insert('shifts', TEAMS.flatMap((t) => t.shifts.map((s) => ({ id: s.id, team_id: t.id, name: s[0], start_time: s.start, end_time: s.end, lunch_start: s.lunch && clock(s.lunch), lunch_end: s.lunch && clock(s.lunch + 0.5), is_active: true }))))
    // Four people nobody gave a start date, and two deactivated before last days were asked for.
    const undated = new Set(people.filter((p) => p.start < LIVE && !p.gone && !p.contractor).slice(5, 9))
    const row = (p) => ({
      id: p.id, team_id: p.team.id, first_name: p.first, last_name: p.last, upi: p.upi, shift_id: p.shift.id, is_active: !p.gone || !!p.back, is_contractor: p.contractor && !p.becameEmployee,
      start_date: undated.has(p) ? null : p.start, became_employee_on: p.becameEmployee, created_at: at(p.start > LIVE ? p.start : LIVE, 8),
    })
    await insert('employees', people.map(row))
    await insert('employees', [0, 1].map((i) => { const p = { id: randomUUID(), team: TEAMS[i], shift: TEAMS[i].shifts[0], start: LIVE, gone: LIVE }; [p.first, p.last] = newName(); return { ...row(p), upi: null, start_date: null, is_contractor: false, became_employee_on: null } }))
    await insert('employee_separations', separations.map((s) => ({ id: randomUUID(), team_id: s.p.team.id, employee_id: s.p.id, last_day: s.last_day, reason: s.reason, was_contractor: s.was_contractor, reactivated_on: s.reactivated_on, recorded_by_name: 'Mock data', created_at: at(s.last_day, 16) })))
    await insert('employee_leaves', leaves.map((l) => ({ id: randomUUID(), team_id: l.p.team.id, employee_id: l.p.id, start_date: l.start, end_date: l.end, notes: pick(NOTES), created_at: at(l.start, 8), updated_at: at(l.start, 8) })))
    await insert('pto_days', ptoDays)
    await insert('schedule_requests', requests)
    const password_hash = bcrypt.hashSync(PASSWORD, 10)
    await insert('user_profiles', [
      { key: 'manager', team: 1, full_name: 'Marlene Ibsen', is_site_manager: true },
      { key: 'supervisor', team: 1, full_name: 'Desmond Price', is_admin: true },
      { key: 'supervisor2', team: 0, full_name: 'Yolanda Fuentes', is_admin: true },
      ...['Jordan Lee', 'Morgan Price', 'Keisha Barnes', 'Tomasz Wolski', 'Renata Cruz'].map((full_name, i) => ({ key: i ? `lead${i + 1}` : 'lead', team: [1, 0, 2, 3, 4][i], full_name, is_team_lead: true })),
    ].map(({ key, team, ...u }) => ({
      id: randomUUID(), username: `lakeside.${key}`, email: `${key}@${MAIL}`, password_hash, team_id: TEAMS[team].id, is_active: true,
      is_super_admin: false, is_site_manager: false, is_admin: false, is_display_user: false, is_team_lead: false, is_supplies_coordinator: false, ...u,
    })))
    // Each supervisor runs more than one team.
    await c.query(`INSERT INTO user_teams (user_id, team_id) SELECT u.id, t.id FROM user_profiles u, teams t
      WHERE (u.email = $1 AND t.id = $2) OR (u.email = $3 AND t.id = ANY($4::uuid[]))`, [`supervisor@${MAIL}`, TEAMS[2].id, `supervisor2@${MAIL}`, [TEAMS[3].id, TEAMS[4].id]])
  }
  await c.query('COMMIT')
} catch (e) {
  await c.query('ROLLBACK')
  console.error(`Nothing was changed: ${e.message}`)
  process.exitCode = 1
}
await c.end()
if (!process.exitCode) {
  console.log(argv.includes('--clear')
    ? `Removed "${SITE}".`
    : `"${SITE}": 5 teams, ${people.length} people since ${LIVE} (${TEAMS.reduce((n, t) => n + t.here.length, 0)} now), ${separations.length} left, ${leaves.length} leaves, ${ptoDays.length} absences, ${requests.length} requests.
Site Metrics → Site → ${SITE}. Or sign in as manager@${MAIL} or supervisor@${MAIL}, password ${PASSWORD}.`)
}
