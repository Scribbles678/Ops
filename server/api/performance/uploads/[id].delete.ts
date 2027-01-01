import { transaction } from '../../../utils/db'
import { requireSupervisor, getWriteTeamId } from '../../../utils/authorize'
import { lockUploads, undoUpload } from '../../../utils/errorLog'

/** Undo the team's latest error log upload. Supervisors and above. */
export default defineEventHandler(async (event) => {
  const user = requireSupervisor(event)
  const teamId = getWriteTeamId(user)
  const id = getRouterParam(event, 'id')!
  return transaction(async (client) => {
    await lockUploads(client, teamId)
    return undoUpload(client, teamId, user, id)
  })
})
