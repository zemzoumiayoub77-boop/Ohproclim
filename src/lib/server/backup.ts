/**
 * Database backups (Phase 12).
 *
 * A backup ("snapshot") is ONE readable JSON file with every row of every
 * table that holds the company's data: projects and their photos (the list,
 * not the image files), services, FAQ, reviews, quote requests, company
 * details and the admin log. Temporary anti-spam counters are left out.
 *
 *  - Every week, a Cron Trigger stores a snapshot in the PRIVATE bucket
 *    (backups/d1/auto-<date>.json). The 12 most recent are kept (about
 *    3 months). See src/worker.ts.
 *  - The director can download a fresh snapshot at any time from the admin
 *    dashboard, to keep a copy outside Cloudflare.
 *  - scripts/restore-db.mjs turns a snapshot back into a database.
 *
 * Photo FILES are not in the snapshot: their master copies are in the
 * PRIVATE bucket; scripts/backup-photos.mjs copies them to a computer.
 */
import type { Db } from '@/lib/server/admin-projects';
import type { Bucket } from '@/lib/server/media-store';

/** Tables in a snapshot, in a safe restore order. */
export const BACKUP_TABLES = [
  'company_settings',
  'services',
  'faqs',
  'testimonials',
  'quote_requests',
  'projects',
  'project_images',
  'admin_log',
  // v3 (migration 0005): notification centre, devices, notification settings.
  'admin_notifications',
  'push_subscriptions',
  'notification_settings',
  // migration 0006
  'invoices',
  // migration 0007
  'clients',
  // migration 0008
  'estimates',
  // migration 0010 (employees first: days and payments point to them)
  'employees',
  'employee_days',
  'employee_payments',
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

export const SNAPSHOT_FORMAT = 'ohproclim-backup';
export const SNAPSHOT_PREFIX = 'backups/d1/';
const AUTO_PREFIX = `${SNAPSHOT_PREFIX}auto-`;
/** Weekly snapshots kept in the private bucket (≈ 3 months). */
export const KEEP_SNAPSHOTS = 12;

export interface Snapshot {
  format: typeof SNAPSHOT_FORMAT;
  version: 1;
  createdAt: string;
  /** Database migrations applied when the snapshot was taken (restore needs the same or newer). */
  migrations: string[];
  counts: Record<BackupTable, number>;
  tables: Record<BackupTable, Record<string, unknown>[]>;
}

// Fixed text per table (no value is ever put into the SQL).
const SELECT_ALL: Record<BackupTable, string> = {
  company_settings: 'SELECT * FROM company_settings ORDER BY key',
  services: 'SELECT * FROM services ORDER BY id',
  faqs: 'SELECT * FROM faqs ORDER BY id',
  testimonials: 'SELECT * FROM testimonials ORDER BY id',
  quote_requests: 'SELECT * FROM quote_requests ORDER BY id',
  projects: 'SELECT * FROM projects ORDER BY id',
  project_images: 'SELECT * FROM project_images ORDER BY id',
  admin_log: 'SELECT * FROM admin_log ORDER BY id',
  admin_notifications: 'SELECT * FROM admin_notifications ORDER BY id',
  push_subscriptions: 'SELECT * FROM push_subscriptions ORDER BY id',
  notification_settings: 'SELECT * FROM notification_settings ORDER BY rowid',
  invoices: 'SELECT * FROM invoices ORDER BY id',
  clients: 'SELECT * FROM clients ORDER BY id',
  estimates: 'SELECT * FROM estimates ORDER BY id',
  employees: 'SELECT * FROM employees ORDER BY id',
  employee_days: 'SELECT * FROM employee_days ORDER BY employee_id, day',
  employee_payments: 'SELECT * FROM employee_payments ORDER BY id',
};

export async function buildSnapshot(db: Db, now = new Date()): Promise<Snapshot> {
  const rows = await Promise.all(BACKUP_TABLES.map((t) => db.prepare(SELECT_ALL[t]).all<Record<string, unknown>>()));
  let migrations: string[] = [];
  try {
    migrations = (await db.prepare('SELECT name FROM d1_migrations ORDER BY id').all<{ name: string }>()).results.map((r) => r.name);
  } catch {
    // Database created without Wrangler's migration table (tests).
  }
  const tables = Object.fromEntries(BACKUP_TABLES.map((t, i) => [t, rows[i]!.results])) as Snapshot['tables'];
  return {
    format: SNAPSHOT_FORMAT,
    version: 1,
    createdAt: now.toISOString(),
    migrations,
    counts: Object.fromEntries(BACKUP_TABLES.map((t) => [t, tables[t].length])) as Snapshot['counts'],
    tables,
  };
}

export const snapshotJson = (s: Snapshot) => JSON.stringify(s, null, 1);

/** "2026-12-06T02:17:03.120Z" → "2026-12-06-0217" (sorts by date). */
const stamp = (iso: string) => iso.slice(0, 16).replace('T', '-').replace(':', '');

export const downloadName = (s: Snapshot) => `ohproclim-sauvegarde-${stamp(s.createdAt)}.json`;

export interface StoredSnapshot {
  key: string;
  name: string;
  size: number;
  createdAt: string;
}

/** Weekly job: store a snapshot, then delete the oldest beyond KEEP_SNAPSHOTS. */
export async function storeSnapshot(db: Db, bucket: Bucket, now = new Date()): Promise<{ key: string; deleted: string[] }> {
  const snap = await buildSnapshot(db, now);
  const key = `${AUTO_PREFIX}${stamp(snap.createdAt)}.json`;
  await bucket.put(key, new TextEncoder().encode(snapshotJson(snap)), { httpMetadata: { contentType: 'application/json', cacheControl: 'private, no-store' } });
  const all = await listSnapshots(bucket);
  const deleted = all.slice(KEEP_SNAPSHOTS).map((s) => s.key);
  if (deleted.length) await bucket.delete(deleted);
  return { key, deleted };
}

/** Stored automatic snapshots, newest first. */
export async function listSnapshots(bucket: Bucket): Promise<StoredSnapshot[]> {
  const out: StoredSnapshot[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: AUTO_PREFIX, limit: 1000, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects) out.push({ key: o.key, name: o.key.slice(SNAPSHOT_PREFIX.length), size: o.size, createdAt: new Date(o.uploaded).toISOString() });
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out.sort((a, b) => (a.key < b.key ? 1 : -1));
}

/** Only names produced by storeSnapshot may be downloaded. */
export const isSnapshotName = (name: string) => /^auto-\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(name);

/** Days after which the dashboard warns that the weekly backup has not run. */
export const SNAPSHOT_STALE_DAYS = 8;

/** When the director last downloaded a copy (admin log), or null. */
export async function lastDownload(db: Db): Promise<string | null> {
  const row = await db.prepare("SELECT MAX(created_at) AS at FROM admin_log WHERE path = '/api/admin/backups/download' AND status < 400").first<{ at: string | null }>();
  return row?.at ?? null;
}

/** Days after which the dashboard reminds the director to download a copy. */
export const DOWNLOAD_REMINDER_DAYS = 31;
