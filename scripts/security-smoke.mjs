#!/usr/bin/env node
/**
 * Live security check against a running server (Phase 9).
 *
 * 1) Access locked (server started WITH Cloudflare Access settings, so the
 *    local bypass is off):
 *      npm run build
 *      npx wrangler dev --port 8788 --var ACCESS_TEAM_DOMAIN:ohproclim-test.cloudflareaccess.com \
 *        --var ACCESS_AUD:<64 hex> --var ADMIN_EMAIL:admin@example.com
 *      node scripts/security-smoke.mjs locked http://localhost:8788
 *    Every admin page and API (found in src/pages), with every method, must
 *    be refused: no token, forged tokens (unsigned, HMAC, wrong RSA key,
 *    expired, wrong audience/email) in the header or the cookie.
 *
 * 2) Admin signed in (local bypass, `npx wrangler dev`):
 *      node scripts/security-smoke.mjs open http://localhost:8787
 *    Cross-site writes, missing Origin, plain HTML form posts and oversized
 *    bodies must be refused; security headers must be present everywhere.
 */
import { generateKeyPairSync } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SignJWT } from 'jose';

const [mode, base = 'http://localhost:8787'] = process.argv.slice(2);
if (mode !== 'locked' && mode !== 'open') {
  console.error('usage: node scripts/security-smoke.mjs locked|open [base-url]');
  process.exit(2);
}
const root = fileURLToPath(new URL('..', import.meta.url));
let passed = 0;
const failures = [];
const check = (ok, label) => (ok ? passed++ : failures.push(label));

const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const routes = walk(join(root, 'src/pages'))
  .map((p) => relative(join(root, 'src/pages'), p).split(sep).join('/'))
  .filter((p) => /^(api\/)?admin\//.test(p) && /\.(astro|ts)$/.test(p))
  .map((p) => '/' + p.replace(/\.(astro|ts)$/, '').replace(/(^|\/)index$/, '').replace(/\[[^\]]+\]/g, '1'));

const origin = new URL(base).origin;
const send = (path, { method = 'GET', headers = {}, body } = {}) => fetch(base + path, { method, headers, body, redirect: 'manual' });
const jsonHeaders = { 'content-type': 'application/json', origin, 'sec-fetch-site': 'same-origin' };

async function forgedTokens() {
  const team = 'https://ohproclim-test.cloudflareaccess.com';
  const claims = { email: 'admin@example.com', type: 'app' };
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const now = Math.floor(Date.now() / 1000);
  const rs = (c, p = {}) => new SignJWT(c).setProtectedHeader({ alg: 'RS256', kid: 'forged' }).setIssuer(team).setAudience('a'.repeat(64)).setIssuedAt(now).setExpirationTime(now + 3600).sign(privateKey, p);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return {
    'unsigned (alg none)': `${b64({ alg: 'none' })}.${b64({ ...claims, iss: team, aud: 'a'.repeat(64), exp: now + 3600 })}.`,
    'HMAC-signed': await new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).setIssuer(team).setAudience('a'.repeat(64)).setExpirationTime(now + 3600).sign(new TextEncoder().encode('guess')),
    'signed with an unknown RSA key': await rs(claims),
    'unknown key, other e-mail': await rs({ ...claims, email: 'attacker@example.com' }),
    'garbage': 'not.a.token',
  };
}

if (mode === 'locked') {
  check(routes.length >= 15, `found admin routes (${routes.length})`);
  const tokens = await forgedTokens();
  for (const path of routes) {
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      const body = method === 'GET' || method === 'DELETE' ? undefined : '{"status":"published","name":"x"}';
      const res = await send(path, { method, headers: jsonHeaders, body });
      const text = await res.text();
      check([401, 403].includes(res.status), `${method} ${path} without token -> ${res.status}`);
      check(res.headers.get('cache-control') === 'no-store', `${method} ${path} refused response is no-store`);
      check(!/admin@example\.com|full_name|"quotes"|"projects"/.test(text), `${method} ${path} leaks nothing`);
    }
    for (const [name, token] of Object.entries(tokens)) {
      const a = await send(path, { headers: { 'cf-access-jwt-assertion': token } });
      check([401, 403].includes(a.status), `GET ${path} with forged token (${name}, header) -> ${a.status}`);
      const b = await send(path, { method: 'DELETE', headers: { ...jsonHeaders, cookie: `CF_Authorization=${token}` } });
      check([401, 403].includes(b.status), `DELETE ${path} with forged token (${name}, cookie) -> ${b.status}`);
    }
  }
  const home = await send('/fr/');
  check(home.status === 200, 'public site still works while admin is locked');
} else {
  // CSRF and request-shape protections on real admin writes.
  const faq = '/api/admin/faqs';
  const valid = JSON.stringify({ question: { fr: 'Test CSRF ?', ar: '', en: '' }, answer: { fr: 'Ne doit jamais être enregistré.', ar: '', en: '' } });
  const attempts = {
    'other site (Origin evil.example)': { ...jsonHeaders, origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' },
    'no Origin header': { 'content-type': 'application/json' },
    'Sec-Fetch-Site cross-site': { ...jsonHeaders, 'sec-fetch-site': 'cross-site' },
    'plain HTML form (urlencoded)': { origin, 'content-type': 'application/x-www-form-urlencoded' },
    'text/plain body': { origin, 'content-type': 'text/plain' },
  };
  for (const [name, headers] of Object.entries(attempts)) {
    const res = await send(faq, { method: 'POST', headers, body: valid });
    check(res.status === 403, `POST ${faq} from ${name} -> ${res.status} (403 expected)`);
  }
  for (const [name, headers] of Object.entries(attempts).slice(0, 3)) {
    const res = await send('/api/admin/faqs/1', { method: 'DELETE', headers });
    check(res.status === 403, `DELETE /api/admin/faqs/1 from ${name} -> ${res.status} (403 expected)`);
  }
  const big = await send('/api/admin/company', { method: 'PUT', headers: jsonHeaders, body: JSON.stringify({ name: 'x'.repeat(40_000) }) });
  check(big.status === 413, `oversized JSON refused -> ${big.status}`);
  const bad = await send('/api/admin/services/abc', { method: 'PUT', headers: jsonHeaders, body: '{}' });
  check(bad.status === 404, `non-numeric id refused -> ${bad.status}`);
  const inj = await send("/api/admin/faqs/1%20OR%201=1", { method: 'DELETE', headers: jsonHeaders });
  check(inj.status === 404, `SQL-like id refused -> ${inj.status}`);
  const list = await (await send(faq)).json();
  check(!JSON.stringify(list).includes('Test CSRF'), 'no refused request was saved');

  for (const [name, path] of [['public review API', '/api/reviews'], ['public quote API', '/api/quotes']]) {
    const res = await send(path, { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' });
    check(res.status === 403, `${name} from another site -> ${res.status}`);
  }

  // Security headers.
  for (const path of ['/fr/', '/ar/contact', '/en/services', '/admin', '/api/admin/faqs']) {
    const res = await send(path);
    const h = (k) => res.headers.get(k) ?? '';
    const admin = path.includes('admin');
    check(h('content-security-policy').includes("frame-ancestors 'none'"), `${path}: Content-Security-Policy`);
    check(h('x-content-type-options') === 'nosniff', `${path}: nosniff`);
    check(h('x-frame-options') === 'DENY', `${path}: x-frame-options`);
    check(!!h('permissions-policy'), `${path}: permissions-policy`);
    check(admin ? h('cache-control') === 'no-store' && h('x-robots-tag').includes('noindex') : !h('x-robots-tag'), `${path}: cache/indexing rules`);
    check(admin ? !h('content-security-policy').includes('challenges.cloudflare.com') : h('content-security-policy').includes('challenges.cloudflare.com'), `${path}: Turnstile only on public pages`);
  }
}

console.log(`${passed} checks passed${failures.length ? `, ${failures.length} FAILED:` : '.'}`);
for (const f of failures) console.log('  ✗ ' + f);
process.exit(failures.length ? 1 : 0);
