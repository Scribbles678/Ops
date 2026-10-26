import { query } from '../../utils/db'
import { requireSupplies, getSiteFilter } from '../../utils/authorize'
import { listSuggestions } from '../../utils/supplySuggestions'

/** To order: what the weekly count suggests ordering, by vendor (docs/SUPPLIES.md). */
export default defineEventHandler(async (event) => {
  const user = requireSupplies(event)
  return listSuggestions({ query }, getSiteFilter(user))
})
