-- 045: Supplies — correct records and days the site is closed (Dec 2026, docs/SUPPLIES.md).
--
-- Additive: new columns (all NULL or defaulted) and one new, empty table. Re-run safe.
--
--   supply_count_lines.stock_on / stock_at   the day and moment the counted amount is TRUE
--       for. first_counted_on stays what it was (the On time / Late badge): a supply
--       counted again on Wednesday was still first counted on Monday, but its stock is
--       Wednesday's. Until now the Monday date was used for both.
--   supply_receipts.voided_*                 a delivery typed wrong is corrected, never
--       erased: the wrong row is voided with a reason and a right one written beside it.
--       Every read of what arrived skips voided rows.
--   request_id on orders and receipts        the page's own id for one press of a button,
--       so a save repeated after a lost reply is recorded once.
--   supply_order_suggestions.estimated       put on To order from the estimate between two
--       counts, not from a count.
--   supply_closed_days                       the site's holidays and shutdowns.
ALTER TABLE supply_count_lines ADD COLUMN IF NOT EXISTS stock_on date;
ALTER TABLE supply_count_lines ADD COLUMN IF NOT EXISTS stock_at timestamptz;

ALTER TABLE supply_receipts ADD COLUMN IF NOT EXISTS voided_at timestamptz;
ALTER TABLE supply_receipts ADD COLUMN IF NOT EXISTS voided_by uuid REFERENCES user_profiles(id) ON DELETE SET NULL;
ALTER TABLE supply_receipts ADD COLUMN IF NOT EXISTS voided_by_name text;
ALTER TABLE supply_receipts ADD COLUMN IF NOT EXISTS void_reason text;
ALTER TABLE supply_receipts ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE supply_orders ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE supply_order_suggestions ADD COLUMN IF NOT EXISTS estimated boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS supply_orders_request_key ON supply_orders (site_id, request_id) WHERE request_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS supply_receipts_request_key ON supply_receipts (line_id, request_id) WHERE request_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supply_receipts_void') THEN
    ALTER TABLE supply_receipts ADD CONSTRAINT supply_receipts_void
      CHECK ((voided_at IS NULL) = (void_reason IS NULL) AND (void_reason IS NULL OR length(void_reason) BETWEEN 1 AND 500));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS supply_closed_days (
  site_id         uuid        NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  day             date        NOT NULL,
  name            text        NOT NULL,
  created_by      uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_by_name text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supply_closed_days_pkey PRIMARY KEY (site_id, day),
  CONSTRAINT supply_closed_days_name_length CHECK (length(name) BETWEEN 1 AND 60)
);

-- Lines counted before this: their stock is the day they were first counted. The time is
-- known only when nobody changed the number afterwards — counted_at moves with every save,
-- so for a corrected line it is when it was corrected, and using it would hide a delivery
-- that came in between. Left NULL, that day's deliveries count on top, as before. Once, by
-- marker; lines an older version writes later are read by COALESCE (first_counted_on).
CREATE TABLE IF NOT EXISTS _data_backfills (key text PRIMARY KEY, applied_at timestamptz DEFAULT now());
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM _data_backfills WHERE key = '045-stock-on') THEN
    UPDATE supply_count_lines l
    SET stock_on = COALESCE(l.first_counted_on, c.count_date),
        stock_at = CASE WHEN (l.counted_at AT TIME ZONE COALESCE(
                       (SELECT t.timezone FROM teams t WHERE t.site_id = l.site_id ORDER BY t.name LIMIT 1),
                       'America/Chicago'))::date = COALESCE(l.first_counted_on, c.count_date)
                    AND NOT EXISTS (SELECT 1 FROM supply_log g WHERE g.site_id = l.site_id AND g.entity_id = l.count_id AND g.area = 'count'
                                      AND starts_with(g.summary, 'Changed the count of "' || s.name || '"')) THEN l.counted_at END
    FROM supply_counts c, supplies s
    WHERE s.id = l.supply_id AND c.id = l.count_id AND l.counted_qty IS NOT NULL AND l.stock_on IS NULL;
    INSERT INTO _data_backfills (key) VALUES ('045-stock-on');
  END IF;
END $$;
