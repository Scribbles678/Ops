-- 030: the Supplies Coordinator role (Oct 2026).
--
-- Roles are boolean flags on user_profiles, exactly one per account (utils/roles.ts);
-- this adds the fifth:
--   is_supplies_coordinator  Supplies Coordinator — runs the site's supplies (weekly
--                            counts, orders, deliveries, purchase requests) and can
--                            reach nothing else in the app (docs/SUPPLIES.md)
--
-- No data change: every existing account gets false and keeps its role. The user
-- endpoints write all the flags together from flagsForRole, so the new one can't end
-- up beside another.
--
-- Additive and idempotent; safe to re-run.

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS is_supplies_coordinator boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN user_profiles.is_supplies_coordinator IS
  'Supplies Coordinator role. One of five exclusive role flags; see utils/roles.ts.';
