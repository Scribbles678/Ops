-- 037: protected sick time, and planned vs unplanned time off (Oct 2026).
--
--   schedule_requests.is_protected_sick  the person asked to use protected sick time
--                                        (the request form). An approved one copies it
--                                        to the pto_days row it creates.
--   pto_days.is_protected_sick           the same on the row the schedule, the board and
--                                        Site Metrics read; also set by hand on the
--                                        schedule page's time-off and call-in windows.
--   pto_days.is_unplanned                for time off typed in on the schedule page:
--                                        true = same day with no notice, false = agreed
--                                        ahead. NULL = not recorded (every row before
--                                        this migration, and rows a request created).
--
-- How Site Metrics reads them (server/utils/siteMetrics.ts): a call-in is always
-- unplanned; a request is always planned; a hand-entered row is unplanned only when
-- is_unplanned is true. So rows from before this change count as planned unless they
-- are call-ins — the only history there is.
--
-- Additive: false / NULL for every existing row (constant defaults, no table rewrite).
ALTER TABLE schedule_requests ADD COLUMN IF NOT EXISTS is_protected_sick boolean NOT NULL DEFAULT false;
ALTER TABLE pto_days ADD COLUMN IF NOT EXISTS is_protected_sick boolean NOT NULL DEFAULT false;
ALTER TABLE pto_days ADD COLUMN IF NOT EXISTS is_unplanned boolean;
