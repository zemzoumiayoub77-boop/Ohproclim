#!/usr/bin/env node
/**
 * Restore a backup (JSON file from the admin dashboard or the weekly
 * automatic backup) into the D1 database bound as DB.
 *
 *   node scripts/restore-db.mjs <backup.json> --local [--persist-to <dir>]
 *   node scripts/restore-db.mjs <backup.json> --remote --confirm-remote
 *
 * Safety:
 *  - The target database must already have the tables (migrations applied)
 *    and must be EMPTY: a restore never mixes with or overwrites live data.
 *    For production, restore into a NEW database and switch to it
 *    (docs/BACKUP_AND_RECOVERY.md); the old one stays untouched.
 *  - The backup must not need a migration the target does not have.
 *  - After the restore, the number of rows of every table is checked.
 *
 * The SQL is generated from the file (snapshotToSql): table and column names are checked
 * against a fixed list / pattern, values are written as SQL literals.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Same list and order as src/lib/server/backup.ts (checked by a test). */
export const RESTORE_TABLES = [
  'company_settings',
  'services',
  'faqs',
  'testimonials',
  'quote_requests',
  'projects',
  'project_images',
  'admin_log',
  'admin_notifications',
  'push_subscriptions',
  'notification_settings',
  // migration 0006
  'invoices',
  'clients',
  'estimates',
  // migration 0010 (employees before their days and payments)
  'employees',
  'employee_days',
  'employee_payments',
];
/** Tables whose default rows are created by a migration: restored rows replace them. */
const REPLACE_TABLES = new Set(['notification_settings']);

/** Parses and checks a backup file. Throws a clear message if it is not one. */
export function parseSnapshot(text) {
  let s;
  try {
    s = JSON.parse(text);
  } catch {
    throw new Error('Ce fichier n’est pas une sauvegarde (JSON illisible).');
  }
  if (!s || s.format !== 'ohproclim-backup' || s.version !== 1 || typeof s.tables !== 'object') throw new Error('Ce fichier n’est pas une sauvegarde O&H PRO CLIM (format inconnu).');
  for (const t of Object.keys(s.tables)) if (!RESTORE_TABLES.includes(t)) throw new Error(`Table inconnue dans la sauvegarde : ${t}`);
  for (const t of RESTORE_TABLES) {
    const rows = s.tables[t] ?? [];
    if (!Array.isArray(rows)) throw new Error(`Table ${t} invalide.`);
    if (s.counts && s.counts[t] !== undefined && s.counts[t] !== rows.length) throw new Error(`Sauvegarde incomplète : ${t} contient ${rows.length} lignes au lieu de ${s.counts[t]}.`);
  }
  return s;
}

/** SQL literal for one value. */
export function sqlValue(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error('Nombre invalide dans la sauvegarde.');
    return String(v);
  }
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'string') return `'${v.replaceAll("'", "''")}'`;
  throw new Error('Valeur invalide dans la sauvegarde.');
}

const COLUMN = /^[a-z_][a-z0-9_]{0,63}$/;

/**
 * INSERT statements for the whole snapshot, in an order that satisfies every
 * foreign key without relying on deferred checks: projects and their photos
 * point at each other (cover photo), so projects are inserted without their
 * cover, then the photos, then the covers are set back. The cover update keeps
 * the original "last modified" date (the update trigger only fires when that
 * date is left unchanged, hence the temporary placeholder).
 */
export function snapshotToSql(s) {
  const out = [];
  const covers = [];
  const insert = (t, row) => {
    const cols = Object.keys(row);
    for (const c of cols) if (!COLUMN.test(c)) throw new Error(`Colonne invalide dans ${t} : ${c}`);
    out.push(`INSERT${REPLACE_TABLES.has(t) ? ' OR REPLACE' : ''} INTO ${t} (${cols.join(', ')}) VALUES (${cols.map((c) => sqlValue(row[c])).join(', ')});`);
  };
  for (const t of RESTORE_TABLES) {
    for (const row of s.tables[t] ?? []) {
      if (t === 'projects' && row.cover_image_id != null) {
        covers.push(row);
        insert(t, { ...row, cover_image_id: null, updated_at: PLACEHOLDER });
      } else insert(t, row);
    }
    if (t === 'project_images') {
      for (const p of covers) out.push(`UPDATE projects SET cover_image_id = ${sqlValue(p.cover_image_id)}, updated_at = ${sqlValue(p.updated_at)} WHERE id = ${sqlValue(p.id)};`);
    }
  }
  return out.join('\n') + '\n';
}

const PLACEHOLDER = '1970-01-01T00:00:00Z';

/** Migrations the backup needs that the target database does not have. */
export function missingMigrations(backup, target) {
  return (backup ?? []).filter((m) => !target.includes(m));
}

/* ------------------------------------------------------------------ CLI */

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--persist-to');
  const local = args.includes('--local');
  const remote = args.includes('--remote');
  const persistTo = args.includes('--persist-to') ? args[args.indexOf('--persist-to') + 1] : null;
  if (!file || local === remote) {
    console.error('usage: node scripts/restore-db.mjs <backup.json> --local [--persist-to <dir>] | --remote --confirm-remote');
    process.exit(2);
  }
  if (remote && !args.includes('--confirm-remote')) {
    console.error('Restauration en production : ajoutez --confirm-remote (voir docs/BACKUP_AND_RECOVERY.md).');
    process.exit(2);
  }
  const root = fileURLToPath(new URL('..', import.meta.url));
  const where = [remote ? '--remote' : '--local', ...(persistTo ? ['--persist-to', persistTo] : [])];
  const d1 = (extra) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', ...where, ...extra], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const query = (sql) => {
    let out;
    try {
      out = d1(['--json', '--command', sql]);
    } catch (err) {
      throw new Error(`Wrangler a refusé la requête : ${(err.stdout || err.stderr || String(err)).trim().slice(0, 400)}`);
    }
    return JSON.parse(out)[0].results;
  };
  // One SELECT with a sub-query per table (D1 limits compound SELECTs).
  const countRows = () => query(`SELECT ${RESTORE_TABLES.map((t) => `(SELECT COUNT(*) FROM ${t}) AS ${t}`).join(', ')}`)[0];

  try {
    const snap = parseSnapshot(readFileSync(file, 'utf8'));
    console.log(`Sauvegarde du ${snap.createdAt}: ${RESTORE_TABLES.map((t) => `${t} ${snap.tables[t]?.length ?? 0}`).join(', ')}`);

    const tables = query("SELECT name FROM sqlite_master WHERE type = 'table'").map((r) => r.name);
    const noTable = RESTORE_TABLES.filter((t) => !tables.includes(t));
    if (noTable.length) throw new Error(`La base cible n’a pas les tables ${noTable.join(', ')}. Appliquez d’abord les migrations (npm run db:migrate:${remote ? 'remote' : 'local'}).`);
    const applied = tables.includes('d1_migrations') ? query('SELECT name FROM d1_migrations').map((r) => r.name) : [];
    const missing = missingMigrations(snap.migrations, applied);
    if (missing.length) throw new Error(`La base cible n’a pas les migrations ${missing.join(', ')}. Appliquez-les d’abord.`);
    const counts = countRows();
    const notEmpty = RESTORE_TABLES.filter((t) => counts[t] > 0);
    if (notEmpty.length) throw new Error(`La base cible n’est pas vide (${notEmpty.map((t) => `${t}: ${counts[t]}`).join(', ')}). Une restauration se fait toujours dans une base vide.`);

    const tmp = mkdtempSync(join(tmpdir(), 'ohproclim-restore-'));
    try {
      writeFileSync(join(tmp, 'restore.sql'), snapshotToSql(snap));
      try {
        d1(['--file', join(tmp, 'restore.sql'), '--yes']);
      } catch (err) {
        throw new Error(`L’import a échoué. Une partie des données a pu être écrite : recréez une base vide avant de réessayer. Détail : ${(err.stdout || err.stderr || String(err)).trim().slice(0, 400)}`);
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }

    const after = countRows();
    const wrong = RESTORE_TABLES.filter((t) => after[t] !== (snap.tables[t]?.length ?? 0));
    if (wrong.length) throw new Error(`Vérification échouée pour ${wrong.join(', ')} : ${JSON.stringify(after)}`);
    console.log(`✓ Restauration vérifiée : ${RESTORE_TABLES.map((t) => `${t} ${after[t]}`).join(', ')}.`);
    console.log('Photos : si elles manquent aussi, lancez scripts/restore-photos.mjs, puis « Réparer » dans le tableau de bord.');
  } catch (err) {
    console.error(`✗ ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
}
