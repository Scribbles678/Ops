import { query } from '../../utils/db'
import { requireSupplies, getSiteFilter } from '../../utils/authorize'
import { listSupplies } from '../../utils/supplies'

/** The site's supplies, inactive last, each with its vendor's name (docs/SUPPLIES.md). */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  return listSupplies({ query }, getSiteFilter(user))
})
