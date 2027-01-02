import { HOME_COLORS, HOME_SCENES, type HomeColor, type SceneKey } from '~/utils/homeScenes'

export interface HomeLook { scene: SceneKey; color: HomeColor; paused: boolean }

/** What was chosen, as far as it's still on offer. */
const readLook = (raw: any): Partial<HomeLook> => ({
  ...(HOME_SCENES.some((s) => s.key === raw?.scene) && { scene: raw.scene }),
  ...(HOME_COLORS.some((c) => c.key === raw?.color) && { color: raw.color }),
  ...(typeof raw?.paused === 'boolean' && { paused: raw.paused }),
})

/** One save at a time, in the order they were picked, so the last one is the one that's kept. */
let saving: Promise<unknown> = Promise.resolve()

/**
 * Home's background as this person chose it, kept on their account (PUT /api/auth/home-look), so
 * it's there on any computer. Shared, so Home changes while it's being picked from the menu
 * (components/home/HomeBackground.vue, which is what calls `keep`).
 *
 * This browser has a copy too. It answers one thing: on a computer that asks for less motion the
 * background stands still unless Play was pressed on that computer.
 */
export const useHomeLook = () => {
  const { user } = useAuth()
  const { error } = useToast()
  const key = `home-look:${user.value?.id}`
  const look = useState<HomeLook>(key, () => {
    let here: Partial<HomeLook> = {}
    try { here = readLook(JSON.parse(localStorage.getItem(key) ?? '{}')) } catch { /* nothing remembered */ }
    // Nothing on the account yet: what this browser kept before the account did (until Jan 2, 2027).
    const was = user.value?.home_look ? readLook(user.value.home_look) : here
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    return { scene: HOME_SCENES[0]!.key, color: HOME_COLORS[0]!.key, ...was, paused: still ? here.paused ?? true : was.paused ?? false }
  })
  const keep = () => {
    const body = { ...look.value }
    try { localStorage.setItem(key, JSON.stringify(body)) } catch { /* the account has it */ }
    saving = saving.then(() => $fetch('/api/auth/home-look', { method: 'PUT', body, keepalive: true }))
      .catch(() => error("Couldn't save your background. Pick it again in a moment."))
  }
  return { look, keep }
}
