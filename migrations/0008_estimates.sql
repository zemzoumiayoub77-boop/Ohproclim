-- Migration 0008: devis (estimates) made in /admin, before the invoice.
-- Additive only: a new table and a new nullable column on invoices.
--
--  * Same content as an invoice (client, supplies and labour lines, VAT,
--    totals in centimes), numbered D-<year>-001, 002… and valid until a date.
--  * status: pending (en attente), accepted (accepté), refused (refusé).
--  * quote_id: the request from the website it answers (if any);
--    invoice_id: the invoice made from it (if any). invoices.estimate_id is
--    the same link seen from the invoice.

CREATE TABLE estimates (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  year            INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  seq             INTEGER NOT NULL CHECK (seq >= 1),
  number          TEXT    NOT NULL UNIQUE CHECK (length(number) BETWEEN 1 AND 30),
  issue_date      TEXT    NOT NULL CHECK (issue_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  valid_until     TEXT    NOT NULL DEFAULT '' CHECK (valid_until = '' OR valid_until GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  client_name     TEXT    NOT NULL CHECK (length(client_name) BETWEEN 1 AND 120),
  client_address  TEXT    NOT NULL DEFAULT '' CHECK (length(client_address) <= 300),
  client_phone    TEXT    NOT NULL DEFAULT '' CHECK (length(client_phone) <= 30),
  client_email    TEXT    NOT NULL DEFAULT '' CHECK (length(client_email) <= 254),
  client_ice      TEXT    NOT NULL DEFAULT '' CHECK (length(client_ice) <= 20),
  subject         TEXT    NOT NULL DEFAULT '' CHECK (length(subject) <= 200),
  lines           TEXT    NOT NULL CHECK (json_valid(lines) AND length(lines) <= 40000),
  tva_rate        REAL    NOT NULL CHECK (tva_rate >= 0 AND tva_rate <= 100),
  total_ht        INTEGER NOT NULL CHECK (total_ht >= 0),
  total_tva       INTEGER NOT NULL CHECK (total_tva >= 0),
  total_ttc       INTEGER NOT NULL CHECK (total_ttc >= 0),
  payment_terms   TEXT    NOT NULL DEFAULT '' CHECK (length(payment_terms) <= 200),
  notes           TEXT    NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  status          TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','refused')),
  quote_id        INTEGER,
  client_id       INTEGER,
  invoice_id      INTEGER,
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (year, seq)
);
CREATE INDEX idx_estimates_client ON estimates (client_id);

ALTER TABLE invoices ADD COLUMN estimate_id INTEGER;
