-- 052: a supply's own min and max, and ordering a few days early (Michael, Jan 2, 2027).
--
-- supplies.own_min_max: the site keeps its own min and max for this supply ("Keep mine"), so
-- none are suggested. false on every supply there is: suggestions start on for all.
-- supply_order_suggestions.early: put on To order by hand a few days before it reaches its
-- min, because its vendor was being ordered from anyway.
--
-- Additive: two columns. No min, max or order is changed. docs/SUPPLIES.md
ALTER TABLE supplies ADD COLUMN IF NOT EXISTS own_min_max boolean NOT NULL DEFAULT false;
ALTER TABLE supply_order_suggestions ADD COLUMN IF NOT EXISTS early boolean NOT NULL DEFAULT false;
