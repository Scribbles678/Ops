import { transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { renameOption } from '../../utils/supplyOptions'

/** Rename a list option — and, in the same transaction, every supply of the site that uses it. Body: { name }. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const body = await readBody(event)
  return transaction((client) => renameOption(client, siteId, user, id, body))
})
