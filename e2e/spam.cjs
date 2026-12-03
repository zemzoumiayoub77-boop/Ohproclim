/**
 * E2E: spam protection of the public forms (reviews, quote requests), tested
 * the way a robot would: direct requests, no browser.
 *
 * Runs against the "locked" test server, whose Turnstile key is Cloudflare's
 * public "always fails" test key: every anti-robot check fails there, as it
 * would for a robot on the real site. Nothing may be stored.
 */
const { execSync } = require('node:child_process');
const { B, root, LOCAL } = require('./env.cjs');

let checks = 0;
const ok = (c, m) => {
  checks++;
  if (!c) throw new Error('ASSERT: ' + m);
  console.log('• ok', m);
};
const counts = () =>
  JSON.parse(execSync(`npx wrangler d1 execute DB ${LOCAL} --json --command "SELECT (SELECT COUNT(*) FROM testimonials) AS t, (SELECT COUNT(*) FROM quote_requests) AS q"`, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString())[0].results[0];
const review = (body, headers = { origin: B }) => fetch(B + '/api/reviews', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const quote = (data, headers = { origin: B }) => {
  const f = new FormData();
  f.append('data', JSON.stringify(data));
  return fetch(B + '/api/quotes', { method: 'POST', headers, body: f });
};
const good = { name: 'Robot Test', city: 'Rabat', rating: 5, body: 'Un texte d’avis tout à fait normal, assez long pour passer.', lang: 'fr', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' };
const goodQuote = { fullName: 'Robot Test', phone: '0661234567', city: 'Rabat', service: 'installation-climatisation', description: 'Installation de deux climatiseurs dans un appartement.', lang: 'fr', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' };

(async () => {
  const before = counts();
  let r;

  // Requests from another site or without origin (forged forms).
  r = await review(good, { origin: 'https://evil.example' });
  ok(r.status === 403, `review from another site refused (${r.status})`);
  r = await review(good, {});
  ok(r.status === 403, `review without Origin refused (${r.status})`);
  r = await quote(goodQuote, { origin: 'https://evil.example' });
  ok(r.status === 403, `quote from another site refused (${r.status})`);

  // Honeypot: robots get a fake success, nothing is stored.
  r = await review({ ...good, website: 'http://spam.example' });
  ok(r.status === 200 && (await r.json()).id === null, 'review honeypot: fake success, no id');
  r = await quote({ ...goodQuote, website: 'http://spam.example' });
  ok(r.status === 200 && (await r.json()).id === null, 'quote honeypot: fake success, no id');

  // Content rules.
  r = await review({ ...good, body: 'Super service, voir http://promo.example pour des offres !' });
  ok(r.status === 400 && (await r.json()).fields?.body === 'links', 'review with a link refused');
  r = await review('x'.repeat(9000));
  ok(r.status === 413, `oversized review refused (${r.status})`);
  r = await review('{not json');
  ok(r.status === 400, 'malformed review refused');
  r = await quote({ ...goodQuote, service: "x'; DROP TABLE quote_requests; --" });
  ok(r.status === 400, 'quote with an unknown service refused');

  // Turnstile: every check fails on this server, like for a robot.
  r = await review(good);
  ok(r.status === 403 && (await r.json()).error === 'captcha', 'review failing Turnstile refused');
  r = await quote(goodQuote);
  ok(r.status === 403 && (await r.json()).error === 'captcha', 'quote failing Turnstile refused');
  r = await review({ ...good, turnstileToken: undefined });
  ok(r.status === 403, 'review without Turnstile token refused');

  // Rate limit: 2 attempts per 10 minutes per connection (the two above used them).
  r = await review(good);
  ok(r.status === 429, `3rd review attempt in 10 minutes rate-limited (${r.status})`);

  const after = counts();
  ok(after.t === before.t && after.q === before.q, `nothing stored (reviews ${before.t} → ${after.t}, quotes ${before.q} → ${after.q})`);
  const page = await (await fetch(B + '/fr/avis/')).text();
  ok(!page.includes('Robot Test'), 'nothing shown on the reviews page');
  console.log(`${checks} spam checks passed`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
