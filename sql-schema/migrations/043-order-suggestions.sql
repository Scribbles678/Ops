-- 043: To order — orders the weekly count suggests (Oct 2026, docs/SUPPLIES.md; Michael asked).
--
-- Saving a count at or below a supply's min suggests ordering it back up to max, less
-- what's already on order, in whole selling units (042; utils/supplyMath.ts suggestOrder).
-- The suggestions wait on the Orders tab, grouped by vendor, until the coordinator places
-- that vendor's order; then they become an ordinary supply_orders row and are removed here.
--
-- One row per supply (the latest count's). qty is what will be ordered, in the UofM: the
-- suggestion until someone changes it by hand (adjusted_*), after which a corrected count
-- leaves it alone. dismissed_at = taken off by hand: hidden, not suggested again from the
-- same count, and can be put back. Every suggestion, change and placement goes into the
-- change log (server/utils/supplySuggestions.ts). Additive; starts empty; multi-team safe.
CREATE TABLE IF NOT EXISTS supply_order_suggestions (
  id                uuid          NOT NULL DEFAULT gen_random_uuid(),
  site_id           uuid          NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
  supply_id         uuid          NOT NULL,
  count_id          uuid          REFERENCES supply_counts(id) ON DELETE SET NULL,
  counted_qty       numeric(12,2),                    -- the count it came from; NULL once that count was cleared
  on_order_qty      numeric(12,2) NOT NULL DEFAULT 0, -- still to arrive on open orders when it was worked out
  suggested_qty     numeric(12,2) NOT NULL,           -- in the UofM
  qty               numeric(12,2) NOT NULL,           -- what will be ordered, in the UofM
  adjusted_by       uuid          REFERENCES user_profiles(id) ON DELETE SET NULL,
  adjusted_by_name  text,
  adjusted_at       timestamptz,
  dismissed_by_name text,
  dismissed_at      timestamptz,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT supply_order_suggestions_pkey PRIMARY KEY (id),
  CONSTRAINT supply_order_suggestions_supply_key UNIQUE (site_id, supply_id),
  CONSTRAINT supply_order_suggestions_qty CHECK (qty > 0 AND suggested_qty > 0 AND on_order_qty >= 0),
  CONSTRAINT supply_order_suggestions_supply_id_same_site
    FOREIGN KEY (supply_id, site_id) REFERENCES supplies (id, site_id) ON DELETE CASCADE
);
