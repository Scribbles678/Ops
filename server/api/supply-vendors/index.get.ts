import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { listVendors } from '../../utils/supplies'

/** The site's vendors, inactive last, with their supply counts (docs/SUPPLIES.md). */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  return listVendors({ query }, getSiteFilter(user))
})
