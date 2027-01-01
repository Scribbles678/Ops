import type { TeamOption } from '~/composables/useAuth'

/** What the bar and its menu call a team: without its site's name in front of it ("Mock DC Days" at Mock DC is "Days"). */
export const teamInSite = (t: Pick<TeamOption, 'name' | 'site_name'>): string => {
  const site = t.site_name ?? ''
  return site && t.name.toLowerCase().startsWith(`${site.toLowerCase()} `) ? t.name.slice(site.length + 1).replace(/^[-–:·]\s*/, '') : t.name
}

/** "Mock DC" and "Days", or one of them alone: a team with no site has only its name, and a site's only team goes without saying. */
export const placeOf = (t: TeamOption): { site: string; team: string } =>
  t.site_name ? { site: t.site_name, team: t.site_teams === 1 ? '' : teamInSite(t) } : { site: t.name, team: '' }

export const NO_SITE = 'Not in a site yet'
/** Teams under their sites, both by name; teams without a site come last. `find` keeps what matches a site or team name. */
export const teamsBySite = (teams: readonly TeamOption[], find = ''): { site: string; teams: TeamOption[] }[] => {
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const sites = new Map<string, TeamOption[]>()
  for (const t of teams) {
    const text = `${t.site_name ?? ''} ${t.name}`.toLowerCase()
    if (!words.every((w) => text.includes(w))) continue
    const site = t.site_name ?? NO_SITE
    sites.set(site, [...(sites.get(site) ?? []), t])
  }
  return [...sites]
    .map(([site, list]) => ({ site, teams: list.sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => Number(a.site === NO_SITE) - Number(b.site === NO_SITE) || a.site.localeCompare(b.site))
}
