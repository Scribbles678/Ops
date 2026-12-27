import { query } from '../../utils/db'
import { requireSuppliesView, getSiteFilter } from '../../utils/authorize'
import { listOptions } from '../../utils/supplyOptions'

/** The site's Unit of measure and Category lists, with how many supplies use each (Supplies → Settings). */
export default defineEventHandler(async (event) => {
  const user = requireSuppliesView(event)
  // The first read of a list fills it in; a View only account's never does.
  return listOptions({ query }, getSiteFilter(user), !user.viewing)
})
