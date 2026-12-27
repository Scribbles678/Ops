import { transaction } from '../../utils/db'
import { requireSuperAdmin, getWriteSiteId } from '../../utils/authorize'
import { isUuid } from '../../utils/leave'
import { ATTRITION_COUNTS, ATTRITION_OVER } from '../../../utils/separations'

/** Highest goal accepted: unplanned absence is a share of hours; attrition a share of people, who can turn over more than once. */
const MAX_UNPLANNED_GOAL = 100
const MAX_ATTRITION_GOAL = 1000
const MAX_TARGET_HEADCOUNT = 100000

/**
 * Site Metrics settings for one site (migrations 038, 048): who counts toward attrition,
 * what its rate covers, the two goals, and each team's target headcount. Super Admins only. Saved together, all
 * or nothing, like Request rules.
 *
 * Body: { site_id?, attrition_counts, attrition_over, goal_unplanned_pct, goal_attrition_pct,
 *         targets: [{ team_id, target_headcount }] }  — a blank goal or target is none.
 * site_id: the site the page is showing (any site); without it, the session team's.
 */
export default defineEventHandler(async (event) => {
  const user = requireSuperAdmin(event)
  const body = await readBody(event)
  if (body?.site_id != null && !isUuid(body.site_id)) {
    throw createError({ statusCode: 400, message: "That site isn't one this app knows." })
  }
  const siteId: string = body?.site_id ?? getWriteSiteId(user)

  if (!(ATTRITION_COUNTS as readonly unknown[]).includes(body?.attrition_counts)) {
    throw createError({ statusCode: 400, message: 'Who counts toward attrition: employees, contractors or both.' })
  }
  if (!ATTRITION_OVER.some((o) => o.key === body?.attrition_over)) {
    throw createError({ statusCode: 400, message: 'Attrition rate over: the last 12 months or the year to date.' })
  }
  const goal = (raw: unknown, max: number, label: string): number | null => {
    if (raw == null || String(raw).trim() === '') return null
    const s = String(raw).trim()
    const n = Number(s)
    if (!/^\d+(\.\d{1,2})?$/.test(s) || n > max) {
      throw createError({ statusCode: 400, message: `${label}: enter a number from 0 to ${max}, or leave it blank for no goal.` })
    }
    return n
  }
  const goalUnplanned = goal(body.goal_unplanned_pct, MAX_UNPLANNED_GOAL, 'Unplanned absence goal')
  const goalAttrition = goal(body.goal_attrition_pct, MAX_ATTRITION_GOAL, 'Attrition goal')

  const targets: { team_id: string; target: number | null }[] = []
  for (const t of Array.isArray(body.targets) ? body.targets : []) {
    const raw = t?.target_headcount
    const blank = raw == null || String(raw).trim() === ''
    const s = String(raw ?? '').trim()
    if (!blank && (!/^\d+$/.test(s) || Number(s) > MAX_TARGET_HEADCOUNT)) {
      throw createError({ statusCode: 400, message: 'Target headcount: a whole number, or blank for no target.' })
    }
    targets.push({ team_id: String(t?.team_id ?? ''), target: blank ? null : Number(s) })
  }

  await transaction(async (client) => {
    const saved = await client.query(
      'UPDATE sites SET attrition_counts = $2, goal_unplanned_pct = $3, goal_attrition_pct = $4, attrition_over = $5, updated_at = NOW() WHERE id = $1',
      [siteId, body.attrition_counts, goalUnplanned, goalAttrition, body.attrition_over]
    )
    if (!saved.rowCount) throw createError({ statusCode: 404, message: 'Site not found' })
    for (const t of targets) {
      // Only a team at this site; anything else is a 404, never another site's team.
      const r = await client.query(
        'UPDATE teams SET target_headcount = $3 WHERE id::text = $1 AND site_id = $2 RETURNING id',
        [t.team_id, siteId, t.target]
      )
      if (!r.rows.length) throw createError({ statusCode: 404, message: 'Team not found at this site' })
    }
  })
  return { ok: true }
})
