import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { UUID } from '../../utils/supplies'
import { logSupplyActivity } from '../../utils/supplyLog'

/**
 * Delete a vendor — only one with no supplies. One that has supplies is deactivated
 * instead (PUT is_active: false), or its supplies moved to another vendor first. The
 * database refuses it too (supplies_vendor_id_same_site, ON DELETE RESTRICT).
 */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id')
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, message: 'Vendor not found' })

  const held = await query<{ n: number }>(
    'SELECT count(*)::int AS n FROM supplies WHERE vendor_id = $1 AND site_id = $2',
    [id, siteId]
  )
  const n = held.rows[0]?.n ?? 0
  if (n) {
    throw createError({
      statusCode: 409,
      message: `This vendor still has ${n === 1 ? 'a supply' : `${n} supplies`}. Move ${n === 1 ? 'it' : 'them'} to another vendor first, or deactivate the vendor instead.`,
    })
  }

  // Orders are history too (migration 032): a vendor that was ordered from is kept.
  const orders = (await query<{ n: number }>(
    'SELECT count(*)::int AS n FROM supply_orders WHERE vendor_id = $1 AND site_id = $2', [id, siteId]
  )).rows[0]?.n ?? 0
  if (orders) {
    throw createError({ statusCode: 409, message: `This vendor has ${orders} order${orders === 1 ? '' : 's'} on record, which are kept as history. Deactivate it instead.` })
  }

  await transaction(async (client) => {
    const r = await client.query('DELETE FROM supply_vendors WHERE id = $1 AND site_id = $2 RETURNING name', [id, siteId])
    if (!r.rowCount) throw createError({ statusCode: 404, message: 'Vendor not found' })
    await logSupplyActivity(client, { siteId, actor: user, area: 'vendor', action: 'delete', entityId: id, summary: `Deleted vendor ${r.rows[0].name}` })
  })
  return { success: true }
})
