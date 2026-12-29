import type { AuthUser } from './authorize'

/** Who saved a team's day last (schedule_saves, migration 049). Called inside the transaction that saves it. */
export async function recordScheduleSave(
  client: { query(sql: string, params?: unknown[]): Promise<unknown> },
  teamId: string, date: string, user: AuthUser
): Promise<void> {
  await client.query(
    `INSERT INTO schedule_saves (team_id, schedule_date, saved_at, saved_by_name) VALUES ($1, $2, now(), $3)
     ON CONFLICT (team_id, schedule_date) DO UPDATE SET saved_at = EXCLUDED.saved_at, saved_by_name = EXCLUDED.saved_by_name`,
    [teamId, date, user.full_name || user.username || user.email]
  )
}
