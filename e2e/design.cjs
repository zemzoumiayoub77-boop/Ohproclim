/**
 * E2E: design and animations (2026-12 redesign in the style of the first site).
 *
 * Home and a few inner pages, in the three languages, on a phone and a desktop:
 *  - the condensed display font is loaded (Latin) and Arabic titles keep the
 *    Arabic font, in normal case;
 *  - under the hero, a bar shows the latest real project and the services strip follows;
 *  - after scrolling to the bottom, every animated ("reveal") block is fully
 *    visible: no content can stay hidden;
 *  - with "reduce motion", nothing is hidden or moving at all;
 *  - the header has no contact bar (removed at the owner's request); the
 *    phone links it still has (mobile menu) are the company's saved numbers.
 * Full-page screenshots go to .e2e/shots/design/ to compare by eye.
 */
const { BROWSER, B, shots, turnstileStub } = require('./env.cjs');
const engine = require('playwright')[BROWSER];
const SHOTS = shots('design');

let checks = 0;
const problems = [];
const ok = (c, m) => {
  checks++;
  if (!c) problems.push(m);
};
const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'desktop', width: 1366, height: 900 },
];
const PAGES = { fr: ['/fr/', '/fr/services/', '/fr/contact/'], ar: ['/ar/', '/ar/services/'], en: ['/en/', '/en/projects/'] };

const scrollThrough = (page) =>
  page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, document.body.scrollHeight);
    await new Promise((r) => setTimeout(r, 2500));
  });

(async () => {
  const { company } = await (await fetch(B + '/api/admin/company')).json();
  const browser = await engine.launch();
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch });
    await turnstileStub(ctx); // the contact form's anti-spam widget is external
    const page = await ctx.newPage();
    for (const [lang, paths] of Object.entries(PAGES)) {
      for (const p of paths) {
        const where = `${vp.name} ${p}`;
        const res = await page.goto(B + p, { waitUntil: 'networkidle' });
        ok(res && res.status() === 200, `${where}: status ${res && res.status()}`);
        const h1 = await page.evaluate(() => {
          const h = document.querySelector('h1');
          const cs = getComputedStyle(h);
          return { font: cs.fontFamily, transform: cs.textTransform, text: h.textContent.trim() };
        });
        if (lang === 'ar') {
          ok(/IBM Plex Sans Arabic/.test(h1.font.split(',')[0]), `${where}: Arabic title font (${h1.font})`);
          ok(h1.transform === 'none', `${where}: Arabic title not in capitals`);
        } else {
          ok(/Bebas Neue/.test(h1.font), `${where}: display font on the title (${h1.font})`);
          ok(await page.evaluate(() => document.fonts.check('40px "Bebas Neue"')), `${where}: display font loaded`);
        }
        if (p.split('/').length === 3) {
          // Home page
          ok((await page.locator('[data-recent], .animate-marquee').count()) === 0, `${where}: no bar or scrolling strip under the hero`);
          ok((await page.locator('#review-form-el #rv-name').count()) === 1, `${where}: review form fields on the home page`);
        }
        await scrollThrough(page);
        const hidden = await page.evaluate(() =>
          [...document.querySelectorAll('[data-reveal]')].filter((el) => getComputedStyle(el).opacity !== '1').map((el) => `${el.tagName}.${el.className.slice(0, 40)} (${getComputedStyle(el).opacity})`),
        );
        ok(hidden.length === 0, `${where}: ${hidden.length} animated block(s) still hidden after scrolling: ${hidden.join(' | ')}`);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}${vp.name}-${p.replace(/\//g, '_')}full.png`, fullPage: true });
        await page.screenshot({ path: `${SHOTS}${vp.name}-${p.replace(/\//g, '_')}top.png` });
      }
    }
    if (vp.name === 'desktop') {
      const bar = await page.locator('[data-site-header] a[href^="tel:"]').evaluateAll((as) => as.map((a) => a.getAttribute('href').replace(/\D/g, '')));
      const saved = company.phones.map((x) => x.replace(/\D/g, ''));
      ok(bar.every((x) => saved.includes(x)), `header phones are the saved ones (${bar})`);
      ok((await page.locator('[data-site-header] a[href^="mailto:"]').count()) === 0, 'no contact bar in the header');
    }
    await ctx.close();
  }

  // One jump to the bottom (like an anchor link): the blocks jumped over are shown too.
  // The header must never clip the logo (e.g. "PRO CLII"), at every desktop width.
  for (const width of [1024, 1180, 1280, 1366, 1440, 1536]) {
    const wctx = await browser.newContext({ viewport: { width, height: 800 } });
    const wp = await wctx.newPage();
    for (const p of ['/fr/', '/ar/', '/en/']) {
      await wp.goto(B + p);
      const logo = await wp.evaluate(() => {
        const a = document.querySelector('header .container-page > a');
        return { scroll: a.scrollWidth, client: a.clientWidth };
      });
      ok(logo.scroll <= logo.client + 1, `${width}px ${p}: logo not clipped in the header (${logo.scroll} > ${logo.client})`);
    }
    await wctx.close();
  }

  const jctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  await turnstileStub(jctx);
  const jp = await jctx.newPage();
  await jp.goto(B + '/fr/', { waitUntil: 'networkidle' });
  await jp.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await jp.waitForTimeout(2500);
  const jHidden = await jp.evaluate(() => [...document.querySelectorAll('[data-reveal]')].filter((el) => getComputedStyle(el).opacity !== '1').length);
  ok(jHidden === 0, `jump to the bottom: ${jHidden} block(s) left hidden`);
  await jctx.close();

  // Reduced motion: no hidden content even before scrolling.
  const rctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  const rp = await rctx.newPage();
  await rp.goto(B + '/fr/', { waitUntil: 'networkidle' });
  const rHidden = await rp.evaluate(() => [...document.querySelectorAll('[data-reveal]')].filter((el) => getComputedStyle(el).opacity !== '1').length);
  ok(rHidden === 0, `reduced motion: ${rHidden} block(s) hidden`);
  ok(!(await rp.evaluate(() => document.documentElement.classList.contains('reveal-ready'))), 'reduced motion: reveal animations off');
  await rctx.close();

  // Without JavaScript: everything visible.
  const nctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, javaScriptEnabled: false });
  const np = await nctx.newPage();
  await np.goto(B + '/fr/', { waitUntil: 'load' });
  // (evaluate still works: it runs from the test, not from the page.)
  const nHidden = await np.evaluate(() => [...document.querySelectorAll('[data-reveal]')].filter((el) => getComputedStyle(el).opacity !== '1').length);
  ok(nHidden === 0, `no JavaScript: ${nHidden} block(s) hidden`);
  await nctx.close();
  await browser.close();

  console.log(`design: ${checks} checks, ${problems.length} problem(s)`);
  problems.forEach((p) => console.log('  ✗ ' + p));
  process.exit(problems.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
