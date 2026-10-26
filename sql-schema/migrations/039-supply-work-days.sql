-- 039: the days a site works, for Supplies (Oct 2026, docs/SUPPLIES.md phase 5).
--
-- Supplies arithmetic counts usage on working days only: what a count should find,
-- the run-out projection and chart, order-by dates and vendor lead times. It assumed
-- Monday–Friday. A site that works Saturdays uses supplies on Saturdays, so the days
-- are now the site's own, set by a Supervisor in Supplies → Settings
-- (utils/supplyMath.ts takes them; 0 = Sunday … 6 = Saturday). Per site, not per team
-- (teams.open_weekend_days is about scheduling people), because supplies are shared.
--
-- Additive: every site starts on Monday–Friday, what the arithmetic used until now.
ALTER TABLE sites ADD COLUMN IF NOT EXISTS supply_work_days smallint[] NOT NULL DEFAULT '{1,2,3,4,5}';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sites_supply_work_days_valid') THEN
    ALTER TABLE sites ADD CONSTRAINT sites_supply_work_days_valid
      CHECK (cardinality(supply_work_days) BETWEEN 1 AND 7 AND supply_work_days <@ '{0,1,2,3,4,5,6}'::smallint[]);
  END IF;
END $$;
