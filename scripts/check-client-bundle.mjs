#!/usr/bin/env node
/**
 * "No secrets in the frontend" check (Phase 10). Run after `npm run build`
 * (CI and `npm run deploy` do it automatically): scans every file that will
 * be sent to browsers (dist/client) and fails if it finds a secret, a secret's
 * name, server-only code or the private bucket.
 *
 *   node scripts/check-client-bundle.mjs [dir]   default dir: dist/client
 *   node scripts/check-client-bundle.mjs --pages http://localhost:8787
 *       also downloads the server-rendered public pages (they are not in
 *       dist/client) and scans their HTML the same way.
 *
 * When .dev.vars exists, its secret values are searched for too.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** [label, pattern] pairs that must never appear in browser files. */
export const FORBIDDEN = [
  ['secret name TURNSTILE_SECRET_KEY', /TURNSTILE_SECRET_KEY/],
  ['secret name IP_HASH_SALT', /IP_HASH_SALT/],
  ['local admin bypass DEV_ADMIN_EMAIL', /DEV_ADMIN_EMAIL/],
  ['server setting ADMIN_EMAIL / ACCESS_AUD', /\b(ADMIN_EMAIL|ACCESS_AUD|ACCESS_TEAM_DOMAIN)\b/],
  ['Cloudflare API token name', /CLOUDFLARE_API_TOKEN|CF_API_TOKEN/],
  ['Turnstile secret key (test or real)', /\b[0-3]x0{31}AA\b|\b0x4AAAAAAA[\w-]{25,}/],
  ['R2 / S3 credentials', /r2\.cloudflarestorage\.com|aws_secret_access_key|AWS_SECRET_ACCESS_KEY/i],
  ['private bucket', /ohproclim-private|\.PRIVATE\.(get|put|list|delete)\(/],
  ['server-only module', /cloudflare:workers|jwtVerify|cf-access-jwt-assertion/i],
  ['database query', /\.prepare\(\s*['"`](SELECT|INSERT|UPDATE|DELETE)|\bINSERT INTO\b|\bDELETE FROM\b/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

const TEXT = /\.(js|mjs|css|html|json|txt|xml|svg|webmanifest|map)$|(^|\/)_(headers|redirects)$/;

const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));

/** Values of .dev.vars long enough to be secrets (not the local media path). */
export function devVarValues(text) {
  return text
    .split('\n')
    .map((l) => /^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/.exec(l))
    .filter((m) => m && m[2].length >= 8 && m[1] !== 'MEDIA_BASE_URL')
    .map((m) => ({ name: m[1], value: m[2] }));
}

/** Problems in one text (page or file). */
export function scanText(text, where, values = []) {
  const problems = [];
  for (const [label, re] of FORBIDDEN) if (re.test(text)) problems.push(`${where}: ${label}`);
  for (const v of values) if (text.includes(v.value)) problems.push(`${where}: value of ${v.name} from .dev.vars`);
  return problems;
}

export const PUBLIC_PAGES = ['/fr/', '/ar/', '/en/', '/fr/contact', '/ar/contact', '/en/contact', '/fr/avis', '/fr/services', '/fr/realisations', '/fr/faq', '/fr/a-propos', '/fr/confidentialite', '/fr/page-inexistante'];

/** Returns "file: problem" strings ([] = clean). */
export function scanDir(dir, values = []) {
  const problems = [];
  for (const file of walk(dir).filter((f) => TEXT.test(f))) {
    problems.push(...scanText(readFileSync(file, 'utf8'), relative(dir, file), values));
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const args = process.argv.slice(2);
  const pagesAt = args.indexOf('--pages');
  const base = pagesAt >= 0 ? args.splice(pagesAt, 2)[1] : null;
  const dir = args[0] ?? join(root, 'dist/client');
  if (!existsSync(dir)) {
    console.error(`✗ ${dir} not found: run npm run build first.`);
    process.exit(1);
  }
  const vars = existsSync(join(root, '.dev.vars')) ? devVarValues(readFileSync(join(root, '.dev.vars'), 'utf8')) : [];
  const files = walk(dir).filter((f) => TEXT.test(f)).length;
  const problems = scanDir(dir, vars);
  let pages = 0;
  if (base) {
    const hrefs = new Set(PUBLIC_PAGES);
    // Add a project page and a service page found on the site.
    const list = await (await fetch(base + '/fr/realisations')).text();
    const services = await (await fetch(base + '/fr/services')).text();
    for (const m of [/href="(\/fr\/realisations\/[a-z0-9-]+\/?)"/.exec(list), /href="(\/fr\/services\/[a-z0-9-]+\/?)"/.exec(services)]) if (m) hrefs.add(m[1]);
    for (const path of hrefs) {
      const res = await fetch(base + path);
      problems.push(...scanText(await res.text(), `page ${path}`, vars));
      pages++;
    }
  }
  if (problems.length) {
    console.error('✗ Secrets or server code found in browser files:\n' + problems.map((p) => `  - ${p}`).join('\n'));
    process.exit(1);
  }
  console.log(`✓ No secret or server code in the ${files} browser files of ${relative(root, dir) || dir}${base ? ` nor in ${pages} server-rendered pages` : ''}.`);
}
