import { query } from '../../../utils/db'
import { requireSupervisor, getTeamFilter } from '../../../utils/authorize'
import { lastUpload } from '../../../utils/errorLog'

/** The team's latest error log upload, the one that can be undone. Supervisors and above. */
export default defineEventHandler(async (event) => {
  const teamId = getTeamFilter(requireSupervisor(event))
  return { last: await lastUpload({ query }, teamId) }
})
