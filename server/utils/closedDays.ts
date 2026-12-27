interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>
}

export interface ClosedDay {
  /** YYYY-MM-DD */
  day: string
  /** "Thanksgiving" */
  name: string
}

/**
 * The days a team's site is closed: its holidays (supply_closed_days, migration 045). One
 * list per site, which Supervisors keep in Supplies → Settings; the Staffing Outlook and
 * the PTO Calendar show it with UiHolidayBadge. Only a label: it refuses no request and
 * changes no hours. A team in no site has none.
 */
export async function closedDaysForTeam(db: Queryable, teamId: string, from: string, to: string): Promise<ClosedDay[]> {
  return (await db.query(
    `SELECT d.day::text AS day, d.name FROM supply_closed_days d
     JOIN teams t ON t.site_id = d.site_id
     WHERE t.id = $1 AND d.day BETWEEN $2 AND $3 ORDER BY d.day`,
    [teamId, from, to]
  )).rows
}
