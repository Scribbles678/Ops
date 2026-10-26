-- 036: contractor or employee, start date, and who left (Oct 2026).
--
-- Site Metrics (docs/SITE-METRICS.md) reports the employee/contractor mix, headcount
-- over time and attrition. None of that could be answered before: there was no
-- contractor flag, no start date, and unticking Active recorded neither a date nor
-- a reason.
--
--   employees.is_contractor       works here through a staffing agency
--   employees.start_date          first day on the team (NULL = not entered; metrics
--                                 fall back to when the row was created)
--   employees.became_employee_on  the day a contractor was hired on; before it they
--                                 count as a contractor
--   employee_separations          one row each time someone leaves the team: last day,
--                                 reason, whether they were a contractor then, and who
--                                 recorded it. Reactivating someone keeps the row and
--                                 dates their return (reactivated_on).
--
-- Additive: everyone starts as an employee with no start date and no separations.
ALTER TABLE employees ADD COLUMN IF NOT EXISTS is_contractor boolean NOT NULL DEFAULT false;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS start_date date;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS became_employee_on date;

CREATE TABLE IF NOT EXISTS employee_separations (
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  team_id          uuid        NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  employee_id      uuid        NOT NULL,
  last_day         date        NOT NULL,
  reason           text        NOT NULL,
  was_contractor   boolean     NOT NULL DEFAULT false,
  notes            text,
  reactivated_on   date,
  recorded_by      uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  recorded_by_name text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT employee_separations_pkey PRIMARY KEY (id),
  -- The list lives in utils/separations.ts (SEPARATION_REASONS).
  CONSTRAINT employee_separations_reason
    CHECK (reason IN ('resigned', 'let_go', 'contract_ended', 'moved_team', 'other')),
  CONSTRAINT employee_separations_notes_length CHECK (notes IS NULL OR length(notes) <= 500),
  -- Same team as the person (the 024 rule), and gone with them.
  CONSTRAINT employee_separations_employee_id_same_team
    FOREIGN KEY (employee_id, team_id) REFERENCES employees (id, team_id) ON DELETE CASCADE
);

-- "Who left between these dates" (Site Metrics), and one person's history.
CREATE INDEX IF NOT EXISTS idx_employee_separations_team_day ON employee_separations (team_id, last_day);
CREATE INDEX IF NOT EXISTS idx_employee_separations_employee ON employee_separations (employee_id);
