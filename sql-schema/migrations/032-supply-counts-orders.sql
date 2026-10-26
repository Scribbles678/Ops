-- 032: the weekly count, orders and receiving (Oct 2026, docs/SUPPLIES.md phase 4).
--
-- The coordinator (or a supervisor covering) counts every active supply once a week,
-- orders from vendors, and records what arrives. These rows are the record the
-- section's accountability and its metrics are built on, so nothing here is ever
-- silently removed: a finished count is locked, and an order that won't arrive is
-- CLOSED with a reason, never deleted.
--
--   supply_counts / supply_count_lines   one count per site per due date (the week's
--                                        Monday); a line per active supply with what was
--                                        expected and what was counted
--   supply_orders / supply_order_lines   an order to one vendor; each line keeps the
--                                        PRICE PAID, so spend stays right after a vendor
--                                        raises a price (Michael, Oct 25)
--   supply_receipts                      what arrived, line by line and dated; a partial
--                                        delivery leaves the rest open
--   supply_order_date_changes            every change to the arrival date the vendor
--                                        confirmed, so a slipping vendor is on record
--
-- Everything is keyed by site_id (migration 029) with same-site composite foreign keys,
-- like 024 does for teams. Additive: new tables, all empty, plus UNIQUE (id, site_id) on
-- supplies for those keys.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplies_id_site_key') THEN
    ALTER TABLE supplies ADD CONSTRAINT supplies_id_site_key UNIQUE (id, site_id);
  END IF;
END $$;

-- ---- The weekly count -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS supply_counts (
  id               uuid        NOT NULL DEFAULT gen_random_uuid(),
  site_id          uuid        NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
  due_date         date        NOT NULL,             -- the week's count day this count is for
  count_date       date        NOT NULL,             -- the site's date it was started (what "expected" is for)
  started_by       uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  started_by_name  text,
  started_at       timestamptz NOT NULL DEFAULT now(),
  finished_by      uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  finished_by_name text,
  finished_at      timestamptz,
  finished_on      date,                             -- the site's date it was finished; after due_date = late
  late_reason      text,
  CONSTRAINT supply_counts_pkey PRIMARY KEY (id),
  CONSTRAINT supply_counts_id_site_key UNIQUE (id, site_id),
  CONSTRAINT supply_counts_site_due_key UNIQUE (site_id, due_date),
  CONSTRAINT supply_counts_late_reason_length CHECK (late_reason IS NULL OR length(late_reason) <= 500)
);
-- One count in progress per site at a time.
CREATE UNIQUE INDEX IF NOT EXISTS supply_counts_one_open ON supply_counts (site_id) WHERE finished_at IS NULL;

CREATE TABLE IF NOT EXISTS supply_count_lines (
  id           uuid          NOT NULL DEFAULT gen_random_uuid(),
  site_id      uuid          NOT NULL,
  count_id     uuid          NOT NULL,
  supply_id    uuid          NOT NULL,
  expected_qty numeric(12,2),                         -- NULL: no earlier count, or no planning usage
  counted_qty  numeric(12,2),                         -- NULL: not counted yet
  note         text,
  counted_by   uuid          REFERENCES user_profiles(id) ON DELETE SET NULL,
  counted_at   timestamptz,
  CONSTRAINT supply_count_lines_pkey PRIMARY KEY (id),
  CONSTRAINT supply_count_lines_count_supply_key UNIQUE (count_id, supply_id),
  CONSTRAINT supply_count_lines_counted CHECK (counted_qty IS NULL OR counted_qty >= 0),
  CONSTRAINT supply_count_lines_note_length CHECK (note IS NULL OR length(note) <= 500),
  CONSTRAINT supply_count_lines_count_id_same_site
    FOREIGN KEY (count_id, site_id) REFERENCES supply_counts (id, site_id) ON DELETE CASCADE,
  CONSTRAINT supply_count_lines_supply_id_same_site
    FOREIGN KEY (supply_id, site_id) REFERENCES supplies (id, site_id) ON DELETE RESTRICT
);
-- "This supply's latest count" (expected amounts, usage seen).
CREATE INDEX IF NOT EXISTS idx_supply_count_lines_supply ON supply_count_lines (supply_id);

-- ---- Orders ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS supply_orders (
  id                uuid        NOT NULL DEFAULT gen_random_uuid(),
  site_id           uuid        NOT NULL REFERENCES sites(id) ON DELETE RESTRICT,
  vendor_id         uuid        NOT NULL,
  ordered_on        date        NOT NULL,
  po_number         text,
  confirmed_arrival date,                             -- NULL: the vendor hasn't confirmed a date yet
  notes             text,
  received_on       date,                             -- set when the last line has arrived in full
  closed_on         date,                             -- closed with what hadn't arrived written off
  closed_reason     text,
  closed_by         uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  closed_by_name    text,
  created_by        uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  created_by_name   text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supply_orders_pkey PRIMARY KEY (id),
  CONSTRAINT supply_orders_id_site_key UNIQUE (id, site_id),
  CONSTRAINT supply_orders_po_length CHECK (po_number IS NULL OR length(po_number) <= 80),
  CONSTRAINT supply_orders_notes_length CHECK (notes IS NULL OR length(notes) <= 1000),
  CONSTRAINT supply_orders_closed CHECK ((closed_on IS NULL) = (closed_reason IS NULL)),
  CONSTRAINT supply_orders_vendor_id_same_site
    FOREIGN KEY (vendor_id, site_id) REFERENCES supply_vendors (id, site_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_supply_orders_site ON supply_orders (site_id, ordered_on DESC);

CREATE TABLE IF NOT EXISTS supply_order_lines (
  id          uuid          NOT NULL DEFAULT gen_random_uuid(),
  site_id     uuid          NOT NULL,
  order_id    uuid          NOT NULL,
  supply_id   uuid          NOT NULL,
  qty_ordered numeric(12,2) NOT NULL,
  price_paid  numeric(12,4),                          -- per UofM; NULL = not known
  CONSTRAINT supply_order_lines_pkey PRIMARY KEY (id),
  CONSTRAINT supply_order_lines_id_site_key UNIQUE (id, site_id),
  CONSTRAINT supply_order_lines_order_supply_key UNIQUE (order_id, supply_id),
  CONSTRAINT supply_order_lines_qty CHECK (qty_ordered > 0),
  CONSTRAINT supply_order_lines_price CHECK (price_paid IS NULL OR price_paid >= 0),
  CONSTRAINT supply_order_lines_order_id_same_site
    FOREIGN KEY (order_id, site_id) REFERENCES supply_orders (id, site_id) ON DELETE CASCADE,
  CONSTRAINT supply_order_lines_supply_id_same_site
    FOREIGN KEY (supply_id, site_id) REFERENCES supplies (id, site_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_supply_order_lines_supply ON supply_order_lines (supply_id);

CREATE TABLE IF NOT EXISTS supply_receipts (
  id               uuid          NOT NULL DEFAULT gen_random_uuid(),
  site_id          uuid          NOT NULL,
  line_id          uuid          NOT NULL,
  supply_id        uuid          NOT NULL,
  qty              numeric(12,2) NOT NULL,
  received_on      date          NOT NULL,
  received_by      uuid          REFERENCES user_profiles(id) ON DELETE SET NULL,
  received_by_name text,
  created_at       timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT supply_receipts_pkey PRIMARY KEY (id),
  CONSTRAINT supply_receipts_qty CHECK (qty > 0),
  CONSTRAINT supply_receipts_line_id_same_site
    FOREIGN KEY (line_id, site_id) REFERENCES supply_order_lines (id, site_id) ON DELETE CASCADE,
  CONSTRAINT supply_receipts_supply_id_same_site
    FOREIGN KEY (supply_id, site_id) REFERENCES supplies (id, site_id) ON DELETE RESTRICT
);
-- "What arrived for this supply between two counts" (expected amounts, usage seen).
CREATE INDEX IF NOT EXISTS idx_supply_receipts_supply ON supply_receipts (supply_id, received_on);
CREATE INDEX IF NOT EXISTS idx_supply_receipts_line ON supply_receipts (line_id);

CREATE TABLE IF NOT EXISTS supply_order_date_changes (
  id              uuid        NOT NULL DEFAULT gen_random_uuid(),
  site_id         uuid        NOT NULL,
  order_id        uuid        NOT NULL,
  old_date        date,                               -- NULL: the first confirmation
  new_date        date,                               -- NULL: no longer confirmed
  changed_by      uuid        REFERENCES user_profiles(id) ON DELETE SET NULL,
  changed_by_name text,
  changed_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supply_order_date_changes_pkey PRIMARY KEY (id),
  CONSTRAINT supply_order_date_changes_order_id_same_site
    FOREIGN KEY (order_id, site_id) REFERENCES supply_orders (id, site_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_supply_order_date_changes_order ON supply_order_date_changes (order_id, changed_at);
