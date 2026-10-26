-- 035: the Site Manager role (Oct 2026).
--
-- A sixth role flag. For now a Site Manager has exactly a Supervisor's rights on the
-- teams they work in, plus Site Metrics (Supervisors see Site Metrics too). Kept as
-- its own role so managers are told apart from supervisors and can be given more
-- later without touching Supervisor accounts. utils/roles.ts is the one place that
-- says what each role may do; only a Super Admin makes someone a Site Manager.
--
-- Additive: every account starts false, so nobody's role changes on deploy.
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS is_site_manager boolean NOT NULL DEFAULT false;
