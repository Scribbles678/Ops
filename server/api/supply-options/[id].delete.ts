import { transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { removeOption } from '../../utils/supplyOptions'

/** Remove a list option. Refused (409) while any supply of the site uses it. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  await transaction((client) => removeOption(client, siteId, user, id))
  return { ok: true }
})
