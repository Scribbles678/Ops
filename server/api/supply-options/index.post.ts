import { transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { addOption } from '../../utils/supplyOptions'

/** Add a unit of measure or a category to the site's list. Body: { kind: 'uom' | 'category', name }. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const body = await readBody(event)
  return transaction((client) => addOption(client, siteId, user, body))
})
