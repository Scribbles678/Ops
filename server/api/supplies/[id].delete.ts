import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import { UUID } from '../../utils/supplies'
import { logSupplyActivity } from '../../utils/supplyLog'
import { releaseFromOpenCount, syncOpenCount } from '../../utils/supplyCounts'

/**
 * Delete a supply permanently, with its history of min / max / usage / price changes.
 * The page offers Deactivate instead, which keeps both. One that has been counted or
 * ordered can't be deleted — those records are the section's history — only
 * deactivated (the database refuses it too: ON DELETE RESTRICT, migration 032). Being on
 * the count in progress without a number yet doesn't count: that line goes with it.
 */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id')
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, message: 'Supply not found' })
  const today = await teamToday({ query }, user.team_id!)

  await transaction(async (client) => {
    // Refused below → rolled back, so the line comes back with it.
    await releaseFromOpenCount(client, siteId, id)
    const used = (await client.query(
      `SELECT (SELECT count(DISTINCT count_id) FROM supply_count_lines WHERE supply_id = $1 AND site_id = $2)::int AS counts,
              (SELECT count(DISTINCT order_id) FROM supply_order_lines WHERE supply_id = $1 AND site_id = $2)::int AS orders`,
      [id, siteId]
    )).rows[0] ?? { counts: 0, orders: 0 }
    if (used.counts || used.orders) {
      const parts = [
        used.counts ? `${used.counts} count${used.counts === 1 ? '' : 's'}` : '',
        used.orders ? `${used.orders} order${used.orders === 1 ? '' : 's'}` : '',
      ].filter(Boolean).join(' and ')
      throw createError({ statusCode: 409, message: `This supply is in ${parts}, which are kept as history. Deactivate it instead.` })
    }
    const r = await client.query('DELETE FROM supplies WHERE id = $1 AND site_id = $2 RETURNING name', [id, siteId])
    if (!r.rowCount) throw createError({ statusCode: 404, message: 'Supply not found' })
    await logSupplyActivity(client, { siteId, actor: user, area: 'supply', action: 'delete', entityId: id, summary: `Deleted supply "${r.rows[0].name}"` })
    // It may have been the last one left to count.
    await syncOpenCount(client, siteId, user, today)
  })
  return { success: true }
})
