import { HOME_COLORS, HOME_SCENES, type HomeColor, type SceneKey } from '~/utils/homeScenes'

export interface HomeLook { scene: SceneKey; color: HomeColor; paused: boolean }

/**
 * Home's background as this person chose it on this device. Shared, so Home changes while it's
 * being picked from the menu (components/home/HomeBackground.vue, which is what calls `keep`).
 */
export const useHomeLook = () => {
  const { user } = useAuth()
  const key = `home-look:${user.value?.id}`
  const look = useState<HomeLook>(key, () => {
    const first: HomeLook = { scene: HOME_SCENES[0]!.key, color: HOME_COLORS[0]!.key, paused: window.matchMedia('(prefers-reduced-motion: reduce)').matches }
    try {
      // Anything not on offer any more falls back to the first.
      const was = JSON.parse(localStorage.getItem(key) ?? '{}')
      if (HOME_SCENES.some((s) => s.key === was.scene)) first.scene = was.scene
      if (HOME_COLORS.some((c) => c.key === was.color)) first.color = was.color
      if (typeof was.paused === 'boolean') first.paused = was.paused
    } catch { /* nothing remembered */ }
    return first
  })
  const keep = () => { try { localStorage.setItem(key, JSON.stringify(look.value)) } catch { /* not remembered, still works */ } }
  return { look, keep }
}
