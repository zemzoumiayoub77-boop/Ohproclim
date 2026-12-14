-- Migration 0010: employees (admin › Employés). Additive only: new tables.
--
--  * employees: one card per person (technician, helper…), with the pay for
--    one day of work, in centimes. A card can be set inactive (left the
--    company): its history stays.
--  * employee_days: the attendance, one row per person and day: worked a full
--    day, half a day, or absent. A day with no row is simply not recorded.
--    The day's pay is copied into the row when it is recorded, so changing
--    someone's daily pay never changes what past days were worth.
--  * employee_payments: money given to the person (advance or pay), to show
--    what is still owed.
-- Deleting an employee deletes their days and payments (ON DELETE CASCADE).

CREATE TABLE employees (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  role        TEXT    NOT NULL DEFAULT '' CHECK (length(role) <= 60),
  phone       TEXT    NOT NULL DEFAULT '' CHECK (length(phone) <= 30),
  daily_rate  INTEGER NOT NULL DEFAULT 0 CHECK (daily_rate BETWEEN 0 AND 10000000),
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  notes       TEXT    NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE employee_days (
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  day         TEXT    NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  status      TEXT    NOT NULL CHECK (status IN ('full', 'half', 'absent')),
  rate        INTEGER NOT NULL DEFAULT 0 CHECK (rate BETWEEN 0 AND 10000000),
  note        TEXT    NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (employee_id, day)
);
CREATE INDEX idx_employee_days_day ON employee_days(day);

CREATE TABLE employee_payments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  day         TEXT    NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  amount      INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 100000000),
  kind        TEXT    NOT NULL CHECK (kind IN ('advance', 'pay')),
  note        TEXT    NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_employee_payments_emp ON employee_payments(employee_id, day);
