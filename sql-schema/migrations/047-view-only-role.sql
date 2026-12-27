-- 047: the View only role (Dec 2026, docs/ROLES.md).
--
-- A seventh role flag, and which pages each View only account may open, team by team.
-- Unlike the other roles, what it opens is picked per person: a row here is one tick in
-- Settings → Users. A row's team also says where the account may work (like user_teams
-- does for the other roles), and for the site-wide pages (Supplies, Site Metrics) the
-- site is that team's site. The app holds the list of pages (VIEW_PAGES in
-- utils/roles.ts), so adding one needs no migration; a page it doesn't know opens nothing.
--
-- View only accounts change nothing: server/middleware/auth.ts refuses every save.
--
-- Additive: every account starts false and the table starts empty, so nobody's access
-- changes on deploy. Deleting a team or an account removes its rows with it.
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS is_viewer boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS user_view_access (
  user_id    uuid        NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
  team_id    uuid        NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  page       text        NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_view_access_pkey PRIMARY KEY (user_id, team_id, page)
);

-- "Who can look at this team" (each team's user list).
CREATE INDEX IF NOT EXISTS idx_user_view_access_team ON user_view_access (team_id);
