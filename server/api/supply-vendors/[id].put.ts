import { transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { readVendorFields, assertVendorNameFree, listVendors, UUID } from '../../utils/supplies'
import { logSupplyActivity, vendorEditedText } from '../../utils/supplyLog'
import { checkVendorOptions } from '../../utils/supplyOptions'

/** Change a vendor — only the fields sent; `is_active: false` deactivates it. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id')
  if (!id || !UUID.test(id)) throw createError({ statusCode: 404, message: 'Vendor not found' })

  const fields = readVendorFields(await readBody(event), false)
  const keys = Object.keys(fields) as (keyof typeof fields)[]
  if (!keys.length) throw createError({ statusCode: 400, message: 'Nothing to change.' })

  return transaction(async (client) => {
    const before = (await client.query('SELECT * FROM supply_vendors WHERE id = $1 AND site_id = $2 FOR UPDATE', [id, siteId])).rows[0]
    if (!before) throw createError({ statusCode: 404, message: 'Vendor not found' })
    if (fields.name) await assertVendorNameFree(client, siteId, fields.name, id)
    Object.assign(fields, await checkVendorOptions(client, siteId, fields))

    // Column names come from readVendorFields' fixed list, never from the request.
    const sets = keys.map((k, i) => `${k} = $${i + 3}`).join(', ')
    await client.query(
      `UPDATE supply_vendors SET ${sets}, updated_at = NOW() WHERE id = $1 AND site_id = $2`,
      [id, siteId, ...keys.map((k) => fields[k])]
    )
    const summary = vendorEditedText(before, fields)
    if (summary) await logSupplyActivity(client, { siteId, actor: user, area: 'vendor', action: 'edit', entityId: id, summary })
    return (await listVendors(client, siteId, id))[0]
  })
})
