import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import {
  readSupplyFields, assertMinMax, settlePackaging, assertVendorAtSite, assertSupplyNameFree, listSupplies, logSupplyChanges, UUID,
} from '../../utils/supplies'
import { checkSupplyOptions } from '../../utils/supplyOptions'
import { logSupplyActivity, supplyEditedText } from '../../utils/supplyLog'
import { syncOpenCount } from '../../utils/supplyCounts'

/**
 * Change a supply — only the fields sent (an inline min / max / usage box sends one;
 * the edit window sends all). `is_active: false` deactivates it. Every change to min,
 * max, daily usage, price or active is recorded in supply_changes, and every change at
 * all in the Supplies change log, in the same transaction. Deactivating or reactivating
 * also takes it off or puts it on the count in progress (syncOpenCount).
 */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id')
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, message: 'Supply not found' })

  const fields = readSupplyFields(await readBody(event), false)
  const keys = Object.keys(fields) as (keyof typeof fields)[]
  if (!keys.length) throw createError({ statusCode: 400, message: 'Nothing to change.' })
  const today = 'is_active' in fields ? await teamToday({ query }, user.team_id!) : ''

  return transaction(async (client) => {
    // The count in progress first, then the supply: the order a count save locks them in.
    if ('is_active' in fields) await client.query('SELECT 1 FROM supply_counts WHERE site_id = $1 AND finished_at IS NULL FOR UPDATE', [siteId])
    // Locked, so two quick edits of the same supply record their changes in order.
    await client.query('SELECT 1 FROM supplies WHERE id = $1 AND site_id = $2 FOR UPDATE', [id, siteId])
    const before = (await listSupplies(client, siteId, id))[0]
    if (!before) throw createError({ statusCode: 404, message: 'Supply not found' })

    assertMinMax(fields.min_qty ?? before.min_qty, fields.max_qty ?? before.max_qty)
    if (fields.vendor_id && fields.vendor_id !== before.vendor_id) await assertVendorAtSite(client, siteId, fields.vendor_id)
    if (fields.name) await assertSupplyNameFree(client, siteId, fields.name, id)
    Object.assign(fields, await checkSupplyOptions(client, siteId, fields))
    // Every count, order and level on record is a bare number in the old unit.
    if (fields.uom && fields.uom.toLowerCase() !== before.uom.toLowerCase()) {
      const used = (await client.query(
        `SELECT EXISTS (SELECT 1 FROM supply_count_lines WHERE supply_id = $1 AND counted_qty IS NOT NULL)
             OR EXISTS (SELECT 1 FROM supply_order_lines WHERE supply_id = $1) AS used`, [id]
      )).rows[0].used
      if (used) {
        throw createError({
          statusCode: 409,
          message: `${before.name} has been counted or ordered by the ${before.uom}, so its unit can't change: every past number would read as ${fields.uom}. Add a new supply counted by the ${fields.uom} and deactivate this one.`,
        })
      }
    }
    // The selling unit is settled on the merged row (a new UofM can make it the UofM itself).
    if ('order_unit' in fields || 'order_unit_size' in fields || 'uom' in fields) {
      const settled = settlePackaging({
        uom: fields.uom ?? before.uom,
        order_unit: fields.order_unit ?? before.order_unit,
        order_unit_size: 'order_unit_size' in fields ? fields.order_unit_size ?? null : before.order_unit_size,
      })
      for (const k of ['order_unit', 'order_unit_size'] as const) {
        if (k in fields || settled[k] !== before[k]) (fields as Record<string, unknown>)[k] = settled[k]
      }
      keys.splice(0, keys.length, ...(Object.keys(fields) as typeof keys))
    }

    // Column names come from readSupplyFields' fixed list, never from the request.
    const sets = keys.map((k, i) => `${k} = $${i + 3}`).join(', ')
    await client.query(
      `UPDATE supplies SET ${sets}, updated_at = NOW() WHERE id = $1 AND site_id = $2`,
      [id, siteId, ...keys.map((k) => fields[k])]
    )
    await logSupplyChanges(client, siteId, id, user, before, fields)
    const after = (await listSupplies(client, siteId, id))[0]
    const summary = supplyEditedText(before, fields, { from: before.vendor_name, to: after.vendor_name })
    if (summary) await logSupplyActivity(client, { siteId, actor: user, area: 'supply', action: 'edit', entityId: id, summary })
    if (today && after.is_active !== before.is_active) await syncOpenCount(client, siteId, user, today)
    return after
  })
})
