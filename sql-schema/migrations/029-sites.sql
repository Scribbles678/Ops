-- 029: sites — a site holds one or more teams (Oct 2026).
--
-- Until now a team was the only boundary: one team, one site. Some things belong to
-- the whole SITE, shared by every team working there — the first is Supplies
-- Management (docs/SUPPLIES.md): one supply room, one coordinator, one weekly count.
-- So teams now belong to a site. Only Supplies reads it so far; schedules, time off,
-- accounts and settings stay walled by team (server/utils/authorize.ts, getTeamFilter).
-- Supplies routes scope by the site of the session's team instead (getSiteFilter).
--
-- Additive: the table starts empty and every team's site_id starts NULL. Nothing is
-- guessed or backfilled — which teams share a site is a Super Admin's call, made in
-- Settings → Teams. A team with no site simply can't use Supplies yet. A site that
-- still has teams can't be deleted (ON DELETE RESTRICT; the API says so first).
CREATE TABLE IF NOT EXISTS sites (
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  name       text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sites_pkey PRIMARY KEY (id)
);

-- One "Memphis" however it's typed (server/utils/siteName.ts says so before this does).
CREATE UNIQUE INDEX IF NOT EXISTS sites_name_lower_key ON sites (lower(name));

ALTER TABLE teams ADD COLUMN IF NOT EXISTS site_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'teams_site_id_fkey') THEN
    ALTER TABLE teams
      ADD CONSTRAINT teams_site_id_fkey FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE RESTRICT;
  END IF;
END $$;

-- "Which teams are at this site" (the Supplies scope, and the Teams tab's counts).
CREATE INDEX IF NOT EXISTS idx_teams_site ON teams (site_id);
