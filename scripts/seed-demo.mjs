/**
 * One mock site full of everything, to click through the whole app with: "Lakeside DC (mock)".
 *
 *   npm run seed:demo                 the dev database (localhost:5433)
 *   npm run seed:demo -- --clear      take it away again
 *   node scripts/seed-demo.mjs [--db <url>]
 *
 * 1. seed-metrics-mock.mjs: five teams, accounts, two years of time off, leaves, hires, leavers.
 * 2. seed-supplies-mock.mjs --into: a year of counts, orders, deliveries and purchase requests.
 * 3. Here: jobs, training, a year of schedules, half a year of stand-ups, errors, notes, points,
 *    Staffing Targets, request rules, blocked dates, shift changes.
 *
 * Refuses any database that isn't on this machine, and touches nothing outside that site, which
 * it deletes and rebuilds: anything typed there by hand goes too. Rows are written the way the
 * app writes them; no rate or total is worked out here.
 */
import { createRequire } from 'node:module'
import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const argv = process.argv.slice(2)
const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')
const DB = argv.includes('--db') ? argv[argv.indexOf('--db') + 1] : 'postgresql://postgres:postgres@localhost:5433/scheduling'
const SITE = 'Lakeside DC (mock)'
const MAIL = 'lakeside.mock.example.com'
const ZONE = 'America/Chicago'
if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(new URL(DB).hostname)) {
  console.error('Refusing: this only runs against a database on this machine.'); process.exit(1)
}
const run = (script, ...args) => {
  const r = spawnSync(process.execPath, [`${ROOT}/scripts/${script}`, '--db', DB, ...args], { stdio: 'inherit' })
  if (r.status) process.exit(r.status ?? 1)
}
if (argv.includes('--clear')) { run('seed-metrics-mock.mjs', '--clear'); process.exit(0) }
run('seed-metrics-mock.mjs')
// Enough weeks for the whole of last year in the yearly reports.
run('seed-supplies-mock.mjs', '--into', SITE, '--mail', MAIL, '--weeks', '57')

const { Client } = createRequire(ROOT + '/package.json')('pg')
const c = new Client({ connectionString: DB })
await c.connect()
const rowsOf = async (sql, params = []) => (await c.query(sql, params)).rows

// Same data every run on the same day.
let seed = 20270102
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
const int = (a, b) => Math.floor(a + rnd() * (b - a + 1))
const chance = (p) => rnd() < p
const pick = (a) => a[int(0, a.length - 1)]
const weighted = (pairs) => { let r = rnd() * pairs.reduce((n, [, w]) => n + w, 0); for (const [v, w] of pairs) { r -= w; if (r <= 0) return v } return pairs[0][0] }

const DAY = 86_400_000
const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10)
const dow = (d) => new Date(d + 'T00:00:00Z').getUTCDay()
const range = (from, to) => { const out = []; for (let d = from; d <= to; d = add(d, 1)) out.push(d); return out }
const mins = (t) => (t == null ? null : Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)))
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`
/** Minutes past midnight at the site → that moment. Lateness is read off the site's clock, so summer time matters. */
const behind = new Map()
const moment = (d, m) => {
  if (!behind.has(d)) behind.set(d, 12 - Number(new Intl.DateTimeFormat('en-US', { timeZone: ZONE, hour: '2-digit', hourCycle: 'h23' }).format(new Date(d + 'T12:00:00Z'))))
  return new Date(Date.parse(d + 'T00:00:00Z') + (m + behind.get(d) * 60) * 60_000).toISOString()
}
const word = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

async function insert(table, rows) {
  if (!rows.length) return
  const cols = Object.keys(rows[0])
  for (let i = 0; i < rows.length; i += 4000) {
    await c.query(`INSERT INTO ${table} (${cols.join(',')}) SELECT ${cols.join(',')} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`, [JSON.stringify(rows.slice(i, i + 4000))])
    // The checks on each row plan for an empty table on a new database, and would crawl as it fills.
    if (!i && rows.length > 4000) await c.query(`ANALYZE ${table}`)
  }
}

// ---- What is there already ----------------------------------------------------------------
const TODAY = (await rowsOf('SELECT (now() AT TIME ZONE $1)::date::text AS d', [ZONE]))[0].d
const site = (await rowsOf('SELECT id FROM sites WHERE name = $1', [SITE]))[0].id
const teams = await rowsOf('SELECT id, name FROM teams WHERE site_id = $1 ORDER BY name', [site])
const mine = [teams.map((t) => t.id)]
const closed = new Set((await rowsOf('SELECT day::text AS d FROM supply_closed_days WHERE site_id = $1', [site])).map((r) => r.d))
const shifts = (await rowsOf('SELECT id, team_id, name, start_time::text AS a, end_time::text AS b, lunch_start::text AS la, lunch_end::text AS lb FROM shifts WHERE team_id = ANY($1) ORDER BY start_time', mine))
  .map((s) => ({ ...s, a: mins(s.a), b: mins(s.b), la: mins(s.la), lb: mins(s.lb) }))
const people = await rowsOf(
  `SELECT e.id, e.team_id, e.shift_id, e.first_name AS first, e.last_name AS last, e.is_active, COALESCE(e.start_date, e.created_at::date)::text AS start,
          s.last_day::text AS gone, s.reactivated_on::text AS back
   FROM employees e LEFT JOIN employee_separations s ON s.employee_id = e.id WHERE e.team_id = ANY($1) AND e.upi IS NOT NULL ORDER BY e.upi, e.start_date`, mine)
const absences = new Map()
for (const p of await rowsOf(`SELECT employee_id, pto_date::text AS d, pto_type AS type, start_time::text AS a, end_time::text AS b, is_protected_sick AS sick, is_unplanned AS unplanned FROM pto_days WHERE team_id = ANY($1)`, mine)) {
  absences.set(p.employee_id + p.d, p)
}
const leaves = await rowsOf(`SELECT employee_id, start_date::text AS a, COALESCE(end_date::text, '9999-12-31') AS b FROM employee_leaves WHERE team_id = ANY($1)`, mine)
const accounts = await rowsOf('SELECT id, full_name, email, team_id, is_admin, is_team_lead FROM user_profiles WHERE team_id = ANY($1)', mine)
const extra = await rowsOf('SELECT user_id, team_id FROM user_teams WHERE team_id = ANY($1)', mine)
for (const t of teams) {
  t.shifts = shifts.filter((s) => s.team_id === t.id)
  t.people = people.filter((p) => p.team_id === t.id)
  t.lead = accounts.find((a) => a.is_team_lead && a.team_id === t.id)
  t.supervisor = accounts.find((a) => a.is_admin && (a.team_id === t.id || extra.some((x) => x.user_id === a.id && x.team_id === t.id)))
  t.saturday = t.name === 'Packing & Shipping'
}

// ---- Jobs: [name, color, share of the work, errors in 100 hours, units an hour, unit] --------
const JOBS = {
  'Inbound & Receiving': [['Receiving', '#3B82F6', 4, 0.25, 22, 'pallets'], ['Unload', '#F59E0B', 3, 0.1, 18, 'pallets'], ['Putaway', '#10B981', 4, 0.4, 26, 'pallets'], ['Forklift', '#8B5CF6', 2, 0.15, 24, 'pallets'], ['Check-in desk', '#EC4899', 1, 0.3, 9, 'trucks'], ['Label & Stage', '#14B8A6', 2, 0.35, 60, 'cases']],
  'Order Picking': [['Each Pick', '#2563EB', 6, 1.15, 95, 'lines'], ['Case Pick', '#F97316', 4, 0.8, 70, 'cases'], ['Pallet Pick', '#16A34A', 2, 0.3, 20, 'pallets'], ['Replenishment', '#A855F7', 3, 0.35, 24, 'pallets'], ['Pick Audit', '#DC2626', 1, 0.2, 55, 'orders'], ['Runner', '#64748B', 1, 0, null, null]],
  'Packing & Shipping': [['Pack Station', '#0EA5E9', 6, 0.75, 38, 'orders'], ['Pack Audit', '#EF4444', 1, 0.2, 50, 'orders'], ['Kitting', '#D946EF', 2, 0.9, 30, 'kits'], ['Manifest', '#EAB308', 2, 0.5, 65, 'orders'], ['Load Trucks', '#22C55E', 3, 0.15, 20, 'pallets']],
  'Inventory Control': [['Cycle Count', '#6366F1', 4, 0.3, 45, 'bins'], ['Location Audit', '#06B6D4', 2, 0.2, 50, 'bins'], ['Slotting', '#84CC16', 1, 0.1, 15, 'bins'], ['Adjustments', '#F43F5E', 1, 0.4, 20, 'orders']],
  Returns: [['Returns Intake', '#0891B2', 3, 0.35, 18, 'orders'], ['Inspection', '#7C3AED', 3, 0.5, 12, 'items'], ['Restock', '#65A30D', 2, 0.45, 40, 'items'], ['Scrap & Disposal', '#78716C', 1, 0.1, 15, 'items']],
}
/** These two upload the error log; the others type an error in by hand now and then. */
const UPLOADS = new Set(['Order Picking', 'Packing & Shipping'])

/** In a year: past this, somebody would long have been let go. */
const MOST_POINTS = 9
const YEAR_AGO = add(TODAY, -364)
const STANDUPS = add(TODAY, -182)
const jobRows = [], training = [], schedule = [], checks = [], marks = [], errors = [], notes = [], points = [], uploads = [], logPeople = [], logJobs = [], log = [], settings = [], blocked = [], requests = [], swaps = []
const say = (t, who, when, entity_type, entity_id, p, summary) => log.push({
  id: randomUUID(), team_id: t.id, actor_id: who.id, actor_name: who.full_name, action: 'add', entity_type, entity_id, employee_id: p.id, employee_name: `${p.first} ${p.last}`, summary, created_at: when })

const QUICK = [
  ['early_to_break', 'concern', 'Left for break early.', 5], ['late_from_break', 'concern', 'Returned from break late.', 8], ['late_from_lunch', 'concern', 'Returned from lunch late.', 8], ['not_on_task', 'concern', 'Observed off task during the shift.', 6],
  ['late_start', 'concern', 'Started the shift late.', 4], ['good_work', 'positive', 'Recognised for good work.', 10], ['helped_out', 'positive', 'Volunteered to help cover work.', 9], ['good_catch', 'positive', 'Caught an issue before it went out the door.', 7],
  ['trained_peer', 'positive', 'Helped train or coach a teammate.', 6], ['stayed_late', 'positive', 'Stayed past scheduled end to finish the work.', 5], ['took_initiative', 'positive', 'Took initiative without being asked.', 5], ['strong_day', 'positive', 'Strong output and focus through the shift.', 9],
]
const WRITTEN = [
  ['coaching', 'Walked through scanning the location before the item. Did ten picks together and all were clean.'], ['coaching', 'Went over how to stack mixed pallets: heavy cases at the bottom, labels facing out.'], ['coaching', 'Talked about calling for help early when the line backs up, instead of trying to catch up alone.'],
  ['coaching', 'Reviewed the last two weeks of errors. Most were on lots that look alike. Agreed to read the last four digits out loud.'], ['positive', 'Covered two jobs on a short day without being asked. The truck left on time because of it.'], ['positive', 'New people keep asking to shadow them. Patient, and explains the why.'],
  ['positive', 'Zero errors for a full month on the busiest job.'], ['concern', 'Phone out on the floor twice today. Reminded of the rule both times.'], ['concern', 'Skipped the equipment check this morning. Went back and did it when asked.'],
  ['general', 'Asked about moving to the later shift in the spring. Told them to put it in writing.'], ['general', 'Finished forklift refresher. Card is good for three years.'], ['general', 'Interested in lead training when the next group starts.'],
]
const BY_SUPERVISOR = [
  ['concern', 'Talked in the office about attendance. They understand where they stand and what comes next.'], ['general', 'Mid-year talk: wants more hours on other jobs. Plan is two weeks of cross-training next quarter.'], ['positive', 'Recommended for the quarterly recognition.'],
  ['coaching', 'Agreed on two goals for the next 60 days: on time every day, and no repeat of the same error.'], ['general', 'Yearly review done. Meets expectations, strong with new hires.'],
]
const WRONG = [
  ['Quantity Short', ['Underpick x1', 'Underpick x2', 'Short one case', ''], 30], ['Quantity Over', ['Overpick x1', 'Overpick x3', ''], 18], ['Wrong Item', ['Picked from the bin next to it', 'Look-alike item', ''], 22],
  ['Wrong Lot', ['Lot does not match the order', ''], 14], ['Wrong Location', ['Left in staging lane 4', ''], 9], ['Damaged', ['Crushed corner', 'Box open', ''], 7],
]
const TYPED = [['wrong quantity', 3], ['wrong location', 4], ['mislabeled', 3], ['damaged', 2], ['wrong item', 2]]

const onLeave = (p, d) => leaves.some((l) => l.employee_id === p.id && l.a <= d && d <= l.b)
const here = (p, d) => d >= p.start && (!p.gone || d <= p.gone || (p.back && d >= p.back))
const open = (t, d) => !closed.has(d) && dow(d) !== 0 && (dow(d) !== 6 || t.saturday)
const days = range(YEAR_AGO, TODAY)

for (const t of teams) {
  t.jobs = JOBS[t.name].map(([name, color_code, share, wrong, rate, unit], i) => ({
    share, wrong, row: { id: randomUUID(), team_id: t.id, name, color_code, sort_order: i, is_active: true, productivity_rate: rate, unit_of_measure: unit, training_target: Math.max(2, Math.round(t.people.filter((p) => p.is_active).length * 0.3)) },
  }))
  jobRows.push(...t.jobs.map((j) => j.row))
  const team = { errors: [] }
  const standUps = new Map()
  for (const d of days) {
    if (!open(t, d) || d < STANDUPS || d === TODAY || chance(0.02)) continue // now and then nobody takes it
    for (const s of t.shifts) {
      const row = { id: randomUUID(), team_id: t.id, kind: 'shift', check_date: d, shift_id: s.id, shift_name: s.name, shift_start: clock(s.a), started_at: moment(d, s.a - int(0, 4)), started_by: t.lead.id, started_by_name: t.lead.full_name }
      checks.push(row); standUps.set(d + s.id, row)
    }
  }

  for (const p of t.people) {
    const shift = t.shifts.find((s) => s.id === p.shift_id)
    const main = weighted(t.jobs.map((j) => [j, j.share]))
    const newcomer = p.start > add(TODAY, -60)
    const others = t.jobs.filter((j) => j !== main).sort(() => rnd() - 0.5).slice(0, newcomer ? int(0, 1) : int(1, 4))
    const knows = [main, ...others]
    training.push(...knows.map((j) => ({ id: randomUUID(), employee_id: p.id, job_function_id: j.row.id, team_id: t.id, created_at: moment(p.start > YEAR_AGO ? p.start : YEAR_AGO, 540) })))
    const careless = weighted([[0.25, 25], [0.8, 45], [1.6, 22], [3, 8]])
    const tardy = weighted([[0.005, 45], [0.02, 38], [0.06, 12], [0.11, 5]])
    const praised = weighted([[0.25, 20], [0.55, 50], [0.85, 30]])

    for (const d of days) {
      if (!open(t, d) || !here(p, d) || onLeave(p, d)) continue
      const off = absences.get(p.id + d)
      const allDay = off && ['full_day', 'call_in'].includes(off.type)
      const supervisorAt = moment(d, shift.a + int(70, 300))

      // The stand-up.
      const check = standUps.get(d + shift.id)
      if (check && off?.type !== 'full_day') {
        const mark = { id: randomUUID(), check_id: check.id, employee_id: p.id, team_id: t.id, not_here_at: null, here_at: null, marked_by: t.lead.id, marked_by_name: t.lead.full_name }
        const due = off?.type === 'arrive_late' ? Math.max(shift.a, mins(off.b)) : shift.a
        if (off?.type === 'call_in') mark.not_here_at = moment(d, shift.a + int(1, 4))
        else if (due > shift.a) { mark.not_here_at = moment(d, shift.a + 2); mark.here_at = moment(d, due - int(0, 6)) }
        else if (chance(tardy)) {
          const late = chance(0.35) ? int(1, 5) : int(6, 48)
          mark.not_here_at = moment(d, shift.a); mark.here_at = moment(d, shift.a + late)
          if (late > 5 && chance(d > add(TODAY, -14) ? 0.3 : 0.8)) givePoint(t, p, d, 0.5, `${late} minutes late`, supervisorAt)
        } else mark.here_at = moment(d, shift.a + int(-5, 3))
        marks.push(mark)
      }
      if (off?.type === 'call_in' && !off.sick && chance(d > add(TODAY, -14) ? 0.35 : 0.75)) givePoint(t, p, d, 1, pick(['Called in', 'Called in', 'Called in before the shift', null]), supervisorAt)

      // What they worked on: the morning, and after lunch now and then something else.
      if (!allDay) {
        const today = chance(0.72) ? main : pick(knows)
        const halves = shift.la == null ? [[shift.a, shift.b, today]] : [[shift.a, shift.la, today], [shift.lb, shift.b, chance(0.68) ? today : pick(knows)]]
        for (const [a, b, job] of halves) {
          for (const [x, y] of around([a, b], off)) {
            if (y - x < 15) continue
            schedule.push({ id: randomUUID(), employee_id: p.id, job_function_id: job.row.id, shift_id: shift.id, schedule_date: d, start_time: clock(x), end_time: clock(y), team_id: t.id })
            const hours = (y - x) / 60, fresh = d < add(p.start, 75) ? 1.8 : 1
            if (d < TODAY && chance((job.wrong / 100) * hours * careless * fresh * (UPLOADS.has(t.name) ? 1 : 0.5))) team.errors.push({ p, d, job, at: supervisorAt })
          }
        }
        // Notes, mostly the quick ones.
        if (chance(0.03)) {
          const good = chance(praised)
          const [tag, category, body] = weighted(QUICK.filter((x) => (x[1] === 'positive') === good).map((x) => [x, x[3]]))
          addNote(t, p, d, { tag, category, body }, t.lead, moment(d, shift.a + int(60, 400)))
        } else if (chance(0.006)) { const [category, body] = pick(WRITTEN); addNote(t, p, d, { tag: null, category, body }, t.lead, moment(d, shift.a + int(60, 400))) }
        else if (chance(0.0035)) { const [category, body] = pick(BY_SUPERVISOR); addNote(t, p, d, { tag: null, category, body }, t.supervisor, supervisorAt) }
      }
    }
  }

  // ---- Errors: the log uploaded every month and last week, or typed one by one ----
  if (UPLOADS.has(t.name)) {
    const ends = days.filter((d) => dow(d) === 5 && add(d, 7).slice(0, 7) !== d.slice(0, 7)).concat(days.filter((d) => dow(d) === 5 && d < TODAY).at(-1))
    let from = YEAR_AGO
    for (const to of [...new Set(ends)].sort()) {
      const found = team.errors.filter((e) => e.d >= from && e.d <= to)
      const up = { id: randomUUID(), team_id: t.id, covers: `{[${from},${to}]}`, added: found.length, removed: 0, uploaded_at: moment(add(to, 3) < TODAY ? add(to, 3) : to, 600), uploaded_by: t.supervisor.id, uploaded_by_name: t.supervisor.full_name }
      uploads.push(up)
      for (const e of found) {
        const [type, comments] = weighted(WRONG.map((w) => [w, w[2]]))
        const r = { employeeId: e.p.id, date: e.d, type, operation: e.job.row.name, delivery: String(8040000000 + int(1000, 999999)), comment: pick(comments) }
        errors.push({
          id: randomUUID(), employee_id: e.p.id, job_function_id: e.job.row.id, error_date: e.d, error_count: 1, error_type: type, notes: r.comment || null, team_id: t.id, created_by: t.supervisor.id, created_at: up.uploaded_at,
          upload_id: up.id, log_operation: r.operation, delivery_number: r.delivery, log_key: createHash('sha256').update(JSON.stringify(Object.values(r)).toLowerCase()).digest('hex'), // as planUpload does (server/utils/errorLog.ts)
        })
      }
      from = add(to, 1)
    }
    const last = uploads.at(-1).id, names = new Set()
    for (const p of t.people) {
      const base = (p.last.replace(/[^a-z]/gi, '').slice(0, 5) + p.first.slice(0, 2)).toLowerCase()
      let username = base; for (let i = 2; names.has(username); i++) username = base + i
      names.add(username)
      logPeople.push({ team_id: t.id, username, employee_id: p.id, upload_id: last })
    }
    logJobs.push(...t.jobs.map((j) => ({ team_id: t.id, operation: j.row.name.toLowerCase(), job_function_id: j.row.id, upload_id: last })))
  } else {
    for (const e of team.errors) {
      const id = randomUUID(), type = weighted(TYPED)
      errors.push({ id, employee_id: e.p.id, job_function_id: e.job.row.id, error_date: e.d, error_count: chance(0.12) ? 2 : 1, error_type: type, notes: chance(0.4) ? pick(['Found at audit', 'Caught before it left', 'Customer called about it']) : null, team_id: t.id, created_by: t.lead.id, created_at: e.at, upload_id: null, log_operation: null, delivery_number: null, log_key: null })
      say(t, t.lead, e.at, 'performance_error', id, e.p, `Logged 1 error on ${word(e.d)} (${e.job.row.name}), ${type} for ${e.p.first} ${e.p.last}`)
    }
  }

  // ---- Request rules and days nobody can ask for ----
  const now = t.people.filter((p) => p.is_active)
  const cap = Math.max(16, Math.ceil((now.length * 0.12 * 8) / 8) * 8)
  const byDay = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((k) => [k, k === 'mon' || k === 'fri' ? cap - 8 : cap]))
  for (const [setting_key, setting_value] of Object.entries({
    max_pto_hours_per_day: String(cap), max_pto_hours_by_dow: JSON.stringify(byDay), max_shift_swaps_per_day: '3', max_shift_change_per_employee_per_week: '1', max_leave_on_time_per_employee_per_week: '5', min_business_days_notice: '1',
  })) settings.push({ id: randomUUID(), team_id: t.id, setting_key, setting_value })
  const workday = (d, step = 1) => { while (!open(t, d) || dow(d) === 6) d = add(d, step); return d }
  const monthEnd = (d) => workday(add(add(d.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1), -1)
  const reasons = {
    'Inbound & Receiving': [[26, 'Container week']], 'Order Picking': [[12, 'New system goes live'], [13, 'New system goes live']], 'Packing & Shipping': [[24, 'Large export order']],
    'Inventory Control': [[19, 'Yearly inventory count'], [20, 'Yearly inventory count'], [21, 'Yearly inventory count']], Returns: [[33, 'Supplier audit']],
  }[t.name]
  const dates = new Map([-62, -31, 0, 31].map((n) => [monthEnd(add(TODAY, n)), 'Month end']))
  for (const [n, reason] of reasons) dates.set(workday(add(TODAY, n)), reason)
  blocked.push(...[...dates].map(([blocked_date, reason]) => ({ id: randomUUID(), team_id: t.id, blocked_date, reason })))

  // ---- Shift changes, leaving on time, and requests that were refused ----
  const ask = (p, d, request_type, asked, more = {}) => requests.push({
    id: randomUUID(), employee_id: p.id, team_id: t.id, request_type, status: 'approved', request_date: d, start_time: null, end_time: null, original_shift_id: null, requested_shift_id: null, rejection_reason: null, created_swap_id: null,
    notes: null, created_at: moment(asked, int(420, 900)), ...more })
  const workingThen = (d) => now.filter((p) => here(p, d) && !onLeave(p, d) && !absences.has(p.id + d))
  const before = (d) => { const a = add(d, -int(3, 12)); return a > TODAY ? add(TODAY, -int(0, 4)) : a }
  for (const d of range(add(TODAY, -120), add(TODAY, 45))) {
    if (!open(t, d)) continue
    const can = workingThen(d)
    if (can.length < 4) continue
    if (d > TODAY && t.shifts.length > 1 && chance(0.3)) {
      const p = pick(can), from = p.shift_id, to = t.shifts.find((s) => s.id !== from).id, id = randomUUID(), why = pick(['School pickup', 'Class in the evening', 'Covering for a teammate', null])
      swaps.push({ id, employee_id: p.id, swap_date: d, original_shift_id: from, swapped_shift_id: to, notes: why, team_id: t.id })
      ask(p, d, 'shift_swap', before(d), { original_shift_id: from, requested_shift_id: to, created_swap_id: id, notes: why })
    }
    if (chance(0.22)) ask(pick(can), d, 'leave_on_time', before(d))
    if (chance(0.06)) ask(pick(can), d, 'pto_full_day', before(d), { status: 'rejected', rejection_reason: dates.has(d) ? `Requests not allowed on this date: ${dates.get(d)}` : 'Daily time-off limit reached' })
  }
}

/** [from, to] less the part of the day they were off. */
function around([a, b], off) {
  if (!off) return [[a, b]]
  const gone = { leave_early: [mins(off.a), 1440], arrive_late: [0, mins(off.b)], partial: [mins(off.a), mins(off.b)] }[off.type]
  return gone ? [[a, Math.min(b, gone[0])], [Math.max(a, gone[1]), b]].filter(([x, y]) => y > x) : [[a, b]]
}
function givePoint(t, p, d, value, note, when) {
  if ((p.points ?? 0) + value > MOST_POINTS) return
  p.points = (p.points ?? 0) + value
  const id = randomUUID()
  points.push({ id, employee_id: p.id, point_date: d, points: value, notes: note, team_id: t.id, created_by: t.supervisor.id, created_at: when, updated_at: when })
  say(t, t.supervisor, when, 'attendance_point', id, p, `Gave ${p.first} ${p.last} ${value === 1 ? 'a full point' : 'a half point'} for ${word(d)}${note ? `: ${note}` : ''}`)
}
function addNote(t, p, d, note, who, when) {
  const id = randomUUID()
  notes.push({ id, employee_id: p.id, note_date: d, ...note, team_id: t.id, created_by: who.id, created_at: when, updated_at: when, written_by_supervisor: who === t.supervisor })
  say(t, who, when, 'performance_note', id, p, `Added a ${note.category} note dated ${word(d)}: "${note.body}" for ${p.first} ${p.last}`)
}

// ---- Write it, all or nothing ---------------------------------------------------------------
const t0 = Date.now()
try {
  await c.query('BEGIN')
  await insert('job_functions', jobRows)
  await insert('employee_training', training)
  await insert('schedule_assignments', schedule)
  // Staffing Targets: what the last month's schedules usually had on each job at that hour, so Create Schedule can build.
  await c.query(`INSERT INTO staffing_targets (job_function_id, hour_start, headcount, team_id)
    SELECT job_function_id, make_time(h, 0, 0), floor(avg(n)), team_id
    FROM (SELECT a.team_id, a.job_function_id, h, a.schedule_date, count(DISTINCT a.employee_id) AS n
          FROM schedule_assignments a, generate_series(0, 23) h
          WHERE a.team_id = ANY($1) AND a.schedule_date > $2::date - 30 AND a.schedule_date < $2::date
            AND a.start_time <= make_time(h, 30, 0) AND a.end_time > make_time(h, 30, 0)
          GROUP BY 1, 2, 3, 4) days
    GROUP BY 1, 2, 4 HAVING floor(avg(n)) >= 1`, [teams.map((t) => t.id), TODAY])
  await insert('attendance_checks', checks)
  await insert('attendance_marks', marks)
  await insert('error_uploads', uploads.map((u) => ({ ...u, removed_rows: [] })))
  await insert('performance_errors', errors)
  await insert('error_log_people', logPeople)
  await insert('error_log_jobs', logJobs)
  await insert('performance_notes', notes)
  await insert('attendance_points', points)
  await insert('team_settings', settings)
  await insert('team_blocked_dates', blocked)
  await insert('shift_swaps', swaps)
  await insert('schedule_requests', requests)
  await insert('audit_log', log)
  await c.query('COMMIT')
  await c.query('ANALYZE')
} catch (e) {
  await c.query('ROLLBACK')
  console.error(`The jobs, schedules and notes were not added: ${e.message}`)
  process.exitCode = 1
}
await c.end()
if (!process.exitCode) {
  console.log(`Also in ${((Date.now() - t0) / 1000).toFixed(0)}s: ${jobRows.length} jobs, ${schedule.length} assignments since ${YEAR_AGO}, ${checks.length} stand-ups, ${errors.length} errors, ${notes.length} notes, ${points.length} points, ${swaps.length} shift changes, ${blocked.length} blocked days.
Sign in with password testpass123: manager@, supervisor@, supervisor2@, lead@ … lead5@, supplies@ or viewer@${MAIL}`)
}
