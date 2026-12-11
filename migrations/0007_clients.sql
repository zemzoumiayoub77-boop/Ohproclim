-- Migration 0007: clients of the invoices (admin › Clients).
-- Additive only: a new table and a new nullable column; no row is changed
-- except invoices.client_id, filled for the invoices that already exist.
--
--  * A client is created (or completed) automatically when an invoice is
--    saved; the director can also add, edit and delete clients by hand.
--  * Each invoice keeps its own copy of the client details (an invoice must
--    not change when the client changes); client_id only links them.
--    Deleting a client never deletes or changes an invoice.

CREATE TABLE clients (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  phone       TEXT    NOT NULL DEFAULT '' CHECK (length(phone) <= 30),
  address     TEXT    NOT NULL DEFAULT '' CHECK (length(address) <= 300),
  email       TEXT    NOT NULL DEFAULT '' CHECK (length(email) <= 254),
  ice         TEXT    NOT NULL DEFAULT '' CHECK (length(ice) <= 20),
  notes       TEXT    NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_clients_name ON clients (name COLLATE NOCASE);

ALTER TABLE invoices ADD COLUMN client_id INTEGER;
CREATE INDEX idx_invoices_client ON invoices (client_id);

-- Clients of the invoices already made: one per name (the latest details).
INSERT INTO clients (name, phone, address, email, ice)
SELECT i.client_name, i.client_phone, i.client_address, i.client_email, i.client_ice
  FROM invoices i
 WHERE i.id = (SELECT MAX(j.id) FROM invoices j WHERE lower(trim(j.client_name)) = lower(trim(i.client_name)))
 ORDER BY i.id;
UPDATE invoices SET client_id = (SELECT c.id FROM clients c WHERE lower(trim(c.name)) = lower(trim(invoices.client_name)) ORDER BY c.id LIMIT 1);
