-- Migration 0006: invoices (factures) made in /admin.
-- Additive only: no existing table or row is changed.
--
--  * One row per invoice. The number (e.g. F-2026-001) follows the year of
--    the invoice date and has no gap: it is given by the server when the
--    invoice is created and never changes. Only the LAST invoice of a year can
--    be deleted (a mistake just made); any other one is marked "cancelled".
--  * lines: JSON array of the invoice lines, each in one of two parts:
--    "fournitures" (supplies and equipment) or "main_oeuvre" (labour):
--    {"part","description","quantity","unit","unitPrice"}; unitPrice in
--    centimes of dirham (integer). Totals are recomputed by the server from
--    the lines at every save and stored in centimes.
--  * Invoice settings (default VAT rate, footer text: bank details, legal
--    identifiers) are stored in company_settings under the key "invoice".

CREATE TABLE invoices (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  year            INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  seq             INTEGER NOT NULL CHECK (seq >= 1),
  number          TEXT    NOT NULL UNIQUE CHECK (length(number) BETWEEN 1 AND 30),
  issue_date      TEXT    NOT NULL CHECK (issue_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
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
  status          TEXT    NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','paid','cancelled')),
  quote_id        INTEGER,
  created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (year, seq)
);
CREATE INDEX idx_invoices_issue_date ON invoices (issue_date);
