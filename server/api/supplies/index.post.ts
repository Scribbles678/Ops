import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { teamToday } from '../../utils/teamTime'
import {
  readSupplyFields, assertMinMax, settlePackaging, assertVendorAtSite, assertSupplyNameFree, listSupplies, type SupplyFields,
} from '../../utils/supplies'
import { checkSupplyOptions } from '../../utils/supplyOptions'
import { logSupplyActivity, supplyAddedText } from '../../utils/supplyLog'
import { syncOpenCount } from '../../utils/supplyCounts'

/** Add a supply to the site (Supplies → Supplies → Add supply); a count in progress gets a line for it. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const f = readSupplyFields(await readBody(event), true) as SupplyFields
  assertMinMax(f.min_qty, f.max_qty)
  f.order_unit ??= 'uom'
  const today = await teamToday({ query }, user.team_id!)

  return transaction(async (client) => {
    await assertVendorAtSite(client, siteId, f.vendor_id)
    await assertSupplyNameFree(client, siteId, f.name)
    Object.assign(f, await checkSupplyOptions(client, siteId, f))
    Object.assign(f, settlePackaging({ uom: f.uom, order_unit: f.order_unit, order_unit_size: f.order_unit_size ?? null }))
    const r = await client.query<{ id: string }>(
      `INSERT INTO supplies
         (site_id, vendor_id, name, description, vendor_part_number, sap_part_number, category, uom,
          min_qty, max_qty, daily_usage, moq, case_pack, pallet_cases, order_unit, order_unit_size, price, created_by, own_min_max)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
       RETURNING id`,
      [siteId, f.vendor_id, f.name, f.description ?? null, f.vendor_part_number ?? null, f.sap_part_number ?? null,
        f.category ?? null, f.uom, f.min_qty, f.max_qty, f.daily_usage ?? null, f.moq ?? null, f.case_pack ?? null,
        f.pallet_cases ?? null, f.order_unit, f.order_unit_size, f.price ?? null, user.id, f.own_min_max ?? false]
    )
    const saved = (await listSupplies(client, siteId, r.rows[0]!.id))[0]
    await logSupplyActivity(client, { siteId, actor: user, area: 'supply', action: 'add', entityId: saved.id, summary: supplyAddedText(saved) })
    await syncOpenCount(client, siteId, user, today)
    return saved
  })
})
