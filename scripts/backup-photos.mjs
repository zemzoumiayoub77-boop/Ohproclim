#!/usr/bin/env node
/**
 * Copy the project photos (master copies in the private R2 bucket) to this
 * computer, in backups/r2/ (ignored by Git).
 *
 *   node scripts/backup-photos.mjs                 production (Cloudflare login needed)
 *   node scripts/backup-photos.mjs --local         local development storage
 *   options: --with-quotes  also the photos sent with quote requests (customer data)
 *            --out <dir>    another folder (default backups/r2)
 *            --persist-to <dir>  local storage folder (tests)
 *
 * Incremental: a photo already saved (same key, same checksum in the
 * manifest) is not downloaded again; photo keys never change once stored.
 * Photos deleted on the site are KEPT in the backup folder.
 * backups/r2/manifest.json lists every file with its size and SHA-256.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Every R2 key the database refers to (full photo + card copy; quote photos on request). */
export function photoKeys(imageKeys, quoteKeys = []) {
  const keys = new Set();
  for (const k of imageKeys) {
    keys.add(k);
    keys.add(k.replace(/\.(webp|jpg)$/i, '-800.$1'));
  }
  for (const k of quoteKeys) keys.add(k);
  return [...keys].sort();
}

/** Only keys of the expected shape are written to disk (no "..", no absolute path). */
export const isSafeKey = (k) => /^(projects|quotes)\/[a-z0-9][a-z0-9/_-]*\.(webp|jpg)$/i.test(k) && !k.includes('..') && k.length <= 300;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
  const local = args.includes('--local');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const out = resolve(root, opt('--out') ?? 'backups/r2');
  const where = [local ? '--local' : '--remote', ...(opt('--persist-to') ? ['--persist-to', opt('--persist-to')] : [])];
  const wrangler = (a) => execFileSync('npx', ['wrangler', ...a], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const query = (sql) => JSON.parse(wrangler(['d1', 'execute', 'DB', ...where, '--json', '--command', sql]))[0].results;

  const images = query('SELECT r2_key FROM project_images ORDER BY id').map((r) => r.r2_key);
  const quotes = args.includes('--with-quotes') ? query('SELECT attachment_key FROM quote_requests WHERE attachment_key IS NOT NULL ORDER BY id').map((r) => r.attachment_key) : [];
  const keys = photoKeys(images, quotes);
  const manifestPath = join(out, 'manifest.json');
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { files: {} };
  let saved = 0;
  let kept = 0;
  const failed = [];
  for (const key of keys) {
    if (!isSafeKey(key)) {
      failed.push(`${key} (nom inattendu, ignoré)`);
      continue;
    }
    const dest = join(out, key);
    if (existsSync(dest) && manifest.files[key]?.sha256 === sha256(readFileSync(dest))) {
      kept++;
      continue;
    }
    mkdirSync(dirname(dest), { recursive: true });
    let ok = false;
    // Master copy first; the public copy only for photos stored before Phase 10.
    for (const bucket of ['ohproclim-private', 'ohproclim-media']) {
      try {
        wrangler(['r2', 'object', 'get', `${bucket}/${key}`, ...where, '--file', dest]);
        ok = existsSync(dest) && readFileSync(dest).length > 0;
        if (ok) break;
      } catch {
        // not in this bucket
      }
    }
    if (!ok) {
      failed.push(key);
      continue;
    }
    const buf = readFileSync(dest);
    manifest.files[key] = { bytes: buf.length, sha256: sha256(buf) };
    saved++;
    process.stdout.write(`\r${saved + kept}/${keys.length}`);
  }
  manifest.updatedAt = new Date().toISOString();
  manifest.source = local ? 'local' : 'production';
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
  const total = Object.values(manifest.files).reduce((s, f) => s + f.bytes, 0);
  console.log(`\n✓ ${saved} photo file(s) downloaded, ${kept} already saved. Folder: ${out} (${Object.keys(manifest.files).length} files, ${(total / 1e6).toFixed(1)} MB).`);
  if (failed.length) {
    console.error(`✗ ${failed.length} file(s) not found: ${failed.join(', ')}`);
    process.exit(1);
  }
}
