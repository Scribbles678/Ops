-- 048: Site Metrics — what the attrition rate covers (Dec 2026, docs/SITE-METRICS.md).
--
--   sites.attrition_over   'last_12_months' (the default) or 'year_to_date', set by a Super
--                          Admin in Site Metrics → Settings. The rate is the people who left
--                          in it ÷ the average headcount, and is what the goal is compared
--                          with. Until now one month was scaled up to a year.
--
-- Additive, re-run safe: every site starts on the last 12 months.
ALTER TABLE sites ADD COLUMN IF NOT EXISTS attrition_over text NOT NULL DEFAULT 'last_12_months'
  CONSTRAINT sites_attrition_over CHECK (attrition_over IN ('last_12_months', 'year_to_date'));
