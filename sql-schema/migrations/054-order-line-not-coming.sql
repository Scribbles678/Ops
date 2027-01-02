-- 054: one supply can be taken off an order that is on the way (Michael, Jan 2, 2027).
--
-- Until now an order could only be canceled whole. What a vendor can't send of one line moves
-- from qty_ordered to not_coming_qty, so it stops counting as on the way and can be ordered
-- again, while the order still says what was asked for. Written by updateOrder
-- (server/utils/supplyOrders.ts).
--
-- Additive: a column that starts at 0, and a CHECK that now allows a line to have nothing left
-- to come. No row is changed. docs/SUPPLIES.md → Orders
ALTER TABLE supply_order_lines ADD COLUMN IF NOT EXISTS not_coming_qty numeric(12,2) NOT NULL DEFAULT 0;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supply_order_lines_qty_left') THEN
    ALTER TABLE supply_order_lines ADD CONSTRAINT supply_order_lines_qty_left
      CHECK (qty_ordered >= 0 AND not_coming_qty >= 0 AND qty_ordered + not_coming_qty > 0);
  END IF;
END $$;
ALTER TABLE supply_order_lines DROP CONSTRAINT IF EXISTS supply_order_lines_qty;
