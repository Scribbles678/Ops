import { query } from '../../utils/db'
import { requireSupplies, getSiteFilter } from '../../utils/authorize'
import { listOptions } from '../../utils/supplyOptions'

/** The site's Unit of measure and Category lists, with how many supplies use each (Supplies → Settings). */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  return listOptions({ query }, getSiteFilter(user))
})
