#!/usr/bin/env node
/**
 * READ-ONLY check of the DEPLOYED site (docs/DEPLOYMENT.md). Only reads
 * pages: it never signs in, never sends a form and changes nothing.
 *
 *   npm run check:live -- https://v2.ohproclim.com      test address (before the switch)
 *   npm run check:live -- https://www.ohproclim.com     after the switch (also checks ohproclim.com → www)
 *
 * Checks:
 *  - main pages in the 3 languages, sitemap, robots;
 *  - security headers;
 *  - HTTP → HTTPS;
 *  - the real Turnstile key is used (not the test key);
 *  - photos are served by media.ohproclim.com;
 *  - EVERY admin page and admin API is refused to a visitor who is not
 *    signed in (Cloudflare Access login page or 401/403);
 *  - the local test route of the weekly backup does nothing;
 *  - old-site addresses redirect.
 */
import { fileURLToPath } from 'node:url';

/** An admin address is protected if it is NOT served: Access login redirect, or refused. */
export function isProtected(status, location = '') {
  if (status === 401 || status === 403) return true;
  if (status >= 300 && status < 400) return /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com\//.test(location);
  return false;
}

/** Cloudflare's public Turnstile test site keys ("always passes / blocks / challenge"). */
export const isTestSiteKey = (key) => /^[123]x0{20,}A{2}$/.test(key);

const ADMIN = ['/admin', '/admin/', '/admin/projects', '/admin/quotes', '/admin/company', '/api/admin/projects', '/api/admin/quotes', '/api/admin/company', '/api/admin/backups', '/api/admin/storage', '/api/admin/media/projects/x.webp'];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = new URL(process.argv[2] ?? 'https://www.ohproclim.com');
  const production = base.host === 'www.ohproclim.com';
  let checks = 0;
  const problems = [];
  const ok = (c, m) => {
    checks++;
    if (!c) problems.push(m);
  };
  const get = (path, opts = {}) => fetch(new URL(path, base), { redirect: 'manual', signal: AbortSignal.timeout(20000), ...opts });

  // Pages.
  for (const p of ['/fr/', '/ar/', '/en/', '/fr/realisations/', '/ar/contact/', '/en/reviews/', '/fr/faq/', '/sitemap.xml', '/robots.txt']) {
    const r = await get(p);
    ok(r.status === 200, `${p}: status ${r.status}`);
  }
  const root = await get('/');
  ok(root.status >= 300 && root.status < 400, `/ redirects to a language (${root.status})`);

  // Headers.
  const home = await get('/fr/');
  const h = Object.fromEntries(home.headers);
  ok(/max-age=\d{7,}/.test(h['strict-transport-security'] ?? ''), 'HSTS header');
  ok((h['content-security-policy'] ?? '').includes("default-src 'self'"), 'Content-Security-Policy header');
  ok(h['x-frame-options'] === 'DENY' && h['x-content-type-options'] === 'nosniff', 'X-Frame-Options / X-Content-Type-Options');
  const html = await home.text();
  ok(html.includes('rel="canonical" href="https://www.ohproclim.com/fr/"'), 'canonical address is www.ohproclim.com');

  // HTTPS.
  const http = await fetch(`http://${base.host}/fr/`, { redirect: 'manual', signal: AbortSignal.timeout(20000) }).catch(() => null);
  ok(http && [301, 302, 307, 308].includes(http.status) && (http.headers.get('location') ?? '').startsWith('https://'), `http:// redirects to https:// (${http?.status})`);

  // Robots: indexing only on the real address.
  const robots = await (await get('/robots.txt')).text();
  ok(production ? robots.includes('Sitemap: https://www.ohproclim.com/sitemap.xml') && !/^Disallow: \/$/m.test(robots) : /^Disallow: \/$/m.test(robots), `robots.txt ${production ? 'allows indexing' : 'blocks indexing of this test address'}`);

  // Turnstile: real key.
  const contact = await (await get('/fr/contact/')).text();
  const key = contact.match(/data-sitekey="([^"]+)"/)?.[1] ?? '';
  ok(key && !isTestSiteKey(key), `Turnstile uses the real site key (found "${key || 'none'}")`);

  // Photos from media.ohproclim.com.
  const projects = await (await get('/fr/realisations/')).text();
  const photo = projects.match(/https:\/\/media\.ohproclim\.com\/projects\/[^"\s,]+\.(?:webp|jpg)/)?.[0];
  ok(!!photo, 'project photos are served from media.ohproclim.com');
  if (photo) {
    const r = await fetch(photo, { signal: AbortSignal.timeout(20000) });
    ok(r.status === 200 && /^image\//.test(r.headers.get('content-type') ?? ''), `a project photo loads (${r.status} ${r.headers.get('content-type')})`);
  }

  // Admin: refused to visitors (GET and POST).
  for (const p of ADMIN) {
    for (const method of ['GET', 'POST']) {
      const r = await get(p, { method, headers: { 'content-type': 'application/json', origin: base.origin }, ...(method === 'POST' ? { body: '{}' } : {}) });
      ok(isProtected(r.status, r.headers.get('location') ?? ''), `${method} ${p} is NOT protected (status ${r.status}, location ${r.headers.get('location')})`);
    }
  }

  // The local Wrangler test route of the weekly backup does nothing on Cloudflare.
  const cron = await get('/cdn-cgi/handler/scheduled?cron=17+2+*+*+SUN');
  ok(cron.status !== 200 || !/ok|scheduled/i.test(await cron.text()), `backup test route is not available (${cron.status})`);

  // Old-site addresses.
  const old = await get('/index.html');
  ok(old.status === 301 && old.headers.get('location')?.endsWith('/fr/'), `old /index.html redirects (${old.status})`);

  // ohproclim.com and the retired test address v2. → www (after the switch only).
  if (production) {
    const v2 = await fetch('https://v2.ohproclim.com/fr/faq/?x=1', { redirect: 'manual', signal: AbortSignal.timeout(20000) }).catch(() => null);
    ok(v2?.status === 301 && v2.headers.get('location') === 'https://www.ohproclim.com/fr/faq/?x=1', `v2.ohproclim.com redirects to www (${v2?.status} ${v2?.headers.get('location')})`);
    const apex = await fetch('https://ohproclim.com/fr/contact/?x=1', { redirect: 'manual', signal: AbortSignal.timeout(20000) }).catch(() => null);
    ok(apex?.status === 301 && apex.headers.get('location') === 'https://www.ohproclim.com/fr/contact/?x=1', `ohproclim.com redirects to www (${apex?.status} ${apex?.headers.get('location')})`);
  }

  if (problems.length) {
    console.error(`✗ ${base.origin}: ${problems.length} problem(s) out of ${checks} checks:\n` + problems.map((p) => `  - ${p}`).join('\n'));
    process.exit(1);
  }
  console.log(`✓ ${base.origin}: ${checks} checks passed.`);
}
