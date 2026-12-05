/**
 * E2E: whole-site sweep. Every public page (from the sitemap, plus the privacy
 * pages and error pages) in the three languages, on a phone, a tablet and a desktop.
 *
 * Per page: status, language and text direction (Arabic right-to-left),
 * one <h1>, title and description, no horizontal scrolling, no browser errors,
 * no unexpected outside requests, images with alt text, links and buttons with a
 * name, form fields with a label. Then: every internal link and image answers,
 * every WhatsApp / phone / e-mail link uses the company details saved in the
 * admin, the language switcher leads to the same page in the other language,
 * the phone menu opens and closes, and the keyboard alone can be used
 * (skip link, visible focus).
 */
const { BROWSER } = require('./env.cjs');
const engine = require('playwright')[BROWSER];
const { B, shots, FAKE_TURNSTILE } = require('./env.cjs');
const SHOTS = shots('sweep');

let checks = 0;
const problems = [];
const ok = (c, m) => {
  checks++;
  if (!c) problems.push(m);
};
const VIEWPORTS = [
  { name: 'phone', width: 360, height: 760, isMobile: true, hasTouch: true },
  { name: 'tablet', width: 768, height: 1024, isMobile: true, hasTouch: true },
  { name: 'desktop', width: 1366, height: 900 },
];
const LANG = (path) => path.split('/')[1];

(async () => {
  const sitemap = await (await fetch(B + '/sitemap.xml')).text();
  const pages = [...sitemap.matchAll(/<loc>https:\/\/www\.ohproclim\.com([^<]+)<\/loc>/g)].map((m) => m[1]);
  ok(pages.length >= 60, `sitemap lists the pages (${pages.length})`);
  for (const p of ['/fr/confidentialite/', '/ar/privacy/', '/en/privacy/']) if (!pages.includes(p)) pages.push(p);
  const { company } = await (await fetch(B + '/api/admin/company')).json();
  const phones = new Set(company.phones.map((p) => p.replace(/\D/g, '')));
  const whatsapp = company.whatsapp.replace(/\D/g, '');

  const browser = await engine.launch();
  const links = new Map(); // url -> first page that links to it
  const external = new Set();
  const contacts = new Set();
  const switchers = [];

  for (const vp of VIEWPORTS) {
    // Firefox has no phone emulation: the screen size alone is used there.
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, ...(BROWSER === 'firefox' ? {} : { isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch }) });
    await ctx.route('**/*', (r) => {
      const u = new URL(r.request().url());
      if (u.origin === B) return r.continue();
      if (u.hostname === 'challenges.cloudflare.com') return r.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE });
      external.add(u.origin + u.pathname);
      return r.abort();
    });
    const page = await ctx.newPage();
    let errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    // The tablet pass covers a third of the pages (all page types), phone and desktop all of them.
    const list = vp.name === 'tablet' ? pages.filter((_, i) => i % 3 === 0) : pages;
    for (const path of list) {
      errors = [];
      const where = `${vp.name} ${path}`;
      const res = await page.goto(B + path, { waitUntil: 'load' });
      ok(res.status() === 200, `${where}: status ${res.status()}`);
      const lang = LANG(path);
      const info = await page.evaluate(() => {
        const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || [...el.querySelectorAll('img[alt]')].map((i) => i.alt).join('')).trim();
        const labelled = (el) => el.labels?.length || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
        return {
          lang: document.documentElement.lang,
          dir: document.documentElement.dir,
          h1: document.querySelectorAll('h1').length,
          title: document.title,
          desc: document.querySelector('meta[name=description]')?.content ?? '',
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          // The deepest elements that stick out of the screen (to explain a failure).
          wide: [...document.querySelectorAll('body *')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && (r.right > window.innerWidth + 0.5 || r.left < -0.5) && ![...el.children].some((c) => { const q = c.getBoundingClientRect(); return q.right > window.innerWidth + 0.5 || q.left < -0.5; });
            })
            .filter((el) => !el.matches('.sr-only') && !el.closest('[aria-hidden=true]'))
            .slice(0, 4)
            .map((el) => { const r = el.getBoundingClientRect(); return `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} [${Math.round(r.left)}→${Math.round(r.right)}] "${(el.textContent || '').trim().slice(0, 30)}"`; }),
          noAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.src),
          unnamed: [...document.querySelectorAll('a[href], button')].filter((e) => e.offsetParent !== null && !name(e)).map((e) => e.outerHTML.slice(0, 80)),
          unlabelled: [...document.querySelectorAll('input:not([type=hidden]), select, textarea')].filter((e) => !labelled(e) && !e.closest('[aria-hidden=true]') && e.tabIndex >= 0).map((e) => e.name || e.id),
          links: [...document.querySelectorAll('a[href]')].map((a) => a.href),
          imgs: [...document.querySelectorAll('img')].flatMap((i) => [i.currentSrc || i.src, ...(i.srcset ? i.srcset.split(',').map((s) => new URL(s.trim().split(' ')[0], location.href).href) : [])]),
          switcher: [...document.querySelectorAll('a[hreflang]')].map((a) => ({ lang: a.hreflang, href: a.href })),
          alternates: [...document.querySelectorAll('link[rel=alternate][hreflang]')].map((l) => ({ lang: l.hreflang, href: l.href })),
        };
      });
      ok(info.lang === lang, `${where}: lang="${info.lang}"`);
      ok(info.dir === (lang === 'ar' ? 'rtl' : 'ltr'), `${where}: dir="${info.dir}"`);
      ok(info.h1 === 1, `${where}: ${info.h1} <h1>`);
      ok(info.title.length > 10 && info.desc.length >= 25, `${where}: title "${info.title}" / description (${info.desc.length})`);
      ok(info.overflow <= 0, `${where}: horizontal scrolling (${info.overflow}px wider than the screen) ${info.wide.join(' | ')}`);
      ok(!info.noAlt.length, `${where}: images without alt ${info.noAlt.join(', ')}`);
      ok(!info.unnamed.length, `${where}: links/buttons without a name ${info.unnamed.join(' | ')}`);
      ok(!info.unlabelled.length, `${where}: form fields without a label ${info.unlabelled.join(', ')}`);
      ok(!errors.length, `${where}: browser errors ${errors.join(' | ')}`);
      for (const l of [...info.links, ...info.imgs].filter(Boolean)) {
        const u = new URL(l);
        if (u.origin === B) links.has(u.origin + u.pathname) || links.set(u.origin + u.pathname, where);
        else if (/^(tel|mailto):|wa\.me/.test(l)) contacts.add(l);
      }
      if (vp.name === 'desktop') switchers.push({ path, switcher: info.switcher, alternates: info.alternates });
      if (vp.name === 'phone' && /^\/(fr|ar|en)\/$/.test(path)) await page.screenshot({ path: `${SHOTS}${lang}-phone-home.png` });
    }

    if (vp.name === 'phone') {
      for (const lang of ['fr', 'ar', 'en']) {
        await page.goto(`${B}/${lang}/`);
        const toggle = page.locator('header button[aria-expanded]').first();
        ok((await toggle.count()) === 1, `phone ${lang}: menu button present`);
        if (!(await toggle.count())) continue;
        await toggle.click();
        ok((await toggle.getAttribute('aria-expanded')) === 'true', `phone ${lang}: menu opens`);
        const id = await toggle.getAttribute('aria-controls');
        const visibleLinks = await page.locator(`#${id} a:visible`).count();
        ok(visibleLinks >= 6, `phone ${lang}: menu shows the pages (${visibleLinks} links)`);
        const box = await page.locator(`#${id}`).boundingBox();
        ok(box && box.x >= 0 && box.x + box.width <= vp.width + 1, `phone ${lang}: menu inside the screen`);
        await page.waitForTimeout(400); // header fades to white (300 ms)
        await page.screenshot({ path: `${SHOTS}${lang}-phone-menu.png` });
        await page.keyboard.press('Escape');
        ok((await toggle.getAttribute('aria-expanded')) === 'false', `phone ${lang}: Escape closes the menu`);
      }
    }
    // Safari only moves between links with Tab when the user turns it on: keyboard checks run in Chromium and Firefox.
    if (vp.name === 'desktop' && BROWSER !== 'webkit') {
      // Keyboard: the first Tab shows "skip to content", and every element reached with Tab shows where the focus is.
      for (const path of ['/fr/contact/', '/ar/', '/en/reviews/']) {
        await page.goto(B + path);
        await page.keyboard.press('Tab');
        const first = await page.evaluate(() => ({ href: document.activeElement.getAttribute('href'), visible: document.activeElement.getBoundingClientRect().height > 0 }));
        ok(first.href === '#main' && first.visible, `keyboard ${path}: first Tab shows the skip link`);
        await page.keyboard.press('Enter');
        ok(await page.evaluate(() => location.hash === '#main' && !!document.getElementById('main')), `keyboard ${path}: skip link goes to the content`);
        const noFocusStyle = [];
        let reached = 0;
        for (let i = 0; i < 45; i++) {
          await page.keyboard.press('Tab');
          const f = await page.evaluate(() => {
            const el = document.activeElement;
            if (!el || el === document.body) return null;
            const cs = getComputedStyle(el);
            const shown = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
            return { shown, what: el.tagName + (el.id ? '#' + el.id : '') + ' ' + (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30) };
          });
          if (!f) continue;
          reached++;
          if (!f.shown) noFocusStyle.push(f.what);
        }
        ok(reached >= 10, `keyboard ${path}: ${reached} elements reachable with Tab`);
        ok(!noFocusStyle.length, `keyboard ${path}: no visible focus on ${[...new Set(noFocusStyle)].join(' | ')}`);
      }
    }
    await ctx.close();
  }

  // Every internal link and image answers.
  for (const [u, from] of links) {
    const r = await fetch(u, { redirect: 'manual' });
    const okStatus = r.status === 200 || ((r.status === 301 || r.status === 302) && (await fetch(u)).status === 200);
    ok(okStatus, `link ${u} → ${r.status} (on ${from})`);
  }
  // Contact links use the saved company details.
  for (const c of contacts) {
    if (c.startsWith('tel:')) ok(phones.has(c.replace(/\D/g, '')), `phone link ${c} is not one of the company numbers`);
    else if (c.includes('wa.me')) {
      const u = new URL(c);
      ok(u.pathname.slice(1) === whatsapp, `WhatsApp link ${c} does not use the company WhatsApp number`);
      const text = u.searchParams.get('text');
      ok(text === null || text.trim().length > 5, `WhatsApp link ${c}: empty message`);
    } else if (c.startsWith('mailto:')) ok(c.slice(7).split('?')[0] === company.email, `e-mail link ${c}`);
  }
  ok([...contacts].some((c) => c.includes('wa.me')), 'WhatsApp links found');
  ok([...contacts].some((c) => c.startsWith('tel:')), 'phone links found');
  // Language switcher = the page's language versions.
  for (const { path, switcher, alternates } of switchers) {
    for (const s of switcher) {
      const alt = alternates.find((a) => a.lang.split('-')[0] === s.lang);
      ok(alt && new URL(alt.href).pathname === new URL(s.href).pathname, `${path}: language switcher ${s.lang} → ${new URL(s.href).pathname}, expected ${alt && new URL(alt.href).pathname}`);
    }
    ok(switcher.length >= 2 || !alternates.length, `${path}: language switcher present`);
  }
  // Error pages.
  for (const [path, lang] of [['/fr/nexiste-pas', 'fr'], ['/ar/projects/nexiste-pas', 'ar'], ['/en/zzz', 'en']]) {
    const r = await fetch(B + path);
    const html = await r.text();
    ok(r.status === 404 && html.includes(`lang="${lang}"`) && html.includes('noindex'), `${path}: localized 404 page (${r.status})`);
  }
  ok(external.size === 0, `unexpected outside requests: ${[...external].join(', ')}`);

  await browser.close();
  console.log(`pages ${pages.length}, internal links/images ${links.size}, contact links ${contacts.size}`);
  if (problems.length) {
    console.log(problems.map((p) => `PROBLEM ${p}`).join('\n'));
    console.log(`${checks} checks, ${problems.length} problems`);
    process.exit(1);
  }
  console.log(`${checks} checks, 0 problems`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
