/**
 * Who did which job on the last few days that were scheduled before a date. The schedule
 * builder reads it so that nobody gets the same jobs every day (docs/SCHEDULE-BUILDER.md,
 * "Mixing jobs up from day to day").
 */
interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>
}

/** Days with a schedule, not calendar days: Monday looks back at last week, not at the weekend. */
const DAYS_BACK = 5
/** A schedule older than this says nothing about what somebody has been doing lately. */
const WITHIN_DAYS = 14

/** One row per person, job and day. `days_ago` counts scheduled days: 0 is the latest one. */
export async function recentJobRows(db: Queryable, teamId: string, before: string): Promise<any[]> {
  const { rows } = await db.query(
    `WITH days AS (
       SELECT schedule_date, (row_number() OVER (ORDER BY schedule_date DESC) - 1)::int AS days_ago
       FROM (SELECT DISTINCT schedule_date FROM schedule_assignments
             WHERE team_id = $1 AND schedule_date < $2::date AND schedule_date >= $2::date - $3::int) d
       ORDER BY schedule_date DESC LIMIT $4
     )
     SELECT sa.employee_id, sa.job_function_id, days.days_ago,
            (SUM(EXTRACT(EPOCH FROM sa.end_time - sa.start_time)) / 60)::int AS minutes
     FROM schedule_assignments sa JOIN days USING (schedule_date)
     WHERE sa.team_id = $1
     GROUP BY 1, 2, 3
     ORDER BY 1, 2, 3`,
    [teamId, before, WITHIN_DAYS, DAYS_BACK]
  )
  return rows
}
