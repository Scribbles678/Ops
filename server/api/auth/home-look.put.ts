import { query } from '../../utils/db'
import { requireAuth } from '../../utils/authorize'
import { HOME_COLORS, HOME_SCENES } from '../../../utils/homeScenes'

/**
 * Home's background, as this person picked it: kept on their account, so it is there after
 * signing in on any computer. Under /api/auth/ because it is their own, so a View only
 * account has it too (server/middleware/auth.ts).
 */
export default defineEventHandler(async (event) => {
  const user = requireAuth(event)
  const { scene, color, paused } = (await readBody(event)) ?? {}
  if (!HOME_SCENES.some((s) => s.key === scene) || !HOME_COLORS.some((c) => c.key === color) || typeof paused !== 'boolean') {
    throw createError({ statusCode: 400, message: 'scene, color and paused are required, from the ones on offer' })
  }
  await query('UPDATE user_profiles SET home_look = $2 WHERE id = $1', [user.id, JSON.stringify({ scene, color, paused })])
  return { ok: true }
})
