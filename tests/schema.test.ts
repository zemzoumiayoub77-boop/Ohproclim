/**
 * D1 schema tests: applies every migration in /migrations to an in-memory
 * SQLite database (D1 is SQLite and enforces foreign keys by default) and
 * checks the constraints and triggers the application relies on.
 */
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const MIGRATIONS_DIR = join(import.meta.dirname, '..', 'migrations');

function freshDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()) {
    db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
  }
  return db;
}

let db: DatabaseSync;
beforeEach(() => {
  db = freshDb();
});

const insertService = (slug = 'installation-climatisation') =>
  db
    .prepare("INSERT INTO services (slug, category, title_fr) VALUES (?, 'installation', 'Installation') RETURNING id")
    .get(slug) as { id: number };

const insertProject = (slug = 'hotel-rabat', extra: Record<string, unknown> = {}) => {
  const cols = ['slug', 'title_fr', 'city', ...Object.keys(extra)];
  const vals = [slug, 'Hôtel, Rabat', 'Rabat', ...Object.values(extra)];
  return db
    .prepare(`INSERT INTO projects (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')}) RETURNING id`)
    .get(...(vals as never[])) as { id: number };
};

const insertImage = (projectId: number, key: string) =>
  db
    .prepare(
      "INSERT INTO project_images (project_id, r2_key, mime, width, height, bytes) VALUES (?, ?, 'image/webp', 1600, 1200, 180000) RETURNING id",
    )
    .get(projectId, key) as { id: number };

describe('schema', () => {
  it('creates the 7 required tables plus rate_limits', () => {
    const names = (db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name);
    for (const t of ['services', 'projects', 'project_images', 'testimonials', 'quote_requests', 'faqs', 'company_settings', 'rate_limits']) {
      expect(names).toContain(t);
    }
  });

  it('has an index on every foreign key used for lookups', () => {
    const idx = (db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all() as { name: string }[]).map((r) => r.name);
    expect(idx).toEqual(expect.arrayContaining(['idx_projects_service', 'idx_project_images_project', 'idx_testimonials_status_created']));
  });
});

describe('services & projects', () => {
  it('rejects invalid slugs and statuses', () => {
    expect(() => insertService('Bad Slug!')).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO services (slug, category, title_fr, status) VALUES ('ok-slug','installation','x','live')").run()).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO services (slug, category, title_fr) VALUES ('ok-slug','plumbing','x')").run()).toThrow(/CHECK/);
  });

  it('defaults new content to draft (nothing is published by accident)', () => {
    const { id } = insertProject();
    expect(db.prepare('SELECT status, published_at FROM projects WHERE id = ?').get(id)).toEqual({ status: 'draft', published_at: null });
  });

  it('accepts year-only, month and full project dates; rejects others', () => {
    insertProject('p-year', { project_date: '2023' });
    insertProject('p-month', { project_date: '2023-05' });
    insertProject('p-day', { project_date: '2023-05-17' });
    expect(() => insertProject('p-bad', { project_date: '17/05/2023' })).toThrow(/CHECK/);
  });

  it('sets published_at when a project is published', () => {
    const { id } = insertProject();
    db.prepare("UPDATE projects SET status = 'published' WHERE id = ?").run(id);
    const row = db.prepare('SELECT published_at FROM projects WHERE id = ?').get(id) as { published_at: string | null };
    expect(row.published_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    const { id: id2 } = insertProject('direct', { status: 'published' });
    expect((db.prepare('SELECT published_at FROM projects WHERE id = ?').get(id2) as { published_at: string | null }).published_at).not.toBeNull();
  });

  it('maintains updated_at automatically', () => {
    const { id } = insertProject();
    db.prepare("UPDATE projects SET updated_at = '2000-01-01T00:00:00Z' WHERE id = ?").run(id); // explicit value is kept
    expect((db.prepare('SELECT updated_at FROM projects WHERE id = ?').get(id) as { updated_at: string }).updated_at).toBe('2000-01-01T00:00:00Z');
    db.prepare("UPDATE projects SET city = 'Salé' WHERE id = ?").run(id); // normal edit refreshes it
    expect((db.prepare('SELECT updated_at FROM projects WHERE id = ?').get(id) as { updated_at: string }).updated_at).not.toBe('2000-01-01T00:00:00Z');
  });

  it('nulls project.service_id when its service is deleted', () => {
    const s = insertService();
    const p = insertProject('p1', { service_id: s.id });
    db.prepare('DELETE FROM services WHERE id = ?').run(s.id);
    expect((db.prepare('SELECT service_id FROM projects WHERE id = ?').get(p.id) as { service_id: number | null }).service_id).toBeNull();
  });

  it('rejects a project referencing a missing service (foreign keys on)', () => {
    expect(() => insertProject('p1', { service_id: 999 })).toThrow(/FOREIGN KEY/);
  });
});

describe('project_images', () => {
  it('cascades image rows when a project is deleted', () => {
    const p = insertProject();
    insertImage(p.id, 'projects/1/hotel-rabat-01.webp');
    insertImage(p.id, 'projects/1/hotel-rabat-02.webp');
    db.prepare('DELETE FROM projects WHERE id = ?').run(p.id);
    expect((db.prepare('SELECT count(*) AS n FROM project_images').get() as { n: number }).n).toBe(0);
  });

  it('restricts mime type, key prefix, size and uniqueness', () => {
    const p = insertProject();
    expect(() => db.prepare("INSERT INTO project_images (project_id, r2_key, mime, width, height, bytes) VALUES (?, 'projects/x.gif', 'image/gif', 10, 10, 10)").run(p.id)).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO project_images (project_id, r2_key, mime, width, height, bytes) VALUES (?, 'quotes/x.webp', 'image/webp', 10, 10, 10)").run(p.id)).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO project_images (project_id, r2_key, mime, width, height, bytes) VALUES (?, 'projects/big.webp', 'image/webp', 10, 10, 9999999)").run(p.id)).toThrow(/CHECK/);
    insertImage(p.id, 'projects/1/a.webp');
    expect(() => insertImage(p.id, 'projects/1/a.webp')).toThrow(/UNIQUE/);
  });

  it('only allows a cover image that belongs to the same project', () => {
    const a = insertProject('pa');
    const b = insertProject('pb');
    const imgA = insertImage(a.id, 'projects/a/1.webp');
    const imgB = insertImage(b.id, 'projects/b/1.webp');
    db.prepare('UPDATE projects SET cover_image_id = ? WHERE id = ?').run(imgA.id, a.id);
    expect(() => db.prepare('UPDATE projects SET cover_image_id = ? WHERE id = ?').run(imgB.id, a.id)).toThrow(/same project/);
    // deleting the cover image clears the reference
    db.prepare('DELETE FROM project_images WHERE id = ?').run(imgA.id);
    expect((db.prepare('SELECT cover_image_id FROM projects WHERE id = ?').get(a.id) as { cover_image_id: number | null }).cover_image_id).toBeNull();
  });
});

describe('testimonials', () => {
  const add = (o: { name?: string; city?: string | null; rating?: number; body?: string; hash?: string }) =>
    db
      .prepare('INSERT INTO testimonials (name, city, rating, body, content_hash) VALUES (?, ?, ?, ?, ?) RETURNING id, status, source')
      .get(o.name ?? 'Ghita', o.city === undefined ? 'Rabat' : o.city, o.rating ?? 5, o.body ?? 'Très bon travail, équipe soignée.', o.hash ?? 'h1');

  it('publishes immediately by default (business requirement)', () => {
    expect(add({})).toMatchObject({ status: 'published', source: 'web' });
  });

  it('makes city optional (D5)', () => {
    expect(() => add({ city: null })).not.toThrow();
  });

  it('enforces rating 1–5 and text length limits', () => {
    expect(() => add({ rating: 0, hash: 'a' })).toThrow(/CHECK/);
    expect(() => add({ rating: 6, hash: 'b' })).toThrow(/CHECK/);
    expect(() => add({ body: 'court', hash: 'c' })).toThrow(/CHECK/);
    expect(() => add({ body: 'x'.repeat(801), hash: 'd' })).toThrow(/CHECK/);
    expect(() => add({ name: ' ', hash: 'e' })).toThrow(/CHECK/);
  });

  it('blocks duplicate submissions via content_hash', () => {
    add({ hash: 'same' });
    expect(() => add({ hash: 'same' })).toThrow(/UNIQUE/);
  });

  it('only allows published / hidden', () => {
    const r = add({}) as { id: number };
    db.prepare("UPDATE testimonials SET status = 'hidden' WHERE id = ?").run(r.id);
    expect(() => db.prepare("UPDATE testimonials SET status = 'pending' WHERE id = ?").run(r.id)).toThrow(/CHECK/);
  });
});

describe('quote_requests', () => {
  it('defaults to status new and keeps attachments in the private prefix', () => {
    const r = db
      .prepare("INSERT INTO quote_requests (full_name, phone, city, description) VALUES ('Karim B.', '+212600000000', 'Rabat', 'Climatisation salon 25 m²') RETURNING status")
      .get();
    expect(r).toEqual({ status: 'new' });
    expect(() =>
      db.prepare("INSERT INTO quote_requests (full_name, phone, city, description, attachment_key) VALUES ('Karim B.', '+212600000000', 'Rabat', 'Climatisation', 'projects/leak.webp')").run(),
    ).toThrow(/CHECK/);
  });
});

describe('company_settings', () => {
  it('stores JSON values only', () => {
    db.prepare("INSERT INTO company_settings (key, value) VALUES ('phone_primary', '\"+212649811813\"')").run();
    db.prepare(`INSERT INTO company_settings (key, value) VALUES ('tagline', '{"fr":"a","ar":"b","en":"c"}')`).run();
    expect(() => db.prepare("INSERT INTO company_settings (key, value) VALUES ('email', 'not json')").run()).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO company_settings (key, value) VALUES ('Bad-Key', '1')").run()).toThrow(/CHECK/);
  });
});

describe('migrations', () => {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  const schemaOf = (d: DatabaseSync) =>
    (d.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all() as { sql: string | null }[]).map((r) => ({ ...r, sql: r.sql?.replace(/\s+/g, ' ') }));

  it('are numbered in order, without gaps or duplicates', () => {
    expect(files.map((f) => f.slice(0, 4))).toEqual(files.map((_, i) => String(i + 1).padStart(4, '0')));
  });

  it('upgrade a database that already holds data, one at a time, without losing anything', () => {
    // As production will be upgraded: each migration applied later, on top of real data.
    const d = new DatabaseSync(':memory:');
    d.exec('PRAGMA foreign_keys = ON;');
    d.exec(readFileSync(join(MIGRATIONS_DIR, files[0]!), 'utf8'));
    d.exec(`
      INSERT INTO services (slug, category, title_fr, status) VALUES ('installation-climatisation', 'installation', 'Installation', 'published');
      INSERT INTO projects (slug, title_fr, city, status, service_id) VALUES ('hotel-rabat', 'Hôtel, Rabat', 'Rabat', 'published', 1);
      INSERT INTO project_images (project_id, r2_key, mime, width, height, bytes) VALUES (1, 'projects/hotel-rabat/01.webp', 'image/webp', 1600, 1200, 1000);
      UPDATE projects SET cover_image_id = 1 WHERE id = 1;
      INSERT INTO testimonials (name, rating, body, content_hash) VALUES ('Ghita', 5, 'Très bon travail, équipe sérieuse.', 'h1');
      INSERT INTO quote_requests (full_name, phone, city, service_label, description, ip_hash) VALUES ('Amine', '+212600000000', 'Rabat', 'X', 'Description assez longue', 'h');
    `);
    const before = ['services', 'projects', 'project_images', 'testimonials', 'quote_requests'].map((t) => d.prepare(`SELECT * FROM ${t}`).all());
    for (const f of files.slice(1)) d.exec(readFileSync(join(MIGRATIONS_DIR, f), 'utf8'));

    // Same schema as a database created from scratch…
    expect(schemaOf(d)).toEqual(schemaOf(freshDb()));
    // …and every row kept (new columns get their default values).
    const after = ['services', 'projects', 'project_images', 'testimonials', 'quote_requests'].map((t) => d.prepare(`SELECT * FROM ${t}`).all() as Record<string, unknown>[]);
    before.forEach((rows, i) => {
      expect(after[i]).toHaveLength(rows.length);
      rows.forEach((row, j) => expect(after[i]![j]).toMatchObject(row as Record<string, unknown>));
    });
    expect(d.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect((d.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check).toBe('ok');
  });
});
