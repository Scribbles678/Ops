-- 044: "Who is it for?" on purchase requests (Oct 2026, docs/SUPPLIES.md; Michael asked).
--
-- The person a requested item is for, so the coordinator knows who to hand it to when it
-- arrives. The request form fills in the requester's own name and requires it
-- (server/utils/supplyRequests.ts); requests made before this have none. Additive;
-- multi-team safe.
ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS requested_for text;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_requests_requested_for_length') THEN
    ALTER TABLE purchase_requests ADD CONSTRAINT purchase_requests_requested_for_length
      CHECK (requested_for IS NULL OR length(requested_for) BETWEEN 1 AND 120);
  END IF;
END $$;
