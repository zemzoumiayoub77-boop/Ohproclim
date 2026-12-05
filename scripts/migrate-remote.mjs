#!/usr/bin/env node
/**
 * Applies the new database migrations to the PRODUCTION D1 database, safely.
 *
 * Run by `npm run deploy` (after the owner approved the deployment, after all
 * checks and tests passed, just before `wrangler deploy`).
 *
 *  1. Reads which migrations production already has (table d1_migrations).
 *  2. Nothing new → does nothing.
 *  3. Otherwise, FIRST exports the whole database (`wrangler d1 export`) and
 *     stores the file in the PRIVATE bucket:
 *       ohproclim-private/backups/d1/pre-migration-<date>.sql
 *     If this backup fails, it stops: no migration, no deployment.
 *  4. Then applies the migrations (`wrangler d1 migrations apply --remote`).
 *
 * The migrations of this project only ADD tables/columns (see migrations/);
 * the previous version of the site keeps working with the new schema, which
 * is what makes a code rollback possible (docs/DEPLOYMENT.md).
 *
 * Usage: node scripts/migrate-remote.mjs [--dry-run]   (needs CLOUDFLARE_API_TOKEN)
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DB = 'ohproclim-db';
const BUCKET = 'ohproclim-private';

/** Migration files of the repository, in order. */
export const localMigrations = (dir) =>
  readdirSync(dir)
    .filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f))
    .sort();

/** Names already applied, from `wrangler d1 execute --json` output. */
export function appliedFromJson(output) {
  const start = output.indexOf('[');
  if (start < 0) throw new Error('unexpected answer from wrangler d1 execute');
  const res = JSON.parse(output.slice(start));
  return (res[0]?.results ?? []).map((r) => r.name);
}

export const pending = (local, applied) => local.filter((m) => !applied.includes(m));

export const backupKey = (d = new Date()) => `backups/d1/pre-migration-${d.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.sql`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const dry = process.argv.includes('--dry-run');
  const run = (args) => execFileSync('npx', ['wrangler', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: 'true' } });
  const fail = (step, err) => {
    console.error(`✗ ${step}: ${String(err?.stderr || err?.message || err).split('\n').find((l) => l.trim()) ?? 'unknown error'}`);
    console.error('  Nothing was deployed. See docs/DEPLOYMENT.md (database migrations).');
    process.exit(1);
  };

  let applied;
  try {
    applied = appliedFromJson(run(['d1', 'execute', DB, '--remote', '--json', '--command', 'SELECT name FROM d1_migrations ORDER BY id']));
  } catch (err) {
    fail('could not read the production migrations', err);
  }
  const todo = pending(localMigrations(join(root, 'migrations')), applied);
  if (todo.length === 0) {
    console.log('✓ Production database already up to date (no migration to apply).');
    process.exit(0);
  }
  console.log(`Migrations to apply on production: ${todo.join(', ')}`);
  if (dry) process.exit(0);

  const dir = mkdtempSync(join(tmpdir(), 'ohproclim-'));
  const file = join(dir, 'backup.sql');
  const key = backupKey();
  try {
    run(['d1', 'export', DB, '--remote', '--output', file]);
    if (statSync(file).size < 100) throw new Error('the export is empty');
    run(['r2', 'object', 'put', `${BUCKET}/${key}`, '--remote', '--file', file, '--content-type', 'application/sql']);
    console.log(`✓ Backup before migration: ${BUCKET}/${key} (${Math.round(statSync(file).size / 1024)} KB).`);
  } catch (err) {
    fail('backup before migration failed, migration NOT applied', err);
  } finally {
    // The export contains customer data: never left on the build machine.
    rmSync(dir, { recursive: true, force: true });
  }

  try {
    run(['d1', 'migrations', 'apply', DB, '--remote']);
  } catch (err) {
    fail(`migration failed (the backup ${key} is in the private bucket)`, err);
  }
  console.log(`✓ Applied: ${todo.join(', ')}`);
}
