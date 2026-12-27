-- 046: how much stock one bar of the battery on Supplies → Stock stands for (Dec 2026,
-- docs/SUPPLIES.md).
--
-- The battery has four bars; each is this many weeks of stock, a week being the days the
-- site works (supply_work_days, 039). Set by a Supervisor in Supplies → Settings. The page
-- offers a few values (utils/supplyMath.ts BAR_WEEKS); this only keeps the number sane.
--
-- Additive: every site starts at 1 week a bar, so a full battery is four weeks.
ALTER TABLE sites ADD COLUMN IF NOT EXISTS supply_weeks_per_bar numeric(3,1) NOT NULL DEFAULT 1;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sites_supply_weeks_per_bar_valid') THEN
    ALTER TABLE sites ADD CONSTRAINT sites_supply_weeks_per_bar_valid CHECK (supply_weeks_per_bar BETWEEN 0.5 AND 12);
  END IF;
END $$;
