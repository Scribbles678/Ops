import { query } from '../../utils/db'
import { requireSuperAdmin } from '../../utils/authorize'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Delete a site — only one with no teams in it and no supplies data. Its teams would
 * lose their supplies along with it, so they are moved (or taken out of the site)
 * first. The database refuses it too (teams_site_id_fkey and every supplies table's
 * site_id are ON DELETE RESTRICT, migrations 029 and 031).
 */
export default defineEventHandler(async (event) => {
  requireSuperAdmin(event)
  const id = getRouterParam(event, 'id')
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, message: 'Site not found' })

  const teams = await query<{ name: string }>('SELECT name FROM teams WHERE site_id = $1 ORDER BY name', [id])
  if (teams.rows.length) {
    const names = teams.rows.map((t) => t.name).join(', ')
    throw createError({
      statusCode: 409,
      message: `This site still has ${teams.rows.length === 1 ? 'a team' : `${teams.rows.length} teams`}: ${names}. Move them to another site, or set them to "No site", first.`,
    })
  }

  // Its vendors and supplies have nowhere else to go; a site that has them is kept.
  const held = await query<{ vendors: number; supplies: number }>(
    `SELECT (SELECT count(*) FROM supply_vendors WHERE site_id = $1)::int AS vendors,
            (SELECT count(*) FROM supplies WHERE site_id = $1)::int AS supplies`,
    [id]
  )
  const { vendors = 0, supplies = 0 } = held.rows[0] ?? {}
  if (vendors || supplies) {
    throw createError({
      statusCode: 409,
      message: `This site still has ${supplies} suppl${supplies === 1 ? 'y' : 'ies'} and ${vendors} vendor${vendors === 1 ? '' : 's'}. Deleting a site would erase them, so it is kept.`,
    })
  }

  const result = await query('DELETE FROM sites WHERE id = $1', [id])
  if (!result.rowCount) throw createError({ statusCode: 404, message: 'Site not found' })
  return { success: true }
})
