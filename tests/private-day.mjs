/** A day with something private on every row, to prove who isn't sent it. Used by access.test.mjs. */
import { db, one } from './helpers.mjs'

export const DAY = '2026-09-18'
export const UPI = '7712309846'
/** The UPI, three notes, a start date and the last day of a leave. */
export const PRIVATE = [UPI, 'migraine-note', 'swap-note', 'surgery-note', '2019-04-01', '2026-10-30']

const add = async (table, row) => {
  const marks = Object.keys(row).map((_, i) => `$${i + 1}`)
  return (await one(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${marks.join(', ')}) RETURNING id`, Object.values(row))).id
}

/** `who` works 7 to 10 and is off 10 to 12 on a swapped shift; `sick` called in; `away` is on leave. */
export async function aPrivateDay(teamId) {
  const team_id = teamId
  const shift = await add('shifts', { name: 'Day', start_time: '07:00', end_time: '15:30', team_id })
  const late = await add('shifts', { name: 'Late', start_time: '09:00', end_time: '17:30', team_id })
  const job = await add('job_functions', { name: 'Pick', team_id })
  const person = (last_name, more = {}) => add('employees', { first_name: 'Pat', last_name, shift_id: shift, team_id, is_active: true, ...more })
  const who = await person('Secretkeeper', { upi: UPI, start_date: PRIVATE[4], is_contractor: true })
  const away = await person('Awaylong')
  const sick = await person('Calledin')
  await one('INSERT INTO employee_training (employee_id, job_function_id, team_id) VALUES ($1, $2, $3) RETURNING 1', [who, job, teamId])
  await add('schedule_assignments', { employee_id: who, job_function_id: job, shift_id: shift, schedule_date: DAY, start_time: '07:00', end_time: '10:00', assignment_order: 1, team_id })
  await add('pto_days', { employee_id: who, pto_date: DAY, pto_type: 'partial', start_time: '10:00', end_time: '12:00', notes: PRIVATE[1], is_protected_sick: true, team_id })
  await add('pto_days', { employee_id: sick, pto_date: DAY, pto_type: 'call_in', notes: PRIVATE[1], team_id })
  await add('employee_leaves', { employee_id: away, start_date: DAY, end_date: PRIVATE[5], notes: PRIVATE[3], team_id })
  // The app refuses a swap in the past; it's the reading of one that's tested here.
  await db.query('ALTER TABLE shift_swaps DISABLE TRIGGER USER')
  await add('shift_swaps', { employee_id: who, swap_date: DAY, original_shift_id: shift, swapped_shift_id: late, notes: PRIVATE[2], team_id })
  await db.query('ALTER TABLE shift_swaps ENABLE TRIGGER USER')
  return { who, away, sick, shift, late, job }
}

/** What the wall board reads for a day. */
export const DAY_READS = ['/api/employees', '/api/employees?active=true', `/api/schedule/${DAY}`, `/api/pto/${DAY}`, `/api/shift-swaps/${DAY}`]
