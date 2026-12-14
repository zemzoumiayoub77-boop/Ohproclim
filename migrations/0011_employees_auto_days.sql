-- Migration 0011: automatic attendance (admin › Employés). Additive only.
--
-- Every active employee counts a full day from Monday to Saturday without
-- the admin doing anything; Sunday is the day off. The admin only marks the
-- exceptions (absent, half day, or a Sunday worked).
--
-- The days are written in employee_days ("Journée", at the person's daily pay
-- of that moment) the next time an Employés page is opened. filled_until is
-- the last day already written that way, so a day the admin changed or
-- cleared is never written again.
--
-- People already in the table start being counted automatically from today:
-- their past days stay as they were recorded by hand.

ALTER TABLE employees ADD COLUMN filled_until TEXT NOT NULL DEFAULT '2000-01-01'
  CHECK (filled_until GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');

UPDATE employees SET filled_until = date('now', '-1 day');
