import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { listSupplies } from '../../utils/supplies'

/** The site's supplies, inactive last, each with its vendor's name (docs/SUPPLIES.md). */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  return listSupplies({ query }, getSiteFilter(user))
})
