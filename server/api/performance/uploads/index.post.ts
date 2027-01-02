import { transaction } from '../../../utils/db'
import { requireSupervisor, getWriteTeamId } from '../../../utils/authorize'
import { describePlan, lockUploads, planUpload, saveUpload } from '../../../utils/errorLog'

/**
 * Save an error log's rows for this team, or with `preview: true` only say what that would
 * change. A save must carry `expect`, the numbers the supervisor saw: if they're no longer
 * true (someone else uploaded meanwhile) nothing is saved. Supervisors and above.
 */
export default defineEventHandler(async (event) => {
  const user = requireSupervisor(event)
  const teamId = getWriteTeamId(user)
  const body = await readBody(event)
  return transaction(async (client) => {
    await lockUploads(client, teamId)
    const plan = await planUpload(client, teamId, body)
    if (body.preview === true) return describePlan(client, plan)
    if (body.expect?.added !== plan.added.length || body.expect?.corrected !== plan.corrected.length || body.expect?.goneCount !== plan.goneIds.length) {
      throw createError({ statusCode: 409, message: 'Something changed while this was open. Nothing was saved. Check the new numbers and save again.' })
    }
    return saveUpload(client, teamId, user, plan, body.remove === true)
  })
})
