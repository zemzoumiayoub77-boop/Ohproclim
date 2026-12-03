-- Migration 0003: services editable from the admin (Phase 8).
--  * slug_en: URL slug of the Arabic and English pages (/ar|en/services/<slug_en>);
--    the French page keeps `slug`. NULL until filled (falls back to `slug`).
--  * included_*: "what is included" list, one item per line.
--  * body_* (existing) holds the introduction, paragraphs separated by a blank line.
ALTER TABLE services ADD COLUMN slug_en TEXT CHECK (slug_en IS NULL OR (slug_en GLOB '[a-z0-9]*' AND slug_en NOT GLOB '*[^a-z0-9-]*' AND length(slug_en) BETWEEN 2 AND 80));
ALTER TABLE services ADD COLUMN included_fr TEXT NOT NULL DEFAULT '' CHECK (length(included_fr) <= 3000);
ALTER TABLE services ADD COLUMN included_ar TEXT NOT NULL DEFAULT '' CHECK (length(included_ar) <= 3000);
ALTER TABLE services ADD COLUMN included_en TEXT NOT NULL DEFAULT '' CHECK (length(included_en) <= 3000);
CREATE UNIQUE INDEX idx_services_slug_en ON services (slug_en) WHERE slug_en IS NOT NULL;
