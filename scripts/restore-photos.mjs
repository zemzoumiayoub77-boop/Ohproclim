#!/usr/bin/env node
/**
 * Put photos saved by backup-photos.mjs back into the PRIVATE bucket
 * (master copies). Each file is checked against its SHA-256 first.
 *
 *   node scripts/restore-photos.mjs --local [--persist-to <dir>]
 *   node scripts/restore-photos.mjs --remote --confirm-remote
 *   options: --from <dir>   backup folder (default backups/r2)
 *            --only <key>   restore a single photo (repeatable)
 *
 * Then open the admin dashboard → "Photos et stockage" → "Réparer": it
 * recreates the public copies of the published projects.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSafeKey, sha256 } from './backup-photos.mjs';

export const contentType = (key) => (/\.jpg$/i.test(key) ? 'image/jpeg' : 'image/webp');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
  const local = args.includes('--local');
  const remote = args.includes('--remote');
  if (local === remote || (remote && !args.includes('--confirm-remote'))) {
    console.error('usage: node scripts/restore-photos.mjs --local | --remote --confirm-remote [--from <dir>] [--only <key>]');
    process.exit(2);
  }
  const root = fileURLToPath(new URL('..', import.meta.url));
  const from = resolve(root, opt('--from') ?? 'backups/r2');
  const where = [local ? '--local' : '--remote', ...(opt('--persist-to') ? ['--persist-to', opt('--persist-to')] : [])];
  const manifest = JSON.parse(readFileSync(join(from, 'manifest.json'), 'utf8'));
  const only = args.flatMap((a, i) => (a === '--only' ? [args[i + 1]] : []));
  const keys = Object.keys(manifest.files).filter((k) => !only.length || only.includes(k));
  let done = 0;
  const failed = [];
  for (const key of keys) {
    const file = join(from, key);
    if (!isSafeKey(key) || !existsSync(file) || sha256(readFileSync(file)) !== manifest.files[key].sha256) {
      failed.push(`${key} (fichier absent ou modifié)`);
      continue;
    }
    try {
      execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `ohproclim-private/${key}`, ...where, '--file', file, '--content-type', contentType(key), '--cache-control', 'private, no-store'], {
        cwd: root,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      done++;
      process.stdout.write(`\r${done}/${keys.length}`);
    } catch (err) {
      failed.push(`${key} (${String(err).split('\n')[0]})`);
    }
  }
  console.log(`\n✓ ${done} photo file(s) restored to the private bucket. Next: admin dashboard → "Photos et stockage" → "Réparer".`);
  if (failed.length) {
    console.error(`✗ ${failed.length} not restored: ${failed.join(', ')}`);
    process.exit(1);
  }
}
