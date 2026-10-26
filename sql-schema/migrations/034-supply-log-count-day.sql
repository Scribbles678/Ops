-- 034: the Supplies change log, the site's count due day, and when each count line was
-- first counted (Oct 2026, docs/SUPPLIES.md).
--
-- 1. supply_log — every Supplies action (vendors, supplies, dropdown lists, settings,
--    counts, orders, deliveries) with who did it and a plain sentence, written in the
--    same transaction as the action (server/utils/supplyLog.ts). Read by Supervisors and
--    Super Admins only (Supplies → Change log). No API edits or deletes it. Like
--    audit_log (022), the actor is kept by id AND name, and the id SETs NULL, so a
--    removed account can't blur who did what.
-- 2. sites.supply_count_weekday (0 = Sunday … 6 = Saturday; Monday until a Supervisor
--    changes it) and sites.supply_count_day_from — the first due date on the current day
--    (NULL = always), so changing the day starts with its next occurrence and never
--    makes a count late after the fact (utils/supplyMath.ts countDueDate).
-- 3. supply_count_lines.first_counted_on — the site's date when the line was first
--    counted; a correction later doesn't move it. The count sheet's On time / Late badge
--    compares it with the count's due date.
--
-- Additive; multi-team safe. The one data change (3, filling the date for lines counted
-- before this column existed) runs once, behind the _data_backfills marker (as 012).
CREATE TABLE IF NOT EXISTS supply_log (
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  site_id    uuid        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_id   uuid,
  actor_name text        NOT NULL,
  area       text        NOT NULL,
  action     text        NOT NULL,
  entity_id  uuid,
  summary    text        NOT NULL,
  CONSTRAINT supply_log_pkey PRIMARY KEY (id),
  CONSTRAINT supply_log_site_fkey FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
  CONSTRAINT supply_log_actor_fkey FOREIGN KEY (actor_id) REFERENCES user_profiles(id) ON DELETE SET NULL,
  CONSTRAINT supply_log_area CHECK (area IN ('supply', 'vendor', 'count', 'order', 'settings')),
  CONSTRAINT supply_log_action CHECK (action IN ('add', 'edit', 'delete', 'complete', 'receive', 'close')),
  CONSTRAINT supply_log_summary_length CHECK (length(summary) BETWEEN 1 AND 2000)
);
-- The clock, not the transaction's start: a save and the completion it causes are written
-- in one transaction and must still list in the order they happened.
ALTER TABLE supply_log ALTER COLUMN created_at SET DEFAULT clock_timestamp();
CREATE INDEX IF NOT EXISTS idx_supply_log_site_time ON supply_log (site_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_supply_log_site_area_time ON supply_log (site_id, area, created_at DESC);

ALTER TABLE sites ADD COLUMN IF NOT EXISTS supply_count_weekday smallint NOT NULL DEFAULT 1;
ALTER TABLE sites ADD COLUMN IF NOT EXISTS supply_count_day_from date;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sites_supply_count_weekday_range') THEN
    ALTER TABLE sites ADD CONSTRAINT sites_supply_count_weekday_range CHECK (supply_count_weekday BETWEEN 0 AND 6);
  END IF;
END $$;

ALTER TABLE supply_count_lines ADD COLUMN IF NOT EXISTS first_counted_on date;

CREATE TABLE IF NOT EXISTS _data_backfills (key text PRIMARY KEY, applied_at timestamptz DEFAULT now());
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM _data_backfills WHERE key = '034-first-counted-on') THEN
    -- Lines already counted: the day they were saved, at the site's (first team's) zone.
    UPDATE supply_count_lines l
    SET first_counted_on = (l.counted_at AT TIME ZONE COALESCE(
          (SELECT t.timezone FROM teams t WHERE t.site_id = l.site_id ORDER BY t.name LIMIT 1),
          'America/Chicago'))::date
    WHERE l.first_counted_on IS NULL AND l.counted_at IS NOT NULL AND l.counted_qty IS NOT NULL;
    INSERT INTO _data_backfills (key) VALUES ('034-first-counted-on');
  END IF;
END $$;
