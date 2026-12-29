-- 049: Take attendance, and who saved a day last (Dec 2026).
--
-- attendance_checks  one stand-up at a shift's start (one per shift per day), or one roll
--                    call of everybody in the building (a fire drill; as many as needed).
--                    The shift's name and start are copied: changing the shift later must
--                    not change who was late.
-- attendance_marks   one person in one check. not_here_at and here_at are both kept:
--                    marked Not here and then Here is somebody who came late. How late,
--                    and what counts, is utils/attendance.ts, never stored.
-- schedule_saves     who last saved a team's day, so a lead whose Save is stopped is told
--                    who got there first (server/api/schedule/replace.post.ts).
--
-- Additive: three new tables that start empty. docs/SCHEDULE-PAGE.md
CREATE TABLE IF NOT EXISTS attendance_checks (
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  team_id         uuid        NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  kind            text        NOT NULL,
  check_date      date        NOT NULL,
  shift_id        uuid,
  shift_name      text,
  shift_start     time,
  started_at      timestamptz NOT NULL DEFAULT now(),
  started_by      uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  started_by_name text,
  CONSTRAINT attendance_checks_pkey PRIMARY KEY (id),
  CONSTRAINT attendance_checks_id_team_key UNIQUE (id, team_id),
  CONSTRAINT attendance_checks_kind CHECK (kind IN ('shift', 'roll_call')),
  CONSTRAINT attendance_checks_shift CHECK ((kind = 'shift') = (shift_start IS NOT NULL)),
  -- Same team as the shift (the 024 rule). A deleted shift leaves its history behind.
  CONSTRAINT attendance_checks_shift_same_team
    FOREIGN KEY (shift_id, team_id) REFERENCES shifts (id, team_id) ON DELETE SET NULL (shift_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_checks_one_per_shift
  ON attendance_checks (team_id, check_date, shift_id) WHERE kind = 'shift';
CREATE INDEX IF NOT EXISTS idx_attendance_checks_team_date ON attendance_checks (team_id, check_date);

CREATE TABLE IF NOT EXISTS attendance_marks (
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  check_id       uuid        NOT NULL,
  employee_id    uuid        NOT NULL,
  team_id        uuid        NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  not_here_at    timestamptz,
  here_at        timestamptz,
  marked_by      uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  marked_by_name text,
  CONSTRAINT attendance_marks_pkey PRIMARY KEY (id),
  CONSTRAINT attendance_marks_one_per_person UNIQUE (check_id, employee_id),
  CONSTRAINT attendance_marks_something CHECK (not_here_at IS NOT NULL OR here_at IS NOT NULL),
  CONSTRAINT attendance_marks_check_same_team
    FOREIGN KEY (check_id, team_id) REFERENCES attendance_checks (id, team_id) ON DELETE CASCADE,
  CONSTRAINT attendance_marks_employee_same_team
    FOREIGN KEY (employee_id, team_id) REFERENCES employees (id, team_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_attendance_marks_employee ON attendance_marks (employee_id);

CREATE TABLE IF NOT EXISTS schedule_saves (
  team_id       uuid        NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  schedule_date date        NOT NULL,
  saved_at      timestamptz NOT NULL DEFAULT now(),
  saved_by_name text,
  CONSTRAINT schedule_saves_pkey PRIMARY KEY (team_id, schedule_date)
);

-- audit_log: accept 'attendance_mark' (a wrong mark removed). Acts only when needed, like 028.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'check_audit_log_entity'
      AND conrelid = 'audit_log'::regclass
      AND pg_get_constraintdef(oid) LIKE '%''attendance_mark''%'
  ) THEN
    ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS check_audit_log_entity;
    ALTER TABLE audit_log ADD CONSTRAINT check_audit_log_entity
      CHECK (entity_type IN (
        'request', 'pto_day', 'attendance_point', 'performance_note', 'performance_error',
        'account', 'leave', 'attendance_mark'
      ));
  END IF;
END $$;
