/**
 * E2E: visual balance of the home page (v4).
 *
 * Home in FR / AR / EN at 1440, 1280, 768, 390 and 360 px wide:
 *  - heading sizes stay within the agreed scale (hero, section titles,
 *    service card titles, body text);
 *  - the hero is neither too tall nor too short and its 3 buttons (quote,
 *    WhatsApp, call on the WhatsApp number) are on screen;
 *  - the company image is 4:3 to 5:4 and not taller than its text column
 *    allows; the six service images share one ratio (16:9, 2:1 on phones) and take
 *    roughly 40–50 % of their card;
 *  - no horizontal overflow, no broken image, every image has a size;
 *  - images below the fold are lazy, the hero image is high priority;
 *  - the WhatsApp floating button does not cover the hero buttons;
 *  - project photos (Réalisations) are all 3:2, the same size, and small:
 *    3 per row on computers, 2 on tablets, a sideways row on phones.
 * Screenshots of the hero, company, services and projects sections go to
 * .e2e/shots/visual/.
 */
const { BROWSER, B, shots, FAKE_TURNSTILE } = require('./env.cjs');
const engine = require('playwright')[BROWSER];
const SHOTS = shots('visual');
const metrics = [];

let checks = 0;
const problems = [];
const ok = (c, m) => {
  checks++;
  if (!c) problems.push(m);
};
const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'laptop-1280', width: 1280, height: 800 },
  { name: 'tablet-768', width: 768, height: 1024, isMobile: true, hasTouch: true },
  { name: 'mobile-390', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'mobile-360', width: 360, height: 740, isMobile: true, hasTouch: true },
];
const LANGS = ['fr', 'ar', 'en'];
// Font sizes in px: [min, max] by viewport class. Arabic titles use a
// non-condensed font, so they are allowed to be a little smaller.
const desk = (w) => w >= 1024;
const RANGE = {
  h1: (w) => (desk(w) ? [44, 64] : [30, 44]),
  h2: (w) => (desk(w) ? [32, 46] : [24, 38]),
  card: (w) => (desk(w) ? [19, 24] : [17, 22]),
  body: () => [15, 18.5],
};
const inRange = (v, [a, b]) => v >= a - 0.5 && v <= b + 0.5;

(async () => {
  const browser = await engine.launch();
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, reducedMotion: 'reduce' });
    // The home page now has the review form, which loads Turnstile when it comes near: stand-in, no outside network.
    await ctx.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }));
    const page = await ctx.newPage();
    for (const lang of LANGS) {
      const where = `${vp.name} /${lang}/`;
      const res = await page.goto(`${B}/${lang}/`, { waitUntil: 'networkidle' });
      ok(res && res.status() === 200, `${where}: status ${res && res.status()}`);
      // Load every lazy image, then come back to the top.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 500) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 40));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(300);

      const m = await page.evaluate(() => {
        const px = (el) => (el ? parseFloat(getComputedStyle(el).fontSize) : 0);
        const box = (el) => (el ? el.getBoundingClientRect() : null);
        const hero = document.querySelector('[data-section="hero"]');
        const heroImg = hero.querySelector('img');
        const heroBtns = [...hero.querySelectorAll('a[href*="quote-form"], a[href*="wa.me"], a[data-call]')].map((a) => box(a));
        const ent = document.querySelector('[data-section="entreprise"]');
        const entImg = ent.querySelector('img, [role=img]');
        const entText = ent.querySelector('h2').parentElement.parentElement;
        const services = document.querySelector('[data-section="services"]');
        const cards = [...services.querySelectorAll('ul > li')].map((li) => {
          const media = li.firstElementChild;
          return { card: box(li).height, media: box(media).height, mw: box(media).width, title: px(li.querySelector('h3')), titleLines: Math.round(box(li.querySelector('h3')).height / parseFloat(getComputedStyle(li.querySelector('h3')).lineHeight)) };
        });
        const imgs = [...document.images];
        const projects = [...document.querySelectorAll('[data-section="projects"] [data-project-grid] > article')].map((a) => {
          const r = a.firstElementChild.getBoundingClientRect();
          return { w: r.width, h: r.height, top: Math.round(a.getBoundingClientRect().top) };
        });
        const fab = document.querySelector('[data-whatsapp-fab], a.fixed[href*="wa.me"]');
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          h1: px(document.querySelector('h1')),
          h1Lines: Math.round(box(document.querySelector('h1')).height / parseFloat(getComputedStyle(document.querySelector('h1')).lineHeight)),
          h2: [...document.querySelectorAll('main h2, h2.text-h2')].filter((h) => h.classList.contains('text-h2')).map(px),
          body: px(services.querySelector('ul > li p')),
          hero: { h: box(hero).height, img: heroImg ? { lazy: heroImg.loading, prio: heroImg.getAttribute('fetchpriority') } : null, btns: heroBtns },
          ent: { w: entImg ? box(entImg).width : 0, h: entImg ? box(entImg).height : 0, textH: box(entText).height },
          cards,
          broken: imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src),
          noSize: imgs.filter((i) => !i.getAttribute('width') || !i.getAttribute('height')).map((i) => i.src),
          eagerBelow: imgs.filter((i) => !/\/_img\/logo-/.test(i.src) && i.loading !== 'lazy' && i.getBoundingClientRect().top + window.scrollY > window.innerHeight * 1.5).map((i) => i.src),
          fab: fab ? box(fab) : null,
          projects,
        };
      });

      metrics.push({ page: where, h1: m.h1, h1Lines: m.h1Lines, h2: [...new Set(m.h2)], heroHeight: Math.round(m.hero.h), companyImage: `${Math.round(m.ent.w)}×${Math.round(m.ent.h)}`, companyText: Math.round(m.ent.textH), cardTitle: m.cards[0]?.title, serviceImageShare: m.cards.map((c) => Math.round((c.media / c.card) * 100)) });
      ok(m.overflow <= 0, `${where}: horizontal overflow ${m.overflow}px`);
      ok(m.broken.length === 0, `${where}: broken images ${m.broken.join(', ')}`);
      ok(m.noSize.length === 0, `${where}: images without width/height ${m.noSize.join(', ')}`);
      ok(m.eagerBelow.length === 0, `${where}: images below the fold not lazy ${m.eagerBelow.join(', ')}`);
      ok(inRange(m.h1, RANGE.h1(vp.width)), `${where}: hero title ${m.h1}px, expected ${RANGE.h1(vp.width)}`);
      ok(m.h1Lines <= (desk(vp.width) ? 3 : 4), `${where}: hero title on ${m.h1Lines} lines`);
      for (const h of m.h2) ok(inRange(h, RANGE.h2(vp.width)), `${where}: section title ${h}px, expected ${RANGE.h2(vp.width)}`);
      ok(inRange(m.body, RANGE.body()), `${where}: card text ${m.body}px`);
      // Hero height: 600–760 px on computers, 480–640 on phones and tablets.
      const [hmin, hmax] = desk(vp.width) ? [600, 760] : [480, 640];
      ok(m.hero.h >= hmin && m.hero.h <= hmax, `${where}: hero height ${Math.round(m.hero.h)}px, expected ${hmin}–${hmax}`);
      ok(m.hero.img && m.hero.img.prio === 'high' && m.hero.img.lazy !== 'lazy', `${where}: hero image must load first (${JSON.stringify(m.hero.img)})`);
      ok(m.hero.btns.length === 3 && m.hero.btns.every((b) => b.bottom <= vp.height), `${where}: the 3 hero buttons (quote, WhatsApp, call) visible without scrolling`);
      if (m.fab) for (const b of m.hero.btns) ok(!(m.fab.left < b.right && m.fab.right > b.left && m.fab.top < b.bottom && m.fab.bottom > b.top), `${where}: WhatsApp button covers a hero button`);
      // Company image: 4:3 to 5:4, not much taller than the text beside it.
      const r = m.ent.w / m.ent.h;
      ok(r > 1.2 && r < 1.4, `${where}: company image ratio ${r.toFixed(2)}, expected 4:3 to 5:4`);
      if (vp.width >= 768) ok(m.ent.h <= m.ent.textH * 1.6, `${where}: company image (${Math.round(m.ent.h)}px) dominates its text (${Math.round(m.ent.textH)}px)`);
      // Services: six cards, same image ratio, image 38–54 % of the card (Arabic summaries are shorter).
      ok(m.cards.length === 6, `${where}: ${m.cards.length} service cards`);
      for (const [i, c] of m.cards.entries()) {
        ok(Math.abs(c.mw / c.media - (vp.width < 640 ? 2 : 16 / 9)) < 0.03, `${where}: service ${i + 1} image ratio ${(c.mw / c.media).toFixed(2)}`);
        const share = c.media / c.card;
        ok(share >= 0.38 && share <= 0.54, `${where}: service ${i + 1} image is ${Math.round(share * 100)}% of the card`);
        ok(inRange(c.title, RANGE.card(vp.width)), `${where}: service ${i + 1} title ${c.title}px`);
        ok(c.titleLines <= 2, `${where}: service ${i + 1} title on ${c.titleLines} lines`);
      }
      const heights = new Set(m.cards.map((c) => Math.round(c.media)));
      ok(heights.size === 1, `${where}: service images of different heights ${[...heights]}`);
      // Projects: same 3:2 photo everywhere, never taller than 280 px.
      if (m.projects.length) {
        for (const [i, p] of m.projects.entries()) {
          ok(Math.abs(p.w / p.h - 1.5) < 0.03, `${where}: project ${i + 1} photo ratio ${(p.w / p.h).toFixed(2)}`);
          ok(p.h <= 280, `${where}: project ${i + 1} photo ${Math.round(p.h)}px tall`);
        }
        ok(new Set(m.projects.map((p) => Math.round(p.h))).size === 1, `${where}: project photos of different sizes`);
        const perRow = m.projects.filter((p) => p.top === m.projects[0].top).length;
        const want = vp.width >= 1024 ? 3 : vp.width >= 640 ? 2 : null;
        if (want) ok(perRow === Math.min(want, m.projects.length), `${where}: ${perRow} projects per row, expected ${want}`);
        else ok(m.projects[0].w < vp.width * 0.85, `${where}: phone project card ${Math.round(m.projects[0].w)}px wide (row scrolls sideways)`);
      }
      metrics[metrics.length - 1].projectPhoto = m.projects[0] ? `${Math.round(m.projects[0].w)}×${Math.round(m.projects[0].h)}` : null;

      // Screenshots: the sticky header would cover the top of each section.
      await page.addStyleTag({ content: 'header.sticky{position:relative!important}' });
      for (const s of ['hero', 'entreprise', 'services', 'projects']) {
        const el = page.locator(`[data-section="${s}"]`);
        if (await el.count()) await el.screenshot({ path: `${SHOTS}${lang}-${vp.name}-${s}.png`, animations: 'disabled' });
      }
      await page.screenshot({ path: `${SHOTS}${lang}-${vp.name}-full.png`, fullPage: true, animations: 'disabled' });
    }
    await ctx.close();
  }
  await browser.close();
  require('node:fs').writeFileSync(SHOTS + 'metrics.json', JSON.stringify(metrics, null, 1));
  console.log(`visual: ${checks} checks, ${problems.length} problems`);
  for (const p of problems) console.log('  ✗ ' + p);
  process.exit(problems.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
