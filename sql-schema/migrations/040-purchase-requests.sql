-- 040: purchase requests (Oct 2026, docs/SUPPLIES.md phase 6).
--
-- Supervisors and Team Leads ask the site's Supplies Coordinator to buy something
-- (item, product link, quantity, optional price each, needed-by date, what it's for).
-- The coordinator — or a supervisor covering — marks it Ordered (with the date it's due,
-- if known), then Received, or Declines it with a reason. Site-wide like the rest of
-- Supplies; the requester's team is kept for the record. Never deleted. Every step goes
-- into the Supplies change log, which therefore learns the area 'request' and the
-- actions 'order' and 'decline'.
--
-- Additive; multi-team safe. The two CHECK widenings are guarded, so a re-run is a no-op.
CREATE TABLE IF NOT EXISTS purchase_requests (
  id                uuid          NOT NULL DEFAULT gen_random_uuid(),
  site_id           uuid          NOT NULL,
  team_id           uuid,
  team_name         text,
  requested_by      uuid,
  requested_by_name text          NOT NULL,
  item              text          NOT NULL,
  link              text,
  quantity          numeric(12,2) NOT NULL,
  price_each        numeric(12,2),
  need_by           date          NOT NULL,
  reason            text          NOT NULL,
  status            text          NOT NULL DEFAULT 'submitted',
  ordered_on        date,
  expected_on       date,
  received_on       date,
  declined_on       date,
  decline_reason    text,
  handled_by        uuid,
  handled_by_name   text,
  created_at        timestamptz   NOT NULL DEFAULT now(),
  updated_at        timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT purchase_requests_pkey PRIMARY KEY (id),
  CONSTRAINT purchase_requests_site_fkey FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE RESTRICT,
  CONSTRAINT purchase_requests_team_fkey FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL,
  CONSTRAINT purchase_requests_requester_fkey FOREIGN KEY (requested_by) REFERENCES user_profiles(id) ON DELETE SET NULL,
  CONSTRAINT purchase_requests_handler_fkey FOREIGN KEY (handled_by) REFERENCES user_profiles(id) ON DELETE SET NULL,
  CONSTRAINT purchase_requests_item_length CHECK (length(item) BETWEEN 1 AND 200),
  CONSTRAINT purchase_requests_link_length CHECK (link IS NULL OR length(link) <= 1000),
  CONSTRAINT purchase_requests_quantity CHECK (quantity > 0),
  CONSTRAINT purchase_requests_price CHECK (price_each IS NULL OR price_each >= 0),
  CONSTRAINT purchase_requests_reason_length CHECK (length(reason) BETWEEN 1 AND 1000),
  CONSTRAINT purchase_requests_status CHECK (status IN ('submitted', 'ordered', 'received', 'declined')),
  -- The dates follow the status, so a row can't claim a state it never reached. (A declined
  -- request may or may not have been ordered first.)
  CONSTRAINT purchase_requests_ordered CHECK (status = 'declined' OR (status IN ('ordered', 'received')) = (ordered_on IS NOT NULL)),
  CONSTRAINT purchase_requests_received CHECK ((status = 'received') = (received_on IS NOT NULL)),
  CONSTRAINT purchase_requests_declined CHECK ((status = 'declined') = (declined_on IS NOT NULL AND decline_reason IS NOT NULL)),
  CONSTRAINT purchase_requests_decline_length CHECK (decline_reason IS NULL OR length(decline_reason) BETWEEN 1 AND 500)
);
CREATE INDEX IF NOT EXISTS idx_purchase_requests_site_status ON purchase_requests (site_id, status, need_by);
CREATE INDEX IF NOT EXISTS idx_purchase_requests_requester ON purchase_requests (requested_by, created_at DESC);

-- The first version of this file (dev databases only) made a declined request unable to
-- keep its order date; replace that rule where it's still the old one.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_requests_ordered' AND pg_get_constraintdef(oid) NOT LIKE '%declined%') THEN
    ALTER TABLE purchase_requests DROP CONSTRAINT purchase_requests_ordered;
    ALTER TABLE purchase_requests ADD CONSTRAINT purchase_requests_ordered
      CHECK (status = 'declined' OR (status IN ('ordered', 'received')) = (ordered_on IS NOT NULL));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supply_log_area' AND pg_get_constraintdef(oid) LIKE '%request%') THEN
    ALTER TABLE supply_log DROP CONSTRAINT IF EXISTS supply_log_area;
    ALTER TABLE supply_log ADD CONSTRAINT supply_log_area
      CHECK (area IN ('supply', 'vendor', 'count', 'order', 'settings', 'request'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supply_log_action' AND pg_get_constraintdef(oid) LIKE '%decline%') THEN
    ALTER TABLE supply_log DROP CONSTRAINT IF EXISTS supply_log_action;
    ALTER TABLE supply_log ADD CONSTRAINT supply_log_action
      CHECK (action IN ('add', 'edit', 'delete', 'complete', 'receive', 'close', 'order', 'decline'));
  END IF;
END $$;
