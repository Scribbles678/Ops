-- 053: what a counted number was before it was changed (Michael, Jan 2, 2027).
--
-- One row each time a supply's number on a weekly count is changed or cleared after it was
-- first counted, so Past counts can show the ones corrected after the due day, with the
-- number first given. Written by saveCountLine (server/utils/supplyCounts.ts); nothing edits it.
--
-- Additive: one empty table. Changes made before this are only in the change log.
-- docs/SUPPLIES.md → The weekly count
CREATE TABLE IF NOT EXISTS supply_count_changes (
  id              uuid          NOT NULL DEFAULT gen_random_uuid(),
  site_id         uuid          NOT NULL,
  count_id        uuid          NOT NULL,
  supply_id       uuid          NOT NULL,
  from_qty        numeric(12,2),                         -- NULL: it had been cleared
  to_qty          numeric(12,2),                         -- NULL: cleared
  recounted       boolean       NOT NULL DEFAULT false,  -- "I counted it again", not a typo
  changed_on      date          NOT NULL,                -- the site's day it was typed
  changed_at      timestamptz   NOT NULL,
  changed_by      uuid          REFERENCES user_profiles(id) ON DELETE SET NULL,
  changed_by_name text          NOT NULL,
  CONSTRAINT supply_count_changes_pkey PRIMARY KEY (id),
  CONSTRAINT supply_count_changes_count_id_same_site
    FOREIGN KEY (count_id, site_id) REFERENCES supply_counts (id, site_id) ON DELETE CASCADE,
  CONSTRAINT supply_count_changes_line
    FOREIGN KEY (count_id, supply_id) REFERENCES supply_count_lines (count_id, supply_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_supply_count_changes_line ON supply_count_changes (count_id, supply_id);
