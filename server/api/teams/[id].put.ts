import { query } from '../../utils/db'
import { requireSuperAdmin } from '../../utils/authorize'
import { isValidTimeZone } from '../../utils/teamTime'
import { checkTeamName } from '../../utils/teamName'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Rename a team, change its time zone, or put it in a site (Settings → Teams). Sends
 * only what changes. `site_id: null` takes the team out of its site, so a missing key
 * and a null mean different things here — hence `setSite`.
 */
export default defineEventHandler(async (event) => {
  requireSuperAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, message: 'Team not found' })
  const body = await readBody(event)
  const { timezone } = body ?? {}
  const name = body?.name === undefined ? null : await checkTeamName(body.name, id)

  if (timezone != null && !isValidTimeZone(timezone)) {
    throw createError({ statusCode: 400, message: `Unknown time zone: ${timezone}` })
  }

  // The site (migration 029) decides which supplies the team's people see; nothing
  // else moves with it.
  const setSite = body != null && 'site_id' in body
  const siteId = setSite ? body.site_id : null
  if (setSite && siteId !== null) {
    if (typeof siteId !== 'string' || !UUID.test(siteId)) throw createError({ statusCode: 400, message: 'site_id must be a site id or null' })
    const site = await query('SELECT id FROM sites WHERE id = $1', [siteId])
    if (!site.rows.length) throw createError({ statusCode: 400, message: 'That site no longer exists' })
  }

  const result = await query(
    `UPDATE teams SET name = COALESCE($1, name), timezone = COALESCE($2, timezone),
                      site_id = CASE WHEN $4 THEN $5::uuid ELSE site_id END, updated_at = NOW()
     WHERE id = $3 RETURNING *`,
    [name, timezone ?? null, id, setSite, siteId]
  )
  if (result.rows.length === 0) {
    throw createError({ statusCode: 404, message: 'Team not found' })
  }
  return result.rows[0]
})
