/**
 * Phase 12: database backups (weekly snapshot, download), restore, photo
 * backup helpers.
 */
import { describe, expect, it } from 'vitest';
import { BACKUP_TABLES, buildSnapshot, downloadName, isSnapshotName, KEEP_SNAPSHOTS, lastDownload, listSnapshots, snapshotJson, storeSnapshot } from '@/lib/server/backup';
import { describeAdminAction, logAdminAction } from '@/lib/server/admin-log';
import { inspectStorage } from '@/lib/server/media-store';
import { missingMigrations, parseSnapshot, RESTORE_TABLES, snapshotToSql, sqlValue } from '../scripts/restore-db.mjs';
import { isSafeKey, photoKeys } from '../scripts/backup-photos.mjs';
import { contentType } from '../scripts/restore-photos.mjs';
import { testDb } from './helpers/d1-sqlite';
import { MemBucket } from './helpers/mem-bucket';

/** A database with one row (at least) in every backed-up table, with awkward text. */
function filledDb() {
  const { d1, raw } = testDb();
  raw.exec(`
    INSERT INTO company_settings (key, value) VALUES ('company', '{"name":"O&H PRO CLIM","note":"l''équipe"}');
    INSERT INTO services (slug, slug_en, category, title_fr, title_ar, summary_fr, body_fr, status) VALUES ('ventilation', 'ventilation', 'ventilation', 'Ventilation', 'التهوية', 'Résumé « cité ».', 'Ligne 1\nLigne 2 ; DROP TABLE services; --', 'published');
    INSERT INTO faqs (question_fr, answer_fr, status) VALUES ('Prix ?', 'Ça dépend : 1 000 MAD n''est qu''un exemple.', 'published');
    INSERT INTO testimonials (name, city, rating, body, status, content_hash) VALUES ('Ghita', NULL, 5, 'Très bien, merci 👍', 'published', 'abc');
    INSERT INTO quote_requests (full_name, phone, city, service_label, description, ip_hash) VALUES ('Amine', '+212600000000', 'Rabat', 'X', 'Description assez longue', 'h');
    INSERT INTO projects (slug, title_fr, city, status, service_id) VALUES ('villa-rabat', 'Villa', 'Rabat', 'published', 1);
    INSERT INTO project_images (project_id, r2_key, mime, width, height, bytes, sort_order) VALUES (1, 'projects/villa-rabat/01.webp', 'image/webp', 1600, 1200, 1234, 0);
    UPDATE projects SET cover_image_id = 1 WHERE id = 1;
    INSERT INTO admin_notifications (type, title, body, target_url, related_record_id, dedupe_key, read_at, push_status, push_sent) VALUES ('quote', 'Nouvelle demande de devis', 'Vous avez reçu « une » demande.', '/admin/quotes#devis-1', 1, 'quote:1', NULL, 'sent', 1);
    INSERT INTO push_subscriptions (endpoint, p256dh, auth, device_label) VALUES ('https://fcm.googleapis.com/fcm/send/x', '${'B'.repeat(87)}', 'AAAAAAAAAAAAAAAAAAAAAA', 'Téléphone d''Amine');
    INSERT INTO invoices (year, seq, number, issue_date, client_name, lines, tva_rate, total_ht, total_tva, total_ttc) VALUES (2026, 1, 'F-2026-001', '2026-12-05', 'Hôtel Atlas', '[{"part":"main_oeuvre","description":"Pose","quantity":1,"unit":"jour","unitPrice":80000}]', 20, 80000, 16000, 96000);
    INSERT INTO estimates (year, seq, number, issue_date, valid_until, client_name, lines, tva_rate, total_ht, total_tva, total_ttc) VALUES (2026, 1, 'D-2026-001', '2026-12-04', '2027-01-03', 'Hôtel Atlas', '[{"part":"main_oeuvre","description":"Pose","quantity":1,"unit":"jour","unitPrice":80000}]', 20, 80000, 16000, 96000);
    INSERT INTO employees (name, role, daily_rate) VALUES ('Youssef Test', 'Technicien', 25000);
    INSERT INTO employee_days (employee_id, day, status, rate, note) VALUES (1, '2026-12-01', 'full', 25000, 'Chantier Atlas');
    INSERT INTO employee_payments (employee_id, day, amount, kind) VALUES (1, '2026-12-02', 10000, 'advance');
    INSERT INTO clients (name, phone) VALUES ('Hôtel Atlas', '+212612345678');
  `);
  return { d1, raw };
}

const dump = (raw: ReturnType<typeof testDb>['raw']) => Object.fromEntries(BACKUP_TABLES.map((t) => [t, raw.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()]));

describe('snapshot', () => {
  it('contains every row of every table that holds company data', async () => {
    const { d1, raw } = filledDb();
    await logAdminAction(d1, { email: 'admin@example.com', method: 'POST', path: '/api/admin/projects', status: 201 });
    const s = await buildSnapshot(d1, new Date('2026-12-06T02:17:00Z'));
    expect(s.format).toBe('ohproclim-backup');
    expect(s.createdAt).toBe('2026-12-06T02:17:00.000Z');
    for (const t of BACKUP_TABLES) expect(s.tables[t], t).toEqual(raw.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all());
    expect(Object.values(s.counts).every((n) => n >= 1)).toBe(true);
    expect(downloadName(s)).toBe('ohproclim-sauvegarde-2026-12-06-0217.json');
  });

  it('covers every table of the schema (a new table must be added to the backup)', () => {
    const { raw } = testDb();
    const tables = (raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((r) => r.name);
    // rate_limits: temporary anti-spam counters, rebuilt automatically.
    expect(tables.filter((t) => t !== 'rate_limits' && t !== 'd1_migrations').sort()).toEqual([...BACKUP_TABLES].sort());
    expect(RESTORE_TABLES).toEqual([...BACKUP_TABLES]);
  });
});

describe('restore', () => {
  it('a snapshot restored into an empty database gives back exactly the same data', async () => {
    const { d1, raw } = filledDb();
    const before = dump(raw);
    const file = snapshotJson(await buildSnapshot(d1));

    const target = testDb();
    target.raw.exec(snapshotToSql(parseSnapshot(file)));
    expect(dump(target.raw)).toEqual(before);
    // AUTOINCREMENT counters follow: the next quote gets a new number.
    const id = target.raw.prepare("INSERT INTO quote_requests (full_name, phone, city, service_label, description, ip_hash) VALUES ('Sara', '+212600000001', 'Fès', 'X', 'Autre description longue', 'h') RETURNING id").get() as { id: number };
    expect(id.id).toBe(2);
    // The cover-photo rule still holds after a restore.
    expect(() => target.raw.exec('UPDATE projects SET cover_image_id = 999 WHERE id = 1')).toThrow();
  });

  it('writes values as SQL literals (quotes, newlines, emoji, NULL)', () => {
    expect(sqlValue("l'équipe ; DROP TABLE x; --")).toBe("'l''équipe ; DROP TABLE x; --'");
    expect(sqlValue(null)).toBe('NULL');
    expect(sqlValue(5)).toBe('5');
    expect(() => sqlValue({})).toThrow();
    expect(() => sqlValue(Number.NaN)).toThrow();
  });

  it('refuses files that are not a complete backup', async () => {
    expect(() => parseSnapshot('{oops')).toThrow(/JSON/);
    expect(() => parseSnapshot('{"format":"other","version":1,"tables":{}}')).toThrow(/format/);
    const { d1 } = filledDb();
    const s = await buildSnapshot(d1);
    expect(() => parseSnapshot(JSON.stringify({ ...s, tables: { ...s.tables, users: [] } }))).toThrow(/inconnue/);
    expect(() => parseSnapshot(JSON.stringify({ ...s, tables: { ...s.tables, projects: [] } }))).toThrow(/incomplète/);
    const bad = { ...s, tables: { ...s.tables, faqs: [{ 'id) VALUES (1); DROP TABLE faqs; --': 1 }] }, counts: { ...s.counts, faqs: 1 } };
    expect(() => snapshotToSql(parseSnapshot(JSON.stringify(bad)))).toThrow(/Colonne invalide/);
  });

  it('lists the migrations a target database is missing', () => {
    expect(missingMigrations(['0001_a.sql', '0002_b.sql'], ['0001_a.sql'])).toEqual(['0002_b.sql']);
    expect(missingMigrations(['0001_a.sql'], ['0001_a.sql', '0002_b.sql'])).toEqual([]);
  });
});

describe('weekly automatic backup', () => {
  it('stores a snapshot in the private bucket and keeps only the 12 most recent', async () => {
    const { d1 } = filledDb();
    const bucket = new MemBucket();
    for (let w = 0; w < KEEP_SNAPSHOTS + 3; w++) {
      bucket.now = Date.UTC(2026, 0, 4 + 7 * w, 2, 17);
      await storeSnapshot(d1, bucket, new Date(bucket.now));
    }
    const list = await listSnapshots(bucket);
    expect(list).toHaveLength(KEEP_SNAPSHOTS);
    expect(list[0]!.name).toBe('auto-2026-04-12-0217.json');
    expect(list.at(-1)!.name).toBe('auto-2026-01-25-0217.json');
    expect(list.every((s) => isSnapshotName(s.name))).toBe(true);
    const stored = bucket.files.get(list[0]!.key)!;
    expect(stored.cacheControl).toBe('private, no-store');
    expect(parseSnapshot(new TextDecoder().decode(stored.bytes)).counts!.projects).toBe(1);
  });

  it('never deletes anything else in the bucket', async () => {
    const { d1 } = filledDb();
    const bucket = new MemBucket();
    await bucket.put('backups/d1/manual-note.json', new Uint8Array([1]));
    await bucket.put('projects/villa-rabat/01.webp', new Uint8Array([1]));
    for (let w = 0; w < KEEP_SNAPSHOTS + 2; w++) await storeSnapshot(d1, bucket, new Date(Date.UTC(2026, 0, 4 + 7 * w)));
    expect(bucket.files.has('backups/d1/manual-note.json')).toBe(true);
    expect(bucket.files.has('projects/villa-rabat/01.webp')).toBe(true);
  });

  it('only stored backup names can be downloaded', () => {
    expect(isSnapshotName('auto-2026-12-06-0217.json')).toBe(true);
    for (const bad of ['../projects/a.webp', 'auto-2026-12-06-0217.json/../x', 'manual.json', 'auto-x.json', '']) expect(isSnapshotName(bad), bad).toBe(false);
  });

  it('backups count in the space used but are never treated as unused files', async () => {
    const { d1 } = testDb();
    const PRIVATE = new MemBucket();
    PRIVATE.now = Date.now() - 2 * 86_400_000;
    await storeSnapshot(d1, PRIVATE);
    const r = await inspectStorage(d1, { PRIVATE, MEDIA: new MemBucket() });
    expect(r.private.objects).toBe(1);
    expect(r.private.bytes).toBeGreaterThan(100);
    expect(r.orphans).toEqual([]);
    expect(r.ok).toBe(true);
  });
});

describe('download record', () => {
  it('a downloaded backup is written in the admin log and shown on the dashboard', async () => {
    const { d1 } = testDb();
    expect(await lastDownload(d1)).toBeNull();
    expect(describeAdminAction('POST', '/api/admin/backups/download')).toBe('Sauvegarde téléchargée');
    await logAdminAction(d1, { email: 'admin@example.com', method: 'POST', path: '/api/admin/backups/download', status: 200 });
    expect(await lastDownload(d1)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

describe('photo backup', () => {
  it('saves the full photo and its card copy, quote photos only on request', () => {
    expect(photoKeys(['projects/a/01.webp', 'projects/b/b-01-x1y2z3.jpg'])).toEqual(['projects/a/01-800.webp', 'projects/a/01.webp', 'projects/b/b-01-x1y2z3-800.jpg', 'projects/b/b-01-x1y2z3.jpg']);
    expect(photoKeys(['projects/a/01.webp'], ['quotes/2026/12/abc.webp'])).toContain('quotes/2026/12/abc.webp');
  });

  it('never writes outside the backup folder', () => {
    expect(isSafeKey('projects/villa-rabat/01-800.webp')).toBe(true);
    expect(isSafeKey('quotes/2026/12/0f8e-11.webp')).toBe(true);
    for (const bad of ['../etc/passwd.webp', 'projects/../../x.webp', '/projects/a.webp', 'backups/d1/x.json', 'projects/a/b.png']) expect(isSafeKey(bad), bad).toBe(false);
    expect(contentType('projects/a/01.jpg')).toBe('image/jpeg');
    expect(contentType('projects/a/01.webp')).toBe('image/webp');
  });
});
