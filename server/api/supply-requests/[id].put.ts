import { query, transaction } from '../../utils/db'
import { requireSupplies, getWriteSiteId } from '../../utils/authorize'
import { changeExpected, getRequest } from '../../utils/supplyRequests'

/** An ordered request's expected day, given or changed after it was ordered: { expected_on } (null = not known). Coordinator, Supervisors, Super Admins. Logged. */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  const siteId = getWriteSiteId(user)
  const id = getRouterParam(event, 'id') ?? ''
  const body = await readBody(event)
  await transaction((client) => changeExpected(client, siteId, user, id, body))
  return getRequest({ query }, siteId, id)
})
