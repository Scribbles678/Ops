-- 031: vendors and supplies, entered by hand (Oct 2026, docs/SUPPLIES.md phase 3).
--
-- A site's supplies and the vendors they come from. Both belong to the SITE (migration
-- 029), shared by every team at it, and are read and written only through the
-- Supplies routes (getSiteFilter / getWriteSiteId). The coordinator or a supervisor
-- types them in on the Supplies page, the way teams, shifts and job functions are set
-- up — there is no import.
--
-- supply_changes keeps every change to a supply's min, max, daily usage, price and
-- whether it is active, with who made it and when: a quietly lowered minimum is exactly
-- what the section exists to show, and vendors raise prices. Rows are written in the
-- same transaction as the change.
--
-- Additive: three new tables, all empty. A site that has vendors or supplies can't be
-- deleted (ON DELETE RESTRICT), and a vendor that still has supplies can't either.
CREATE TABLE IF NOT EXISTS supply_vendors (
  id             uuid        NOT NULL DEFAULT gen_random_uuid(),
  site_id        uuid        NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
  name           text        NOT NULL,
  -- Typical business days from ordering to delivery; "order by" dates use it until the
  -- vendor has real orders to measure (docs/SUPPLIES.md, phase 5).
  lead_time_days integer,
  contact_name   text,
  contact_phone  text,
  contact_email  text,
  website        text,
  account_number text,
  is_active      boolean     NOT NULL DEFAULT true,
  created_by     uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supply_vendors_pkey PRIMARY KEY (id),
  CONSTRAINT supply_vendors_id_site_key UNIQUE (id, site_id),
  CONSTRAINT supply_vendors_lead_time CHECK (lead_time_days IS NULL OR lead_time_days BETWEEN 0 AND 365)
);

-- One "Box Vendor" per site however it's typed (the API says so first, with a 409).
CREATE UNIQUE INDEX IF NOT EXISTS supply_vendors_site_name_key ON supply_vendors (site_id, lower(name));

CREATE TABLE IF NOT EXISTS supplies (
  id                 uuid          NOT NULL DEFAULT gen_random_uuid(),
  site_id            uuid          NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
  vendor_id          uuid          NOT NULL,
  name               text          NOT NULL,
  description        text,
  vendor_part_number text,
  sap_part_number    text,
  category           text,
  uom                text          NOT NULL,           -- unit of measure: what min, max, MoQ, usage and price count in
  min_qty            numeric(12,2) NOT NULL,
  max_qty            numeric(12,2) NOT NULL,
  daily_usage        numeric(12,2),                    -- per working day; NULL = not known yet
  moq                numeric(12,2),                    -- minimum order quantity, in the UofM
  case_pack          numeric(12,2),                    -- UofM in one orderable pack
  price              numeric(12,4),                    -- per UofM
  is_active          boolean       NOT NULL DEFAULT true,
  created_by         uuid          REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_at         timestamptz   NOT NULL DEFAULT now(),
  updated_at         timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT supplies_pkey PRIMARY KEY (id),
  CONSTRAINT supplies_min_max CHECK (min_qty >= 0 AND max_qty >= min_qty),
  CONSTRAINT supplies_daily_usage CHECK (daily_usage IS NULL OR daily_usage >= 0),
  CONSTRAINT supplies_moq CHECK (moq IS NULL OR moq > 0),
  CONSTRAINT supplies_case_pack CHECK (case_pack IS NULL OR case_pack > 0),
  CONSTRAINT supplies_price CHECK (price IS NULL OR price >= 0),
  -- Its vendor is at the same site (the 024 rule, for sites).
  CONSTRAINT supplies_vendor_id_same_site
    FOREIGN KEY (vendor_id, site_id) REFERENCES supply_vendors (id, site_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS supplies_site_name_key ON supplies (site_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_supplies_vendor ON supplies (vendor_id);

CREATE TABLE IF NOT EXISTS supply_changes (
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  site_id         uuid        NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
  supply_id       uuid        NOT NULL REFERENCES supplies(id) ON DELETE CASCADE,
  field           text        NOT NULL,
  old_value       text,
  new_value       text,
  changed_by      uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  -- The name as it was, so a renamed or deleted account can't blur who did it.
  changed_by_name text,
  changed_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supply_changes_pkey PRIMARY KEY (id),
  CONSTRAINT supply_changes_field CHECK (field IN ('min_qty', 'max_qty', 'daily_usage', 'is_active', 'price'))
);

CREATE INDEX IF NOT EXISTS idx_supply_changes_supply ON supply_changes (supply_id, changed_at DESC);

-- A vendor's notes: anything else worth knowing about ordering from them (added to the
-- Add / Edit vendor window at Michael's request, Oct 25). Added here rather than in the
-- CREATE TABLE above so a database that already has supply_vendors gets it too.
ALTER TABLE supply_vendors ADD COLUMN IF NOT EXISTS notes text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supply_vendors_notes_length') THEN
    ALTER TABLE supply_vendors
      ADD CONSTRAINT supply_vendors_notes_length CHECK (notes IS NULL OR length(notes) <= 1000);
  END IF;
END $$;

-- Price changes are history too (Michael, Oct 25: vendors raise prices). A database that
-- created supply_changes before 'price' was allowed gets the wider CHECK; one that
-- already allows it is left alone, so re-runs don't touch the table (as 026 does).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'supply_changes_field' AND pg_get_constraintdef(oid) LIKE '%''price''%'
  ) THEN
    ALTER TABLE supply_changes DROP CONSTRAINT IF EXISTS supply_changes_field;
    ALTER TABLE supply_changes ADD CONSTRAINT supply_changes_field
      CHECK (field IN ('min_qty', 'max_qty', 'daily_usage', 'is_active', 'price'));
  END IF;
END $$;
