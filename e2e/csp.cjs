/**
 * E2E: Content-Security-Policy. Every admin screen and the public pages with
 * scripts load under the site's strict CSP: all interactive parts start
 * (Astro islands hydrated), and the browser reports no blocked script, style,
 * image or connection, and no other error or warning.
 */
const { B, FAKE_TURNSTILE } = require('./env.cjs');
const { BROWSER } = require('./env.cjs');
const engine = require('playwright')[BROWSER];

(async () => {
  const b = await engine.launch();
  const ctx = await b.newContext();
  // Cloudflare Turnstile cannot load in tests: a local stand-in is served at its address.
  await ctx.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }));
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errs.push(`${p.url()}: ${m.text().slice(0, 200)}`));
  p.on('pageerror', (e) => errs.push(`${p.url()}: ${e}`));
  let bad = 0;
  const pages = ['/admin', '/admin/company', '/admin/services', '/admin/faq', '/admin/projects', '/admin/projects/new', '/admin/reviews', '/admin/quotes', '/admin/invoices', '/admin/invoices/new', '/admin/clients', '/admin/estimates', '/admin/estimates/new', '/admin/employees', '/admin/employees/pointage', '/fr/', '/fr/contact', '/ar/contact', '/en/reviews', '/ar/reviews', '/fr/realisations/', '/fr/faq/'];
  for (const u of pages) {
    const r = await p.goto(B + u, { waitUntil: 'networkidle' });
    const csp = r.headers()['content-security-policy'] ?? '';
    const islands = await p.evaluate(() => [...document.querySelectorAll('astro-island')].map((i) => !i.hasAttribute('ssr')));
    const good = r.status() === 200 && csp.includes("script-src") && islands.every(Boolean);
    if (!good) bad++;
    console.log(`${good ? '•' : 'PROBLEM'} ${u}: status ${r.status()}, CSP ${csp ? 'present' : 'MISSING'}, ${islands.length} interactive parts, ${islands.filter(Boolean).length} started`);
  }
  await b.close();
  if (errs.length) console.log(errs.map((e) => `PROBLEM ${e}`).join('\n'));
  if (bad || errs.length) {
    console.log(`${pages.length} pages, ${bad + errs.length} problems`);
    process.exit(1);
  }
  console.log(`${pages.length} pages under CSP, 0 browser errors or warnings`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
