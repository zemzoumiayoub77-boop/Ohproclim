#!/usr/bin/env node
/**
 * Production safety check (Phase 9), run automatically by `npm run deploy`
 * and on its own with `npm run check:prod`.
 *
 * Refuses to deploy while the configuration is not production-ready:
 * Cloudflare Access not configured, Turnstile still on its test key, local
 * development bypass present, public *.workers.dev address enabled, etc.
 *
 *   node scripts/check-production.mjs            wrangler.jsonc only
 *   node scripts/check-production.mjs --secrets  also checks on Cloudflare (login
 *                                                needed): the Worker's secrets, and that
 *                                                the private R2 bucket has no public address
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TEST_SITE_KEYS = /^[123]x0{20,}A{2}$/;

/** JSON with comments (wrangler.jsonc) -> object. Strings are kept intact. */
export function parseJsonc(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === '\\') i++;
      out += text.slice(start, i + 1);
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2) + 1;
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

/** Returns the list of problems ([] = ready). */
export function checkConfig(cfg) {
  const problems = [];
  const v = cfg.vars ?? {};
  const db = (cfg.d1_databases ?? []).find((d) => d.binding === 'DB');
  if (!db || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(db.database_id ?? '') || /^[0-]+$/.test(db.database_id))
    problems.push('d1_databases: the real D1 database_id is missing (npx wrangler d1 create ohproclim-db).');
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(v.ACCESS_TEAM_DOMAIN ?? ''))
    problems.push('vars.ACCESS_TEAM_DOMAIN: Cloudflare Access team domain missing (e.g. ohproclim.cloudflareaccess.com).');
  if (!/^[0-9a-f]{32,128}$/.test(v.ACCESS_AUD ?? '')) problems.push('vars.ACCESS_AUD: Access application AUD tag missing.');
  // The admin e-mail is a Worker SECRET, not a var: the repository is public.
  if ('ADMIN_EMAIL' in v) problems.push('vars.ADMIN_EMAIL: remove it from wrangler.jsonc (public repository); set it as a secret: npx wrangler secret put ADMIN_EMAIL.');
  if (!v.TURNSTILE_SITE_KEY || TEST_SITE_KEYS.test(v.TURNSTILE_SITE_KEY))
    problems.push('vars.TURNSTILE_SITE_KEY: still the Turnstile TEST key (forms would accept robots).');
  if ('DEV_ADMIN_EMAIL' in v) problems.push('vars.DEV_ADMIN_EMAIL: the local development bypass must never be in production.');
  // Web Push: the private key is a Worker secret only (created by
  // scripts/ensure-vapid.mjs), and the local fake push service of the tests
  // must never be allowed in production.
  if ('VAPID_PRIVATE_KEY' in v) problems.push('vars.VAPID_PRIVATE_KEY: a PRIVATE key must never be in wrangler.jsonc (public repository). Remove it, delete that key, and let scripts/ensure-vapid.mjs create a new secret.');
  if ('PUSH_TEST_ORIGIN' in v) problems.push('vars.PUSH_TEST_ORIGIN: test-only setting (local fake push service), must never be in production.');
  if ('AI_FAKE' in v) problems.push('vars.AI_FAKE: test-only setting (fake AI answers), must never be in production.');
  if (!cfg.ai || cfg.ai.binding !== 'AI') problems.push('ai: the Workers AI binding "AI" is missing (admin assistant).');
  if (v.PUBLIC_SITE_URL !== 'https://www.ohproclim.com') problems.push('vars.PUBLIC_SITE_URL must be https://www.ohproclim.com.');
  if (!/^https:\/\//.test(v.MEDIA_BASE_URL ?? '')) problems.push('vars.MEDIA_BASE_URL must be an https:// address.');
  if (cfg.workers_dev !== false) problems.push('workers_dev must be false (no public *.workers.dev address).');
  if (cfg.preview_urls !== false) problems.push('preview_urls must be false.');
  const routes = [...(cfg.routes ?? []), ...(cfg.route ? [cfg.route] : [])];
  if (routes.length === 0) problems.push('routes: the custom domain (www.ohproclim.com) is not configured yet.');
  return problems;
}

/** Problems with the Worker's secrets, given the names set on Cloudflare. */
export function checkSecrets(names) {
  const problems = [];
  for (const s of ['TURNSTILE_SECRET_KEY', 'IP_HASH_SALT', 'ADMIN_EMAIL'])
    if (!names.includes(s)) problems.push(`secret ${s} is not set (npx wrangler secret put ${s}).`);
  if (names.includes('DEV_ADMIN_EMAIL')) problems.push('secret DEV_ADMIN_EMAIL must be deleted (npx wrangler secret delete DEV_ADMIN_EMAIL).');
  if (names.includes('AI_FAKE')) problems.push('secret AI_FAKE must be deleted (test-only setting).');
  if (names.includes('PUSH_TEST_ORIGIN')) problems.push('secret PUSH_TEST_ORIGIN must be deleted (test-only setting).');
  // VAPID_PRIVATE_KEY is not required here: `npm run deploy` creates it
  // (scripts/ensure-vapid.mjs) when it is missing.
  return problems;
}

/**
 * v4: the illustrative images of the home page and services must all be in
 * src/assets/illustrations/ before going live (otherwise the services would
 * show placeholders). `missing` comes from scripts/build-images.mjs.
 */
export function checkIllustrations(missing) {
  return missing.map((m) => `illustrative image missing: ${m} (see docs/VISUAL_REDESIGN.md).`);
}

/**
 * Public exposure of the R2 buckets, from the output of
 * `wrangler r2 bucket dev-url get <bucket>` and `wrangler r2 bucket domain list <bucket>`.
 * The private bucket must have no public address at all; the media bucket
 * is public only through media.ohproclim.com (r2.dev URL off).
 */
export function checkBuckets({ privateDevUrl, privateDomains, mediaDevUrl, mediaDomains }) {
  const problems = [];
  const devOn = (t) => /Public access is enabled at/.test(t);
  const domains = (t) => (/There are no custom domains connected/.test(t) ? [] : [...t.matchAll(/domain:\s*(\S+)/g)].map((m) => m[1]));
  if (devOn(privateDevUrl)) problems.push('PRIVATE bucket ohproclim-private has a public r2.dev URL: disable it (npx wrangler r2 bucket dev-url disable ohproclim-private).');
  if (domains(privateDomains).length) problems.push(`PRIVATE bucket ohproclim-private has a public custom domain (${domains(privateDomains).join(', ')}): remove it.`);
  if (devOn(mediaDevUrl)) problems.push('MEDIA bucket ohproclim-media has its r2.dev URL on: disable it, photos must be served only by media.ohproclim.com.');
  if (!domains(mediaDomains).includes('media.ohproclim.com')) problems.push('MEDIA bucket ohproclim-media is not connected to media.ohproclim.com.');
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const problems = checkConfig(parseJsonc(readFileSync(`${root}/wrangler.jsonc`, 'utf8')));
  if (process.argv.includes('--secrets')) {
    const { MISSING_ILLUSTRATIONS } = await import('./build-images.mjs');
    problems.push(...checkIllustrations(MISSING_ILLUSTRATIONS));
    try {
      const out = execFileSync('npx', ['wrangler', 'secret', 'list', '--format', 'json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      problems.push(...checkSecrets(JSON.parse(out.slice(out.indexOf('['))).map((s) => s.name)));
    } catch (err) {
      problems.push(`could not list the Worker secrets (${String(err.message ?? err).split('\n')[0]}).`);
    }
    try {
      const w = (...a) => execFileSync('npx', ['wrangler', 'r2', 'bucket', ...a], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      problems.push(
        ...checkBuckets({
          privateDevUrl: w('dev-url', 'get', 'ohproclim-private'),
          privateDomains: w('domain', 'list', 'ohproclim-private'),
          mediaDevUrl: w('dev-url', 'get', 'ohproclim-media'),
          mediaDomains: w('domain', 'list', 'ohproclim-media'),
        }),
      );
    } catch (err) {
      problems.push(`could not check the R2 buckets' public access (${String(err.message ?? err).split('\n')[0]}).`);
    }
  }
  if (problems.length) {
    console.error('✗ Not ready for production:\n' + problems.map((p) => `  - ${p}`).join('\n'));
    process.exit(1);
  }
  console.log('✓ Production configuration checked.');
}
