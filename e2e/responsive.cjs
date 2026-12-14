/**
 * E2E: every screen size (phones, tablets, computers).
 *
 * Every admin page (dashboard, notifications, quotes, invoices list / editor /
 * print page, reviews, projects list / editor / new, services, FAQ, company,
 * app) and the main public pages in French and Arabic, at 320, 360, 390, 768,
 * 1024 and 1440 px:
 *  - no horizontal scrolling of the page;
 *  - no visible element sticking out of the screen (outside a box that scrolls
 *    on purpose, e.g. the projects row on phones);
 *  - no text overlapping on the invoice header (logo / "FACTURE");
 *  - lines of text: no text running out of its own box or cut by a box
 *    (except a « … » on purpose), no title leaving one short word alone on
 *    its last line, no short button label broken on two lines.
 * Screenshots of the phone views go to .e2e/shots/responsive/.
 */
const { B, shots } = require('./env.cjs');
const SHOTS = shots('responsive');
const { chromium } = require('playwright');

let checks = 0;
const problems = [];
const ok = (c, m) => {
  checks++;
  if (!c) problems.push(m);
};
const WIDTHS = [320, 360, 390, 412, 768, 1024, 1280, 1440];
const hydrated = (pg) => pg.waitForFunction(() => ![...document.querySelectorAll('astro-island')].some((i) => i.hasAttribute('ssr'))).catch(() => {});

(async () => {
  const browser = await chromium.launch();
  const setup = await (await browser.newContext()).newPage();
  await setup.goto(B + '/admin/invoices');
  // An invoice with both parts, to measure the editor and the print page.
  const inv = await setup.evaluate(async () => {
    const r = await fetch('/api/admin/invoices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        issueDate: '2026-12-06',
        clientName: 'Société de test avec un nom assez long SARL',
        clientAddress: 'Zone industrielle, lot 12\nTanger',
        clientPhone: '+212638928839',
        clientIce: '002154364879454',
        subject: 'Maintenance annuelle des climatiseurs du siège',
        tvaRate: '20',
        lines: [
          { part: 'fournitures', description: 'Climatiseur split murale puissance 36000btu', quantity: '5', unit: 'u', unitPrice: '3000' },
          { part: 'main_oeuvre', description: 'Pose, raccordement et mise en service', unitPrice: '2500' },
        ],
      }),
    });
    return (await r.json()).invoice;
  });
  const est = await setup.evaluate(async () => {
    const r = await fetch('/api/admin/estimates', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        issueDate: '2026-12-06',
        validUntil: '2027-01-05',
        clientName: 'Société de test avec un nom assez long SARL',
        clientPhone: '0638928839',
        subject: 'Installation de trois splits dans les chambres de l’hôtel',
        tvaRate: '20',
        lines: [{ part: 'fournitures', description: 'Climatiseur split murale puissance 12000btu', quantity: '3', unit: 'u', unitPrice: '4200' }],
      }),
    });
    return (await r.json()).estimate;
  });
  const emp = await setup.evaluate(async () => {
    const post = (url, body, method = 'POST') => fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    const { employee } = await post('/api/admin/employees', { name: 'Abdelkader Benmoussa El Idrissi', role: 'Technicien frigoriste', phone: '0611223344', dailyRate: '250' });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date());
    await post('/api/admin/employees/days', { day: today, entries: [{ employeeId: employee.id, status: 'half', note: 'Chantier hôtel Atlas, installation des splits' }] }, 'PUT');
    await post(`/api/admin/employees/${employee.id}/payments`, { day: today, amount: '100', kind: 'advance', note: 'Transport' });
    return employee;
  });
  ok(Boolean(emp && emp.id), 'test employee created');
  ok(Boolean(est && est.id), 'test devis created');
  ok(Boolean(inv && inv.id), 'test invoice created');
  await setup.goto(B + '/admin/projects');
  const projectHref = await setup.locator('a[href^="/admin/projects/"]:not([href$="/new"])').first().getAttribute('href').catch(() => null);
  await setup.context().close();

  const admin = ['/admin', '/admin/notifications', '/admin/quotes', '/admin/invoices', '/admin/invoices/new', '/admin/estimates', '/admin/estimates/new', `/admin/estimates/${est.id}`, `/admin/estimates/${est.id}/print`, '/admin/clients', '/admin/employees', '/admin/employees/pointage', `/admin/employees/${emp.id}`, `/admin/invoices/${inv.id}`, `/admin/invoices/${inv.id}/print`, '/admin/reviews', '/admin/projects', '/admin/projects/new', ...(projectHref ? [projectHref] : []), '/admin/services', '/admin/faq', '/admin/company', '/admin/app'];
  const site = ['/fr/', '/ar/', '/fr/services/', '/fr/realisations/', '/fr/contact/', '/ar/contact/', '/fr/avis/', '/fr/a-propos/', '/fr/faq/'];

  for (const width of WIDTHS) {
    const phone = width < 768;
    const ctx = await browser.newContext({ viewport: { width, height: phone ? 780 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    for (const u of [...admin, ...site]) {
      const res = await page.goto(B + u, { waitUntil: 'networkidle' });
      if (!res || res.status() >= 400) {
        ok(false, `${width}px ${u}: status ${res && res.status()}`);
        continue;
      }
      await hydrated(page);
      const m = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const scrollsOnPurpose = (el, self = false) => {
          for (let p = self ? el : el.parentElement; p && p !== document.body; p = p.parentElement) {
            const ox = getComputedStyle(p).overflowX;
            if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return true;
          }
          return false;
        };
        const out = [];
        for (const el of document.querySelectorAll('body *')) {
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
          if (el.closest('[hidden], dialog:not([open]), .sr-only, [aria-hidden="true"]')) continue;
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          if ((r.right > vw + 1 || r.left < -1) && !scrollsOnPurpose(el)) out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).slice(0, 50)} [${Math.round(r.left)}–${Math.round(r.right)}]`);
        }
        // Invoice header: the logo block and the "FACTURE" title must not overlap.
        let overlap = false;
        const title = document.querySelector('[data-invoice] header h1');
        const logo = document.querySelector('[data-invoice] header [dir="ltr"]');
        if (title && logo) {
          const a = title.getBoundingClientRect();
          const b = logo.getBoundingClientRect();
          overlap = a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        }
        const scroll = document.documentElement.scrollWidth - vw;
        // Text running out of the screen (text is not an element: measured with a range).
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent.trim() || !n.parentElement || n.parentElement.closest('.sr-only, [hidden], script, style')) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          const r = range.getBoundingClientRect();
          if (r.width && r.right > vw + 1 && !scrollsOnPurpose(n.parentElement, true)) out.push(`text "${n.textContent.trim().slice(0, 30)}" [${Math.round(r.left)}–${Math.round(r.right)}]`);
        }
        // Page scrolls sideways but nothing found above: name the widest culprits anyway.
        if (scroll > 0 && !out.length)
          for (const el of document.querySelectorAll('body *')) {
            const r = el.getBoundingClientRect();
            if (r.width && r.right > vw + 1) out.push(`(inside a clipped box) ${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} [${Math.round(r.left)}–${Math.round(r.right)}]`);
          }
        // Invoice table: every amount in the same column (right edges aligned).
        const rights = [...document.querySelectorAll('[data-invoice] tbody td:last-child')].filter((td) => td.offsetParent).map((td) => Math.round(td.getBoundingClientRect().right));
        const aligned = new Set(rights).size <= 1;
        // Lines of text.
        const lines = [];
        const vis = (el) => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.closest('[hidden], dialog:not([open]), .sr-only, [aria-hidden="true"], script, style, svg'); };
        const onPurpose = (el) => {
          for (let p = el; p && p !== document.body; p = p.parentElement) {
            const cs = getComputedStyle(p);
            if (cs.textOverflow === 'ellipsis' || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none') || cs.overflowX === 'auto' || cs.overflowX === 'scroll') return true;
          }
          return false;
        };
        const textRects = (el) => {
          const rs = [];
          const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = tw.nextNode(); n; n = tw.nextNode()) {
            if (!n.textContent.trim() || n.parentElement.closest('.sr-only, svg')) continue;
            const rg = document.createRange();
            rg.selectNodeContents(n);
            rs.push(...[...rg.getClientRects()].filter((b) => b.width > 1));
          }
          return rs;
        };
        const lineCount = (el) => { const tops = []; for (const b of textRects(el)) if (!tops.some((t) => Math.abs(t - b.top) < b.height / 2)) tops.push(b.top); return tops.length; };
        const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = tw.nextNode(); n; n = tw.nextNode()) {
          const t = n.textContent.trim();
          const p = n.parentElement;
          if (!t || !p || !vis(p) || onPurpose(p)) continue;
          const rg = document.createRange();
          rg.selectNodeContents(n);
          const a = rg.getBoundingClientRect();
          if (!a.width) continue;
          let box = p;
          while (box && getComputedStyle(box).display.startsWith('inline')) box = box.parentElement;
          const b = box && box.getBoundingClientRect();
          if (b && (a.right > b.right + 2 || a.left < b.left - 2)) lines.push(`text out of its box: "${t.slice(0, 30)}"`);
          for (let c = p; c && c !== document.body; c = c.parentElement) {
            const ox = getComputedStyle(c).overflowX;
            if (ox !== 'hidden' && ox !== 'clip') continue;
            const cb = c.getBoundingClientRect();
            if (a.right > cb.right + 2 || a.left < cb.left - 2) lines.push(`text cut: "${t.slice(0, 30)}"`);
            break;
          }
        }
        for (const h of document.querySelectorAll('h1, h2, h3')) {
          if (!vis(h) || lineCount(h) < 2 || h.innerText.trim().split(/\s+/).length < 3) continue;
          const rs = textRects(h);
          const last = Math.max(...rs.map((x) => x.top));
          const lastW = rs.filter((x) => Math.abs(x.top - last) < 4).reduce((sum, x) => sum + x.width, 0);
          if (lastW < h.getBoundingClientRect().width * 0.22) lines.push(`title with one word alone on its last line: "${h.innerText.trim().slice(0, 40)}"`);
        }
        for (const b of document.querySelectorAll('button, [role="button"]')) {
          if (!vis(b)) continue;
          const t = b.innerText.trim();
          if (t && t.length <= 24 && !t.includes('\n') && !t.includes('@') && lineCount(b) > 1) lines.push(`button label on two lines: "${t}"`);
        }
        return { scroll, out: out.slice(-5), overlap, aligned, lines: [...new Set(lines)].slice(0, 5) };
      });
      ok(m.scroll <= 0, `${width}px ${u}: page scrolls sideways by ${m.scroll}px`);
      ok(m.out.length === 0, `${width}px ${u}: elements outside the screen: ${m.out.join(' | ')}`);
      ok(!m.overlap, `${width}px ${u}: invoice logo and title overlap`);
      ok(m.aligned, `${width}px ${u}: invoice amounts not in one column`);
      ok(m.lines.length === 0, `${width}px ${u}: ${m.lines.join(' | ')}`);
      if (width === 360 && u.startsWith('/admin')) await page.screenshot({ path: `${SHOTS}360${u.replace(/\//g, '_')}.png`, fullPage: true });
    }
    await ctx.close();
  }
  await browser.close();
  console.log(`responsive: ${checks} checks, ${problems.length} problems`);
  for (const p of problems) console.log('  ✗ ' + p);
  process.exit(problems.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
