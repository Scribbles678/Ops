-- 041: "How to order" on vendors (Oct 2026, docs/SUPPLIES.md; Michael asked).
--
-- A vendor's ordering method — Ariba, Email, Website to start — picked from a list each
-- site edits for itself, like the supplies' Unit of measure and Category lists (033):
-- the list is supply_options kind 'order_method', the vendor stores the chosen text, a
-- rename renames it on the site's vendors, and one in use can't be removed
-- (server/utils/supplyOptions.ts). Optional: existing vendors start with none.
--
-- Lists are now seeded one kind at a time — sites.supply_option_kinds_seeded names the
-- lists a site has had filled — so a site whose UofM and Category lists already exist
-- still gets the new list's defaults, and a list someone emptied never refills. The one
-- data change (marking the lists 033 already filled) runs once, behind the
-- _data_backfills marker. Additive; multi-team safe; the CHECK widening is guarded.
ALTER TABLE supply_vendors ADD COLUMN IF NOT EXISTS order_method text;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supply_vendors_order_method_length') THEN
    ALTER TABLE supply_vendors ADD CONSTRAINT supply_vendors_order_method_length
      CHECK (order_method IS NULL OR length(order_method) BETWEEN 1 AND 60);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supply_options_kind' AND pg_get_constraintdef(oid) LIKE '%order_method%') THEN
    ALTER TABLE supply_options DROP CONSTRAINT IF EXISTS supply_options_kind;
    ALTER TABLE supply_options ADD CONSTRAINT supply_options_kind CHECK (kind IN ('uom', 'category', 'order_method'));
  END IF;
END $$;

ALTER TABLE sites ADD COLUMN IF NOT EXISTS supply_option_kinds_seeded text[] NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS _data_backfills (key text PRIMARY KEY, applied_at timestamptz DEFAULT now());
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM _data_backfills WHERE key = '041-option-kinds-seeded') THEN
    UPDATE sites SET supply_option_kinds_seeded = ARRAY['uom', 'category'] WHERE supply_options_seeded;
    INSERT INTO _data_backfills (key) VALUES ('041-option-kinds-seeded');
  END IF;
END $$;
