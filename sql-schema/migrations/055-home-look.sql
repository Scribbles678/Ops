-- 055: Home's background is kept on the account (Michael, Jan 2027).
--
-- home_look: {"scene", "color", "paused"} as the person chose it, so it is there on every
-- computer. NULL = never chosen: the first scene and color. The choices themselves are in
-- utils/homeScenes.ts, which also reads this, so one that is no longer offered falls back.
--
-- Additive: one empty column. docs/UI-STANDARD.md, "Home"
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS home_look jsonb;
