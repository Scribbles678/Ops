/** Talks to a running app and its database, both given by scripts/check.mjs. Never point these at a database you care about. */
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { Client } = require('pg')
const bcrypt = require('bcryptjs')

export const URL_ = process.env.CHECK_URL
export const DB_ = process.env.CHECK_DB
export const ready = !!URL_ && !!DB_
if (DB_ && !['localhost', '127.0.0.1'].includes(new URL(DB_).hostname)) throw new Error('CHECK_DB must be a database on this machine.')

export const db = ready ? new Client({ connectionString: DB_ }) : null
export const sql = async (text, params) => (await db.query(text, params)).rows
export const one = async (text, params) => (await sql(text, params))[0]

let caller = 0
/** Signed in as someone: `await as(email)` → call(method, path, body) → { status, body }. Each has its own address, so the rate limiter treats them as separate people. */
export async function as(email, password = 'testpass123') {
  const ip = `10.99.${Math.floor(++caller / 250)}.${caller % 250}`
  let cookie = ''
  const call = async (method, path, body) => {
    const r = await fetch(URL_ + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-real-ip': ip, cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const set = r.headers.getSetCookie()
    if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ')
    const text = await r.text()
    let json
    try { json = JSON.parse(text) } catch { json = text }
    return { status: r.status, body: json }
  }
  if (email) {
    const r = await call('POST', '/api/auth/login', { email, password })
    if (r.status !== 200) throw new Error(`${email} can't sign in: ${r.status}`)
  }
  return call
}

const ROLE = { super: 'is_super_admin', manager: 'is_site_manager', supervisor: 'is_admin', lead: 'is_team_lead', coordinator: 'is_supplies_coordinator', viewer: 'is_viewer', kiosk: 'is_display_user' }
/** A site of its own with one team and the accounts asked for; returns their emails. */
export async function makeSite(name, roles) {
  const siteId = randomUUID(), teamId = randomUUID()
  await db.query('INSERT INTO sites (id, name) VALUES ($1, $2)', [siteId, name])
  await db.query('INSERT INTO teams (id, name, site_id) VALUES ($1, $2, $3)', [teamId, `${name} team`, siteId])
  const hash = bcrypt.hashSync('testpass123', 4)
  const out = { siteId, teamId }
  for (const role of roles) {
    const email = `${role}@${name.toLowerCase().replace(/\W+/g, '')}.check`
    await db.query(
      `INSERT INTO user_profiles (username, email, password_hash, full_name, team_id, is_active, ${Object.values(ROLE).join(', ')})
       VALUES ($1, $1, $2, $3, $4, true, $5, $6, $7, $8, $9, $10, $11)`,
      [email, hash, `${name} ${role}`, teamId, ...Object.keys(ROLE).map((r) => r === role)]
    )
    out[role] = email
  }
  return out
}

/** What a View only account may open on a team: replaces its ticks there. */
export async function tick(email, teamId, pages) {
  await db.query('DELETE FROM user_view_access v USING user_profiles u WHERE u.id = v.user_id AND u.email = $1 AND v.team_id = $2', [email, teamId])
  for (const page of pages) await db.query('INSERT INTO user_view_access (user_id, team_id, page) SELECT id, $2, $3 FROM user_profiles WHERE email = $1', [email, teamId, page])
}

// ---- Every address the app has, found by its files, so a new one can't be forgotten -------------
const API = fileURLToPath(new URL('../server/api', import.meta.url))
const files = (dir, at = '') => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`, `${at}/${f.name}`) : [`${at}/${f.name}`]))
/** Ids that exist nowhere; a date where a name asks for one. */
const fill = (path) => path.replace(/\[date\]/g, '2026-09-18').replace(/\[[^\]]+\]/g, '00000000-0000-4000-8000-000000000000')
/** [{ method, path }]. A file with no method in its name is a POST here (admin/users/create, reset-password). */
export const routes = files(API).filter((f) => f.endsWith('.ts')).map((f) => {
  const [, name, method] = f.match(/^(.*?)(?:\.(get|post|put|delete|patch))?\.ts$/)
  return { method: (method ?? 'post').toUpperCase(), path: `/api${fill(name)}`.replace(/\/index$/, '') }
})
