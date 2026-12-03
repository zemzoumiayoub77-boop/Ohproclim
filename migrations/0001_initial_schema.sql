-- O&H PRO CLIM v2: initial schema (Cloudflare D1 / SQLite)
-- Migration 0001. Apply with:  npm run db:migrate:local   (or :remote)
--
-- Conventions
--  * Explicit language columns: *_fr, *_ar, *_en.
--  * Timestamps: ISO-8601 UTC text 'YYYY-MM-DDTHH:MM:SSZ'.
--  * updated_at is maintained by AFTER UPDATE triggers.
--  * Publication: status column ('draft' | 'published' ...), checked by CHECK.
--  * D1 enforces foreign keys by default.

-- ---------------------------------------------------------------------------
-- services
-- ---------------------------------------------------------------------------
CREATE TABLE services (
  id               INTEGER PRIMARY KEY,
  slug             TEXT    NOT NULL UNIQUE CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*' AND length(slug) BETWEEN 2 AND 80),
  category         TEXT    NOT NULL CHECK (category IN ('installation','maintenance','repair','residential','commercial','ventilation','other')),
  icon             TEXT,                       -- Lucide icon name, e.g. 'snowflake'
  title_fr         TEXT    NOT NULL CHECK (length(title_fr) BETWEEN 1 AND 120),
  title_ar         TEXT    NOT NULL DEFAULT '' CHECK (length(title_ar) <= 120),
  title_en         TEXT    NOT NULL DEFAULT '' CHECK (length(title_en) <= 120),
  summary_fr       TEXT    NOT NULL DEFAULT '' CHECK (length(summary_fr) <= 400),
  summary_ar       TEXT    NOT NULL DEFAULT '' CHECK (length(summary_ar) <= 400),
  summary_en       TEXT    NOT NULL DEFAULT '' CHECK (length(summary_en) <= 400),
  body_fr          TEXT    NOT NULL DEFAULT '' CHECK (length(body_fr) <= 8000),
  body_ar          TEXT    NOT NULL DEFAULT '' CHECK (length(body_ar) <= 8000),
  body_en          TEXT    NOT NULL DEFAULT '' CHECK (length(body_en) <= 8000),
  cover_image_key  TEXT,                       -- R2 key in the MEDIA bucket
  sort_order       INTEGER NOT NULL DEFAULT 0,
  status           TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_services_status_order ON services (status, sort_order);

-- ---------------------------------------------------------------------------
-- projects (réalisations)
-- ---------------------------------------------------------------------------
CREATE TABLE projects (
  id               INTEGER PRIMARY KEY,
  slug             TEXT    NOT NULL UNIQUE CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*' AND length(slug) BETWEEN 2 AND 100),
  title_fr         TEXT    NOT NULL CHECK (length(title_fr) BETWEEN 1 AND 140),
  title_ar         TEXT    NOT NULL DEFAULT '' CHECK (length(title_ar) <= 140),
  title_en         TEXT    NOT NULL DEFAULT '' CHECK (length(title_en) <= 140),
  summary_fr       TEXT    NOT NULL DEFAULT '' CHECK (length(summary_fr) <= 1000),
  summary_ar       TEXT    NOT NULL DEFAULT '' CHECK (length(summary_ar) <= 1000),
  summary_en       TEXT    NOT NULL DEFAULT '' CHECK (length(summary_en) <= 1000),
  city             TEXT    NOT NULL CHECK (length(city) BETWEEN 1 AND 80),
  -- 'YYYY', 'YYYY-MM' or 'YYYY-MM-DD' (legacy projects only know the year)
  project_date     TEXT    CHECK (project_date IS NULL OR project_date GLOB '[12][0-9][0-9][0-9]' OR project_date GLOB '[12][0-9][0-9][0-9]-[01][0-9]' OR project_date GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  service_id       INTEGER REFERENCES services(id) ON DELETE SET NULL,
  client_name      TEXT    CHECK (client_name IS NULL OR length(client_name) <= 120),  -- only with documented authorisation (D3)
  cover_image_id   INTEGER REFERENCES project_images(id) ON DELETE SET NULL,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  status           TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  legacy_ref       TEXT    UNIQUE,             -- Firestore document id (migration traceability)
  published_at     TEXT,
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_projects_status_order ON projects (status, sort_order, project_date DESC);
CREATE INDEX idx_projects_service      ON projects (service_id);

-- ---------------------------------------------------------------------------
-- project_images
-- ---------------------------------------------------------------------------
CREATE TABLE project_images (
  id               INTEGER PRIMARY KEY,
  project_id       INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  r2_key           TEXT    NOT NULL UNIQUE CHECK (r2_key LIKE 'projects/%' AND length(r2_key) <= 300),
  mime             TEXT    NOT NULL CHECK (mime IN ('image/webp','image/jpeg','image/avif')),
  width            INTEGER NOT NULL CHECK (width  BETWEEN 1 AND 10000),
  height           INTEGER NOT NULL CHECK (height BETWEEN 1 AND 10000),
  bytes            INTEGER NOT NULL CHECK (bytes  BETWEEN 1 AND 5242880),  -- 5 MiB hard cap
  alt_fr           TEXT    NOT NULL DEFAULT '' CHECK (length(alt_fr) <= 200),
  alt_ar           TEXT    NOT NULL DEFAULT '' CHECK (length(alt_ar) <= 200),
  alt_en           TEXT    NOT NULL DEFAULT '' CHECK (length(alt_en) <= 200),
  sort_order       INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_project_images_project ON project_images (project_id, sort_order);

-- ---------------------------------------------------------------------------
-- testimonials (customer reviews): published immediately (brief, Phase 6)
-- ---------------------------------------------------------------------------
CREATE TABLE testimonials (
  id               INTEGER PRIMARY KEY,
  name             TEXT    NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 60),
  city             TEXT    CHECK (city IS NULL OR length(city) BETWEEN 1 AND 60),   -- optional (D5)
  rating           INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body             TEXT    NOT NULL CHECK (length(trim(body)) BETWEEN 10 AND 800),
  lang             TEXT    NOT NULL DEFAULT 'fr' CHECK (lang IN ('fr','ar','en')),
  status           TEXT    NOT NULL DEFAULT 'published' CHECK (status IN ('published','hidden')),
  source           TEXT    NOT NULL DEFAULT 'web' CHECK (source IN ('web','legacy','admin')),
  content_hash     TEXT    NOT NULL UNIQUE,    -- SHA-256 of normalised name+body: blocks duplicates
  ip_hash          TEXT,                       -- salted SHA-256 of client IP, never the raw IP
  legacy_ref       TEXT    UNIQUE,
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),  -- submission date
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_testimonials_status_created ON testimonials (status, created_at DESC);
CREATE INDEX idx_testimonials_ip_created     ON testimonials (ip_hash, created_at);

-- ---------------------------------------------------------------------------
-- quote_requests (devis): private, admin-only
-- ---------------------------------------------------------------------------
CREATE TABLE quote_requests (
  id               INTEGER PRIMARY KEY,
  full_name        TEXT    NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 100),
  phone            TEXT    NOT NULL CHECK (length(phone) BETWEEN 6 AND 25),
  city             TEXT    NOT NULL CHECK (length(city) BETWEEN 1 AND 80),
  service_id       INTEGER REFERENCES services(id) ON DELETE SET NULL,
  service_label    TEXT    NOT NULL DEFAULT '' CHECK (length(service_label) <= 140),  -- snapshot at submission
  description      TEXT    NOT NULL CHECK (length(trim(description)) BETWEEN 5 AND 3000),
  attachment_key   TEXT    CHECK (attachment_key IS NULL OR attachment_key LIKE 'quotes/%'),  -- PRIVATE bucket
  attachment_mime  TEXT    CHECK (attachment_mime IS NULL OR attachment_mime IN ('image/webp','image/jpeg','image/png')),
  lang             TEXT    NOT NULL DEFAULT 'fr' CHECK (lang IN ('fr','ar','en')),
  status           TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','done','archived')),
  admin_note       TEXT    NOT NULL DEFAULT '' CHECK (length(admin_note) <= 2000),
  ip_hash          TEXT,
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_quote_requests_status_created ON quote_requests (status, created_at DESC);
CREATE INDEX idx_quote_requests_ip_created     ON quote_requests (ip_hash, created_at);

-- ---------------------------------------------------------------------------
-- faqs
-- ---------------------------------------------------------------------------
CREATE TABLE faqs (
  id               INTEGER PRIMARY KEY,
  question_fr      TEXT    NOT NULL CHECK (length(question_fr) BETWEEN 1 AND 300),
  question_ar      TEXT    NOT NULL DEFAULT '' CHECK (length(question_ar) <= 300),
  question_en      TEXT    NOT NULL DEFAULT '' CHECK (length(question_en) <= 300),
  answer_fr        TEXT    NOT NULL CHECK (length(answer_fr) BETWEEN 1 AND 3000),
  answer_ar        TEXT    NOT NULL DEFAULT '' CHECK (length(answer_ar) <= 3000),
  answer_en        TEXT    NOT NULL DEFAULT '' CHECK (length(answer_en) <= 3000),
  sort_order       INTEGER NOT NULL DEFAULT 0,
  status           TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_faqs_status_order ON faqs (status, sort_order);

-- ---------------------------------------------------------------------------
-- company_settings: key/value; value is JSON (string, or {fr,ar,en} object)
-- Empty/absent = "pending" (D7): never invented.
-- ---------------------------------------------------------------------------
CREATE TABLE company_settings (
  key              TEXT    PRIMARY KEY CHECK (key GLOB '[a-z]*' AND key NOT GLOB '*[^a-z0-9_]*' AND length(key) <= 60),
  value            TEXT    NOT NULL CHECK (json_valid(value) AND length(value) <= 10000),
  updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- ---------------------------------------------------------------------------
-- rate_limits: fixed-window counters for public write endpoints
-- (used because the Workers Rate Limiting binding's Free-plan availability
--  is not confirmed; see CLOUDFLARE_FREE_PLAN_VERIFICATION.md)
-- ---------------------------------------------------------------------------
CREATE TABLE rate_limits (
  bucket           TEXT    PRIMARY KEY,        -- '<action>:<ip_hash>:<window_start>'
  count            INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  expires_at       INTEGER NOT NULL            -- unix seconds; expired rows are purged opportunistically
);
CREATE INDEX idx_rate_limits_expires ON rate_limits (expires_at);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
CREATE TRIGGER trg_services_updated AFTER UPDATE ON services FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN UPDATE services SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = NEW.id; END;

CREATE TRIGGER trg_projects_updated AFTER UPDATE ON projects FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN UPDATE projects SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = NEW.id; END;

CREATE TRIGGER trg_project_images_updated AFTER UPDATE ON project_images FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN UPDATE project_images SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = NEW.id; END;

CREATE TRIGGER trg_testimonials_updated AFTER UPDATE ON testimonials FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN UPDATE testimonials SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = NEW.id; END;

CREATE TRIGGER trg_quote_requests_updated AFTER UPDATE ON quote_requests FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN UPDATE quote_requests SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = NEW.id; END;

CREATE TRIGGER trg_faqs_updated AFTER UPDATE ON faqs FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN UPDATE faqs SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = NEW.id; END;

CREATE TRIGGER trg_company_settings_updated AFTER UPDATE ON company_settings FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN UPDATE company_settings SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE key = NEW.key; END;

-- Keep published_at in sync with project publication
CREATE TRIGGER trg_projects_published AFTER UPDATE OF status ON projects FOR EACH ROW
  WHEN NEW.status = 'published' AND OLD.status <> 'published'
BEGIN UPDATE projects SET published_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = NEW.id; END;

CREATE TRIGGER trg_projects_published_insert AFTER INSERT ON projects FOR EACH ROW
  WHEN NEW.status = 'published' AND NEW.published_at IS NULL
BEGIN UPDATE projects SET published_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = NEW.id; END;

-- A project's cover image must belong to that project
CREATE TRIGGER trg_projects_cover_check_upd BEFORE UPDATE OF cover_image_id ON projects FOR EACH ROW
  WHEN NEW.cover_image_id IS NOT NULL
   AND (SELECT project_id FROM project_images WHERE id = NEW.cover_image_id) IS NOT NEW.id
BEGIN SELECT RAISE(ABORT, 'cover_image_id must reference an image of the same project'); END;
