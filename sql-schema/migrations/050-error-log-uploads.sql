-- 050: uploading the Excel pick-error log (Jan 2027). docs/ERROR-LOG.md
--
-- error_uploads      one upload: who, when, and which days the log covered. A rate counts
--                    hours on covered days only. removed_rows keeps what the upload took
--                    away (rows corrected or deleted in Excel), so Undo can put it back.
-- error_log_people   whose username is whose. employee_id NULL = not on this team, said by a
--                    supervisor; remembered so it isn't asked again.
-- error_log_jobs     which job an Operation in the log is. NULL = no job.
-- error_log_ignored  an uploaded error somebody deleted in the app: the next upload of the
--                    same log must not bring it back.
-- performance_errors gains where an uploaded row came from. log_key is what makes two rows
--                    the same row; NULL = typed in by hand, which an upload never touches.
--
-- Additive: new tables start empty, new columns are NULL for every existing row.
CREATE TABLE IF NOT EXISTS error_uploads (
  id               uuid           NOT NULL DEFAULT gen_random_uuid(),
  team_id          uuid           NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  covers           datemultirange NOT NULL,
  added            integer        NOT NULL,
  removed          integer        NOT NULL,
  removed_rows     jsonb          NOT NULL DEFAULT '[]',
  uploaded_at      timestamptz    NOT NULL DEFAULT now(),
  uploaded_by      uuid           REFERENCES user_profiles(id) ON DELETE SET NULL,
  uploaded_by_name text,
  CONSTRAINT error_uploads_pkey PRIMARY KEY (id)
);
CREATE INDEX IF NOT EXISTS idx_error_uploads_team ON error_uploads (team_id, uploaded_at DESC);

CREATE TABLE IF NOT EXISTS error_log_people (
  team_id     uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  username    text NOT NULL,
  employee_id uuid,
  upload_id   uuid NOT NULL REFERENCES error_uploads(id) ON DELETE CASCADE,
  CONSTRAINT error_log_people_pkey PRIMARY KEY (team_id, username),
  CONSTRAINT error_log_people_employee_same_team
    FOREIGN KEY (employee_id, team_id) REFERENCES employees (id, team_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS error_log_jobs (
  team_id         uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  operation       text NOT NULL,
  job_function_id uuid,
  upload_id       uuid NOT NULL REFERENCES error_uploads(id) ON DELETE CASCADE,
  CONSTRAINT error_log_jobs_pkey PRIMARY KEY (team_id, operation),
  CONSTRAINT error_log_jobs_function_same_team
    FOREIGN KEY (job_function_id, team_id) REFERENCES job_functions (id, team_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS error_log_ignored (
  id          uuid NOT NULL DEFAULT gen_random_uuid(),
  team_id     uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL,
  log_key     text NOT NULL,
  CONSTRAINT error_log_ignored_pkey PRIMARY KEY (id),
  CONSTRAINT error_log_ignored_employee_same_team
    FOREIGN KEY (employee_id, team_id) REFERENCES employees (id, team_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_error_log_ignored_team ON error_log_ignored (team_id);

ALTER TABLE performance_errors ADD COLUMN IF NOT EXISTS upload_id uuid REFERENCES error_uploads(id) ON DELETE SET NULL;
ALTER TABLE performance_errors ADD COLUMN IF NOT EXISTS log_key text;
ALTER TABLE performance_errors ADD COLUMN IF NOT EXISTS log_operation text;
ALTER TABLE performance_errors ADD COLUMN IF NOT EXISTS delivery_number text;
CREATE INDEX IF NOT EXISTS idx_performance_errors_team_date ON performance_errors (team_id, error_date);
CREATE INDEX IF NOT EXISTS idx_performance_errors_upload ON performance_errors (upload_id) WHERE upload_id IS NOT NULL;
