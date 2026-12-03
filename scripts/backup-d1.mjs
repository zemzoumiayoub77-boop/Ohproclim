#!/usr/bin/env node
/**
 * Full backup of the D1 database to one .sql file (schema + data), checked
 * by restoring it into a temporary local database.
 *
 *   npm run backup            production database (Cloudflare login needed)
 *   npm run backup -- --local local development database
 *
 * Why not a plain `wrangler d1 export`: our `projects` and `project_images`
 * tables point at each other (cover photo), and the plain export inserts the
 * projects before the photos table exists, so it cannot be restored as is.
 * This script writes: all tables, then all rows, then indexes and triggers
 * (so triggers do not fire while restoring).
 *
 * Files go to backups/d1/ (ignored by Git: they contain customer data, keep
 * them private). Restore instructions: docs/BACKUP_AND_RECOVERY.md.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const local = process.argv.includes('--local');
const wrangler = (args, opts = {}) => execFileSync('npx', ['wrangler', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });

/** Splits a schema dump into [tables, indexes + triggers]. */
export function splitSchema(sql) {
  const lines = sql.split('\n');
  const i = lines.findIndex((l) => /^CREATE (UNIQUE )?INDEX |^CREATE TRIGGER /.test(l));
  return i < 0 ? [sql, ''] : [lines.slice(0, i).join('\n'), lines.slice(i).join('\n')];
}

/**
 * AUTOINCREMENT counters: restoring the rows already creates them, so the
 * dump's plain INSERTs would duplicate them. Keep the highest value instead
 * (so numbers such as quote "n°" are never reused after a restore).
 */
export function fixSequences(sql) {
  return sql.replace(/^INSERT INTO "sqlite_sequence" \("name","seq"\) VALUES\('(\w+)',(\d+)\);$/gm, (_, t, n) =>
    `UPDATE sqlite_sequence SET seq = MAX(seq, ${n}) WHERE name = '${t}';\nINSERT INTO sqlite_sequence (name, seq) SELECT '${t}', ${n} WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = '${t}');`,
  );
}

/** Number of INSERT rows per table in a dump (AUTOINCREMENT counters excluded). */
export function insertCounts(sql) {
  const counts = {};
  for (const m of sql.matchAll(/^INSERT INTO "?(\w+)"? \(/gm)) if (m[1] !== 'sqlite_sequence') counts[m[1]] = (counts[m[1]] ?? 0) + 1;
  return counts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tmp = mkdtempSync(join(tmpdir(), 'ohproclim-backup-'));
  try {
    const where = local ? '--local' : '--remote';
    wrangler(['d1', 'export', 'DB', where, '--no-data', '--output', join(tmp, 'schema.sql')]);
    wrangler(['d1', 'export', 'DB', where, '--no-schema', '--output', join(tmp, 'data.sql')]);
    const dump = (f) => readFileSync(join(tmp, f), 'utf8').replace(/^PRAGMA defer_foreign_keys=TRUE;\n/m, '');
    const [tables, rest] = splitSchema(dump('schema.sql'));
    const data = dump('data.sql');
    const rows = fixSequences(data);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
    const file = `backups/d1/ohproclim-${local ? 'local' : 'prod'}-${stamp}.sql`;
    const body = `-- O&H PRO CLIM D1 backup (${local ? 'local' : 'production'}), ${new Date().toISOString()}\nPRAGMA defer_foreign_keys=TRUE;\n${tables.trim()}\n${rows.trim()}\n${rest.trim()}\n`;
    mkdirSync(join(root, 'backups/d1'), { recursive: true });
    writeFileSync(join(root, file), body);

    // Check: restore into an empty temporary database and compare row counts.
    const persist = join(tmp, 'restore');
    wrangler(['d1', 'execute', 'DB', '--local', '--persist-to', persist, '--file', join(root, file)]);
    const expected = insertCounts(body);
    for (const [table, n] of Object.entries(expected)) {
      const out = wrangler(['d1', 'execute', 'DB', '--local', '--persist-to', persist, '--json', '--command', `SELECT COUNT(*) AS n FROM "${table}"`]);
      const got = JSON.parse(out.slice(out.indexOf('[')))[0].results[0].n;
      if (got !== n) throw new Error(`restore check failed for ${table}: ${got} rows instead of ${n}`);
    }
    const total = Object.values(expected).reduce((a, b) => a + b, 0);
    console.log(`✓ Backup written to ${file} and checked by a test restore (${Object.keys(expected).length} tables, ${total} rows).`);
  } catch (err) {
    console.error('✗ Backup failed:', String(err.stderr || err.message || err).trim().split('\n').slice(-3).join('\n'));
    process.exit(1);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
