-- Migration 0004: administrator action log (Phase 9).
-- One row per successful change made from /admin (who, what, when).
-- Read-only views (GET) are not logged. Rows older than 12 months are purged
-- automatically when a new action is logged. No customer data is copied here.
CREATE TABLE admin_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  email       TEXT    NOT NULL CHECK (length(email) <= 254),
  method      TEXT    NOT NULL CHECK (method IN ('POST','PUT','PATCH','DELETE')),
  path        TEXT    NOT NULL CHECK (length(path) <= 200),
  label       TEXT    NOT NULL CHECK (length(label) <= 120),
  status      INTEGER NOT NULL CHECK (status BETWEEN 100 AND 599)
);
CREATE INDEX idx_admin_log_created ON admin_log (created_at);
