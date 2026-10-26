import { transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { readVendorFields, assertVendorNameFree, listVendors, type VendorFields } from '../../utils/supplies'
import { logSupplyActivity } from '../../utils/supplyLog'
import { checkVendorOptions } from '../../utils/supplyOptions'

/** Add a vendor to the site (Supplies → Vendors). */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const f = readVendorFields(await readBody(event), true) as VendorFields

  return transaction(async (client) => {
    await assertVendorNameFree(client, siteId, f.name)
    Object.assign(f, await checkVendorOptions(client, siteId, f))
    const r = await client.query<{ id: string }>(
      `INSERT INTO supply_vendors
         (site_id, name, lead_time_days, contact_name, contact_phone, contact_email, website, account_number, notes, order_method, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id`,
      [siteId, f.name, f.lead_time_days ?? null, f.contact_name ?? null, f.contact_phone ?? null,
        f.contact_email ?? null, f.website ?? null, f.account_number ?? null, f.notes ?? null, f.order_method ?? null, user.id]
    )
    const id = r.rows[0]!.id
    const extras = [
      f.lead_time_days != null ? `lead time ${f.lead_time_days} day${f.lead_time_days === 1 ? '' : 's'}` : '',
      f.order_method ? `ordered by ${f.order_method}` : '',
    ].filter(Boolean)
    await logSupplyActivity(client, {
      siteId, actor: user, area: 'vendor', action: 'add', entityId: id,
      summary: `Added vendor ${f.name}${extras.length ? ` (${extras.join(', ')})` : ''}`,
    })
    return (await listVendors(client, siteId, id))[0]
  })
})
