/** E2E: seo. Run with `npm run test:e2e` (docs/TESTING.md). */
const { B, IN, TMP, shots, FAKE_TURNSTILE, sharp: loadSharp, root, LOCAL } = require('./env.cjs');
const SHOTS = shots('seo');
const sharp = loadSharp();
// Phase 11 SEO crawl: every URL of the sitemap is fetched from the local server
// and checked (status, title, description, canonical, hreflang, h1, alt,
// JSON-LD, Open Graph). Plus robots, redirects and cache headers.
const SITE = 'https://www.ohproclim.com';
const local = (u) => u.replace(SITE, B);
let checks = 0;
const problems = [];
const notes = [];
const { execSync } = require('child_process');
const curl = (args) => execSync(`curl -s ${args}`).toString();
const ok = (c, m) => { checks++; if (!c) problems.push(m); };

(async () => {
  const sm = await (await fetch(B + '/sitemap.xml')).text();
  const urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  console.log('sitemap URLs:', urls.length);
  ok(new Set(urls).size === urls.length, 'sitemap has duplicate URLs');
  // alternates per loc
  const alts = {};
  for (const block of sm.split('<url>').slice(1)) {
    const loc = block.match(/<loc>([^<]+)</)[1];
    alts[loc] = Object.fromEntries([...block.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  }

  const titles = new Map();
  const descs = new Map();
  for (const url of urls) {
    const res = await fetch(local(url), { redirect: 'manual' });
    ok(res.status === 200, `${url}: status ${res.status}`);
    const h = await res.text();
    const lang = url.split('/')[3];
    ok(h.includes(`<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"`), `${url}: html lang/dir`);
    const dec = (t) => t?.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    const title = dec((h.match(/<title>([^<]*)<\/title>/) || [])[1]);
    ok(title && title.length >= 10 && title.length <= 80, `${url}: title length ${title?.length} "${title}"`);
    if (title.length > 65) notes.push(`${url}: long title (${title.length}), may be shortened in results`);
    const tkey = lang + title;
    if (titles.has(tkey)) problems.push(`${url}: same title as ${titles.get(title)}`); else titles.set(tkey, url);
    checks++;
    const desc = dec((h.match(/<meta name="description" content="([^"]*)"/) || [])[1]);
    ok(desc && desc.length >= 25 && desc.length <= 170, `${url}: description length ${desc?.length}`);
    if (desc && desc.length < 60) notes.push(`${url}: short description (${desc.length}) "${desc}"`);
    if (desc) { if (descs.has(desc)) problems.push(`${url}: same description as ${descs.get(desc)}`); else descs.set(desc, url); checks++; }
    const canonical = (h.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
    ok(canonical === url, `${url}: canonical ${canonical}`);
    ok(!/name="robots" content="noindex/.test(h), `${url}: noindex on a sitemap page`);
    const hreflang = Object.fromEntries([...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]));
    ok(JSON.stringify(hreflang) === JSON.stringify(alts[url]), `${url}: hreflang differs from sitemap ${JSON.stringify(hreflang)}`);
    ok((h.match(/<h1[\s>]/g) || []).length === 1, `${url}: h1 count ${(h.match(/<h1[\s>]/g) || []).length}`);
    for (const img of h.match(/<img\b[^>]*>/g) || []) ok(/\salt(=|\s|>)/.test(img), `${url}: img without alt ${img.slice(0, 80)}`);
    const lds = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const types = [];
    for (const s of lds) {
      try { types.push(JSON.parse(s)['@type']); checks++; } catch { problems.push(`${url}: JSON-LD does not parse`); }
    }
    const path = new URL(url).pathname;
    const isHome = /^\/(fr|ar|en)\/$/.test(path);
    ok(isHome ? types.includes('HVACBusiness') && types.includes('WebSite') : types.includes('BreadcrumbList'), `${url}: JSON-LD types ${types}`);
    if (/\/contact\/$/.test(path)) ok(types.includes('HVACBusiness'), `${url}: contact without business data`);
    if (/\/faq\/$/.test(path)) ok(types.includes('FAQPage'), `${url}: faq without FAQPage`);
    if (/\/services\/[^/]+\/$/.test(path)) ok(types.includes('Service'), `${url}: service without Service`);
    ok(/<meta property="og:image" content="https?:\/\/[^"]+"/.test(h) && h.includes('og:image:width'), `${url}: og:image`);
    ok(h.includes(`<meta property="og:url" content="${url}"`), `${url}: og:url`);
    // forbidden claims (D1/D2/D3) must not appear in structured data
    for (const s of lds) ok(!/foundingDate|aggregateRating|openingHours|priceRange|Marriott|Méridien|AXA|Lydec|24\/7/i.test(s), `${url}: forbidden claim in JSON-LD`);
  }

  // default OG image is reachable and a real JPEG 1200x630
  const og = (await (await fetch(B + '/fr/')).text()).match(/og:image" content="https:\/\/www\.ohproclim\.com([^"]+)"/)[1];
  const ogRes = await fetch(B + og);
  ok(ogRes.status === 200 && ogRes.headers.get('content-type') === 'image/jpeg', 'default og image served as JPEG');
  ok(/immutable/.test(ogRes.headers.get('cache-control') || ''), 'og image cached for a year');

  // robots
  ok((await (await fetch(B + '/robots.txt')).text()) === 'User-agent: *\nDisallow: /\n', 'robots blocks localhost');
  const robotsWww = curl(`-H "Host: www.ohproclim.com" ${B}/robots.txt`);
  ok(/Disallow: \/admin/.test(robotsWww) && /Sitemap: https:\/\/www\.ohproclim\.com\/sitemap\.xml/.test(robotsWww), 'robots on www');

  // sitemap never lists admin, api, drafts
  ok(!/\/admin|\/api\//.test(sm), 'sitemap has no admin/api URL');

  // redirects
  for (const [from, to] of [['/index.html', '/fr/'], ['/realisations/hotel_marriott_rabat.jpeg', '/fr/realisations/'], ['/types/vrv_vrf.jpg', '/fr/services/'], ['/logo.jpeg', '/icon-512.png']]) {
    const r = await fetch(B + from, { redirect: 'manual' });
    ok(r.status === 301 && new URL(r.headers.get('location'), B).pathname === to, `redirect ${from} -> ${r.status} ${r.headers.get('location')}`);
  }
  const apex = curl(`-o /dev/null -w "%{http_code} %{redirect_url}" -H "Host: ohproclim.com" ${B}/fr/faq/?x=1`);
  ok(apex === '301 https://www.ohproclim.com/fr/faq/?x=1', 'apex -> www 301: ' + apex);
  const root = await fetch(B + '/', { redirect: 'manual', headers: { 'accept-language': 'ar-MA,ar;q=0.9' } });
  ok(root.status === 302 && root.headers.get('location') === '/ar/', '/ still negotiates the language (302)');

  // drafts are 404 and absent
  const x = await fetch(B + '/fr/realisations/projet-inexistant/');
  ok(x.status === 404 && /noindex/.test(await x.text()), 'unknown project: 404 + noindex');

  // build-time images: cached a year, WebP, reasonable size
  const home = await (await fetch(B + '/fr/')).text();
  const imgs = [...new Set([...home.matchAll(/\/_img\/[^" ,]+/g)].map((m) => m[0]))];
  for (const p of imgs) {
    const r = await fetch(B + p);
    const len = (await r.arrayBuffer()).byteLength;
    ok(r.status === 200 && /immutable/.test(r.headers.get('cache-control')) && len < 120_000, `${p}: ${r.status} ${r.headers.get('cache-control')} ${len}`);
  }
  ok(!/\/_image\?/.test(home), 'no /_image passthrough left');
  console.log('build-time images checked:', imgs.length);

  console.log(`${checks} checks, ${problems.length} problems`);
  for (const p of problems) console.log('  ✗', p);
  for (const n of notes) console.log('  note:', n);
  process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
