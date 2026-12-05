-- Migration 0005: admin notifications and Web Push (v3, admin PWA).
-- Additive only: no existing table or row is changed.
--
--  * admin_notifications: the notification centre of /admin. One row per
--    event (new quote request, new review, system problem). The text is
--    generic: it never contains the customer's name, phone or message; the
--    director opens the protected admin page to see the details.
--    dedupe_key (e.g. "quote:42") is unique: the same event can never create
--    two notifications or two pushes.
--    push_* columns record what really happened when the push was sent
--    (accepted by the push service, failed, or no device registered).
--  * push_subscriptions: the director's devices (phone, computer) that
--    accepted notifications. endpoint + keys are what the browser gives;
--    they are not personal data of customers. Invalid subscriptions
--    (push service answers 404/410) are deactivated, never kept active.
--  * notification_settings: which events are pushed to the devices (the
--    notification centre always records every event).

CREATE TABLE admin_notifications (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  type               TEXT    NOT NULL CHECK (type IN ('quote','review','contact','system')),
  title              TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  body               TEXT    NOT NULL CHECK (length(body) <= 300),
  target_url         TEXT    NOT NULL CHECK (target_url LIKE '/admin%' AND length(target_url) <= 200),
  related_record_id  INTEGER,
  dedupe_key         TEXT    NOT NULL UNIQUE CHECK (length(dedupe_key) BETWEEN 1 AND 120),
  created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  read_at            TEXT,
  push_status        TEXT    NOT NULL DEFAULT 'pending' CHECK (push_status IN ('pending','sent','partial','failed','no_device','disabled')),
  push_sent          INTEGER NOT NULL DEFAULT 0,
  push_failed        INTEGER NOT NULL DEFAULT 0,
  push_attempted_at  TEXT
);
CREATE INDEX idx_admin_notifications_created ON admin_notifications (created_at DESC);
CREATE INDEX idx_admin_notifications_unread ON admin_notifications (read_at) WHERE read_at IS NULL;

CREATE TABLE push_subscriptions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint      TEXT    NOT NULL UNIQUE CHECK (endpoint LIKE 'http%' AND length(endpoint) <= 1024),
  p256dh        TEXT    NOT NULL CHECK (length(p256dh) BETWEEN 80 AND 100),
  auth          TEXT    NOT NULL CHECK (length(auth) BETWEEN 16 AND 30),
  device_label  TEXT    NOT NULL DEFAULT '' CHECK (length(device_label) <= 80),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  last_used_at  TEXT,
  last_status   INTEGER,
  failures      INTEGER NOT NULL DEFAULT 0,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1))
);
CREATE INDEX idx_push_subscriptions_active ON push_subscriptions (is_active);

CREATE TABLE notification_settings (
  type          TEXT    PRIMARY KEY CHECK (type IN ('quote','review','contact','system')),
  push_enabled  INTEGER NOT NULL DEFAULT 1 CHECK (push_enabled IN (0,1))
);
INSERT INTO notification_settings (type, push_enabled) VALUES ('quote', 1), ('review', 1), ('contact', 1), ('system', 1);
