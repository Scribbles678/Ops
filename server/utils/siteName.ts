import { query } from './db'

/** Longest site name; the Settings tables are sized for about this, as for teams. */
export const MAX_SITE_NAME_LENGTH = 80

/**
 * A site name for create or rename: trimmed, not blank, not too long, and not
 * already used by another site, ignoring case (the sites_name_lower_key index,
 * migration 029, is the backstop). Returns the trimmed name.
 */
export async function checkSiteName(raw: unknown, exceptSiteId?: string): Promise<string> {
  const name = typeof raw === 'string' ? raw.trim() : ''
  if (!name) throw createError({ statusCode: 400, message: 'Enter a site name.' })
  if (name.length > MAX_SITE_NAME_LENGTH) {
    throw createError({ statusCode: 400, message: `A site name can be at most ${MAX_SITE_NAME_LENGTH} characters.` })
  }
  const clash = await query<{ name: string }>(
    'SELECT name FROM sites WHERE lower(name) = lower($1) AND ($2::uuid IS NULL OR id <> $2::uuid) LIMIT 1',
    [name, exceptSiteId ?? null]
  )
  if (clash.rows[0]) {
    throw createError({ statusCode: 409, message: `There is already a site called "${clash.rows[0].name}".` })
  }
  return name
}
