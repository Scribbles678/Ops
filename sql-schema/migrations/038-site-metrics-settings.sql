-- 038: Site Metrics settings (Oct 2026), set by a Super Admin on the Site Metrics page.
--
--   sites.attrition_counts    who counts toward attrition: 'employees' (the default),
--                             'contractors' or 'both'. People not counted still show
--                             under "Who left", marked not counted.
--   sites.goal_unplanned_pct  unplanned absence above this % shows amber (NULL = no goal)
--   sites.goal_attrition_pct  attrition above this % a year shows amber (NULL = no goal)
--   teams.target_headcount    the people the team should have, employees and
--                             contractors together (NULL = no target)
--
-- Like 034's supply_count_weekday, a site's settings are columns on `sites`.
-- Additive: no goals and no targets until someone sets them.
ALTER TABLE sites ADD COLUMN IF NOT EXISTS attrition_counts text NOT NULL DEFAULT 'employees'
  CONSTRAINT sites_attrition_counts CHECK (attrition_counts IN ('employees', 'contractors', 'both'));
ALTER TABLE sites ADD COLUMN IF NOT EXISTS goal_unplanned_pct numeric(5,2)
  CONSTRAINT sites_goal_unplanned_pct CHECK (goal_unplanned_pct IS NULL OR goal_unplanned_pct BETWEEN 0 AND 100);
ALTER TABLE sites ADD COLUMN IF NOT EXISTS goal_attrition_pct numeric(6,2)
  CONSTRAINT sites_goal_attrition_pct CHECK (goal_attrition_pct IS NULL OR goal_attrition_pct BETWEEN 0 AND 1000);
ALTER TABLE teams ADD COLUMN IF NOT EXISTS target_headcount integer
  CONSTRAINT teams_target_headcount CHECK (target_headcount IS NULL OR target_headcount BETWEEN 0 AND 100000);
