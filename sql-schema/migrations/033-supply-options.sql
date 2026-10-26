-- 033: each site's own dropdown lists for supplies (Oct 2026, docs/SUPPLIES.md).
--
-- The Unit of measure and Category dropdowns in the supply window were fixed lists in
-- the code. Michael asked to add and edit them himself (Supplies → Settings), so each
-- site now keeps its own lists here. A supply still stores the chosen text
-- (supplies.uom / supplies.category); renaming an option renames it on every supply
-- that uses it, and an option in use can't be removed (server/utils/supplyOptions.ts).
--
-- Additive, and no data change here: a site's lists are filled the first time they
-- are needed — with the defaults in utils/supplyOptions.ts plus whatever its supplies
-- already use — and sites.supply_options_seeded marks that done, so an option someone
-- removed never comes back.
CREATE TABLE IF NOT EXISTS supply_options (
  id         uuid        NOT NULL DEFAULT gen_random_uuid(),
  site_id    uuid        NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  kind       text        NOT NULL,
  name       text        NOT NULL,
  sort_order integer     NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supply_options_pkey PRIMARY KEY (id),
  CONSTRAINT supply_options_kind CHECK (kind IN ('uom', 'category')),
  CONSTRAINT supply_options_name_length CHECK (length(name) BETWEEN 1 AND 60)
);

-- One "each" per site and list, however it's typed.
CREATE UNIQUE INDEX IF NOT EXISTS supply_options_site_kind_name_key ON supply_options (site_id, kind, lower(name));

ALTER TABLE sites ADD COLUMN IF NOT EXISTS supply_options_seeded boolean NOT NULL DEFAULT false;
