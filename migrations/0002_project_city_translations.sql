-- Migration 0002: localized city names for projects.
-- `projects.city` stays the reference (French/Latin spelling); AR/EN are
-- optional and fall back to `city` when empty.
ALTER TABLE projects ADD COLUMN city_ar TEXT NOT NULL DEFAULT '' CHECK (length(city_ar) <= 80);
ALTER TABLE projects ADD COLUMN city_en TEXT NOT NULL DEFAULT '' CHECK (length(city_en) <= 80);
