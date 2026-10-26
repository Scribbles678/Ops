-- 042: Packaging on supplies (Oct 2026, docs/SUPPLIES.md; Michael asked).
--
-- Some supplies are bought by the case, the pallet, the carton… The supply's UofM stays
-- the unit it's counted in and the unit of min, max, daily usage, price and every count
-- and order line; this adds:
--
--   case_pack        (031, already here) — how many of the UofM are in a case
--   pallet_cases     — how many cases are in a pallet. With case_pack, the weekly count's
--                      "In packs" helper adds up pallets + cases + loose.
--   order_unit       — what the vendor sells it by: 'uom' (default — its own UofM, what
--                      every supply did until now) or a unit from the site's UofM list
--                      (supply_options kind 'uom'; renamed with it, checked by the server)
--   order_unit_size  — how many of the UofM are in one of those; needed unless 'uom'
--
-- The MoQ is in the selling unit. The weekly count's To order list orders in whole selling
-- units (043; utils/supplyMath.ts suggestOrder). Additive; the default is a constant, so no
-- table rewrite; every existing supply keeps selling by its UofM, so its MoQ means what it
-- did. Multi-team safe.
--
-- A first dev-only version limited order_unit to 'uom' / 'case' / 'pallet' and took their
-- sizes from case_pack and pallet_cases; the guarded steps below upgrade that version in
-- place (its case / pallet rows get their size written out once, behind the marker).
ALTER TABLE supplies ADD COLUMN IF NOT EXISTS pallet_cases integer;
ALTER TABLE supplies ADD COLUMN IF NOT EXISTS order_unit text NOT NULL DEFAULT 'uom';
ALTER TABLE supplies ADD COLUMN IF NOT EXISTS order_unit_size numeric(12,2);

CREATE TABLE IF NOT EXISTS _data_backfills (key text PRIMARY KEY, applied_at timestamptz DEFAULT now());
DO $$
BEGIN
  -- The first version's size rule goes before its rows get their sizes.
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplies_order_unit_size'
             AND pg_get_constraintdef(oid) NOT LIKE '%order_unit_size%') THEN
    ALTER TABLE supplies DROP CONSTRAINT supplies_order_unit_size;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM _data_backfills WHERE key = '042-order-unit-size') THEN
    UPDATE supplies SET order_unit_size = CASE order_unit WHEN 'case' THEN case_pack ELSE case_pack * pallet_cases END
    WHERE order_unit IN ('case', 'pallet') AND order_unit_size IS NULL;
    INSERT INTO _data_backfills (key) VALUES ('042-order-unit-size');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplies_pallet_cases') THEN
    ALTER TABLE supplies ADD CONSTRAINT supplies_pallet_cases
      CHECK (pallet_cases IS NULL OR (pallet_cases > 0 AND pallet_cases <= 100000));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplies_order_unit'
                 AND pg_get_constraintdef(oid) LIKE '%length%') THEN
    ALTER TABLE supplies DROP CONSTRAINT IF EXISTS supplies_order_unit;
    ALTER TABLE supplies ADD CONSTRAINT supplies_order_unit CHECK (length(order_unit) BETWEEN 1 AND 30);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplies_order_unit_size') THEN
    ALTER TABLE supplies ADD CONSTRAINT supplies_order_unit_size
      CHECK (order_unit = 'uom' OR order_unit_size IS NOT NULL);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplies_order_unit_size_positive') THEN
    ALTER TABLE supplies ADD CONSTRAINT supplies_order_unit_size_positive
      CHECK (order_unit_size IS NULL OR order_unit_size > 0);
  END IF;
END $$;
