/** E2E: admin. Run with `npm run test:e2e` (docs/TESTING.md). */
const { B, IN, TMP, shots, FAKE_TURNSTILE, sharp: loadSharp, root, LOCAL } = require('./env.cjs');
const SHOTS = shots('admin');
const sharp = loadSharp();
const { chromium, devices } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('• ok', m); };
const html = async (u) => (await fetch(B + u)).text();
const hydrated = (pg) => pg.waitForFunction(() => ![...document.querySelectorAll('astro-island')].some((i) => i.hasAttribute('ssr')));
const status = async (u) => (await fetch(B + u)).status;

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  // challenges.cloudflare.com (Turnstile) is not reachable from this sandbox: answer with an empty script.
  await ctx.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
  const page = await ctx.newPage();
  page.on('requestfailed', (r) => errors.push('request failed: ' + r.url()));
  page.on('console', (m) => m.type() === 'error' && !/status of 400/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  // ---------- Dashboard
  await page.goto(B + '/admin');
  const nav = page.getByRole('navigation', { name: 'Administration' });
  assert((await nav.getByRole('link').count()) === 13, 'thirteen sections in the admin menu (with notifications, devis, invoices, clients, employees and the app)');
  assert((await nav.getByRole('link', { name: 'Tableau de bord' }).getAttribute('aria-current')) === 'page', 'dashboard is the current section');
  assert(await page.getByText('Informations de l’entreprise à compléter : adresse, horaires.', { exact: false }).isVisible(), 'dashboard lists missing official information');
  assert((await page.getByRole('link', { name: /Se déconnecter/ }).getAttribute('href')) === '/cdn-cgi/access/logout', 'logout goes to Cloudflare Access logout');
  await page.screenshot({ path: SHOTS + '01-tableau-de-bord.png', fullPage: true });

  // ---------- Company information
  await nav.getByRole('link', { name: 'Entreprise' }).click();
  await page.getByRole('heading', { name: 'Informations de l’entreprise' }).waitFor();
  await hydrated(page);
  await page.getByRole('button', { name: 'Utiliser +212 6 60 02 79 84' }).click();
  await page.getByLabel('Horaires en français').fill('Du lundi au samedi, de 9 h à 18 h');
  await page.getByLabel('ICE', { exact: false }).fill('12345');
  await page.getByLabel('Instagram', { exact: false }).fill('https://instagram.evil.example/oh');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.getByText('L’ICE comporte 15 chiffres.').waitFor();
  assert(await page.getByText('Lien Instagram non valide.', { exact: false }).isVisible(), 'invalid ICE and social link refused');
  await page.screenshot({ path: SHOTS + '02-entreprise-erreurs.png', fullPage: true });
  await page.getByLabel('ICE', { exact: false }).fill('001 234 567 000 089');
  await page.getByLabel('Instagram', { exact: false }).fill('https://www.instagram.com/oh.pro.clim');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.getByText('Informations enregistrées', { exact: false }).waitFor();
  let contact = await html('/fr/contact');
  assert(contact.includes('wa.me/212660027984') && !contact.includes('wa.me/212649811813'), 'every WhatsApp link on the site uses the new number');
  assert(contact.includes('Du lundi au samedi, de 9 h à 18 h') && contact.includes('ICE 001234567000089'), 'opening hours and ICE now shown (contact page and footer)');
  assert((await html('/ar/')).includes('Du lundi au samedi'), 'Arabic pages show the French hours until translated');
  await page.goto(B + '/fr/contact');
  await page.getByText('Horaires', { exact: true }).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: SHOTS + '03-contact-horaires.png' });
  // restore
  await page.goto(B + '/admin/company');
  await hydrated(page);
  await page.getByRole('button', { name: 'Utiliser +212 6 49 81 18 13' }).click();
  await page.getByLabel('Horaires en français').fill('');
  await page.getByLabel('ICE', { exact: false }).fill('');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.getByText('Informations enregistrées', { exact: false }).waitFor();
  contact = await html('/fr/contact');
  assert(contact.includes('wa.me/212649811813') && !contact.includes('Du lundi au samedi') && !contact.includes('ICE '), 'company information restored');

  // ---------- Services: edit an existing one
  await page.goto(B + '/admin/services');
  await hydrated(page);
  await page.getByRole('button', { name: 'Modifier « Réparation »' }).click();
  await page.getByLabel('Nom du service').fill('Réparation et dépannage');
  await page.getByRole('tab', { name: /arabe/ }).click();
  assert((await page.getByLabel('Nom du service', { exact: false }).getAttribute('dir')) === 'rtl', 'Arabic fields are right-to-left');
  await page.screenshot({ path: SHOTS + '04-service-arabe.png', fullPage: true });
  await page.getByRole('tab', { name: /Français/ }).click();
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.getByText('Modifications enregistrées : le site est à jour.').waitFor();
  // Title text without markup (the end of a title is wrapped in an accent <span>).
  const h1Text = (page) => (/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(page)?.[1] ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  assert(h1Text(await html('/fr/services/reparation-climatisation')) === 'Réparation et dépannage', 'public service page updated immediately, same address');
  assert((await html('/fr/')).includes('Réparation et dépannage'), 'home page service card updated');
  await page.getByRole('button', { name: 'Modifier « Réparation et dépannage »' }).click();
  await page.getByLabel('Nom du service').fill('Réparation');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.getByText('Modifications enregistrées', { exact: false }).waitFor();

  // ---------- Services: a draft without texts cannot be published
  await page.getByRole('button', { name: 'Publier « Pompe à chaleur »' }).click();
  await page.getByText('Complétez le nom, le résumé et la présentation en français', { exact: false }).waitFor();
  assert((await status('/fr/services/pompe-a-chaleur')) === 404, 'incomplete draft refused and stays off the site');

  // ---------- Services: create, publish, reorder, delete
  await page.getByRole('button', { name: 'Ajouter un service' }).click();
  await page.getByRole('button', { name: 'Créer le service' }).click();
  await page.getByText('Le nom du service en français est obligatoire.').waitFor();
  assert(true, 'empty new service shows field errors');
  await page.getByText('Air', { exact: true }).click();
  await page.getByLabel('Nom du service').fill('Désenfumage test');
  await page.getByLabel('Résumé').fill('Service de test créé par le test automatique.');
  await page.getByLabel('Présentation').fill('Premier paragraphe du test.\n\nDeuxième paragraphe du test.');
  await page.getByLabel('Ce qui est inclus').fill('- Étude\n- Pose');
  await page.getByRole('tab', { name: /anglais/ }).click();
  await page.getByLabel('Nom du service', { exact: false }).fill('Smoke extraction test');
  await page.getByRole('button', { name: 'Créer le service' }).click();
  await page.getByText('créé en brouillon', { exact: false }).waitFor();
  assert((await status('/fr/services/desenfumage-test')) === 404, 'new service is a draft (not on the site)');
  await page.getByRole('button', { name: 'Publier « Désenfumage test »' }).click();
  await page.getByText('« Désenfumage test » est en ligne.').waitFor();
  const svc = await html('/fr/services/desenfumage-test');
  assert(svc.includes('Deuxième paragraphe du test.') && svc.includes('Étude') && !svc.includes('- Étude'), 'published service page with paragraphs and clean list');
  assert((await status('/en/services/smoke-extraction-test')) === 200 && h1Text(await html('/ar/services/smoke-extraction-test')) === 'Désenfumage test', 'AR/EN pages exist (French fallback in Arabic)');
  assert((await html('/fr/contact')).includes('<option value="desenfumage-test"'), 'new service offered in the quote form');
  const up = page.getByRole('button', { name: 'Monter « Désenfumage test »' });
  for (let i = 0; i < 20 && (await up.isEnabled()); i++) {
    await up.click();
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.getAttribute('aria-label') === 'Descendre « Désenfumage test »' && !b.disabled));
  }
  assert((await page.locator('ol > li h2').first().innerText()) === 'Désenfumage test', 'service moved to the top of the list');
  await page.reload();
  assert((await page.locator('ol > li h2').first().innerText()) === 'Désenfumage test', 'order saved');
  const home = await html('/fr/');
  assert(home.indexOf('Désenfumage test') < home.indexOf('Installation de climatisation'), 'site follows the new order');
  await page.screenshot({ path: SHOTS + '05-services.png', fullPage: true });
  await page.getByRole('button', { name: 'Supprimer « Désenfumage test »' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' }).click();
  await page.getByText('Le service « Désenfumage test » a été supprimé.').waitFor();
  assert((await status('/fr/services/desenfumage-test')) === 404 && !(await html('/fr/')).includes('Désenfumage'), 'deleted service gone from the site');

  // ---------- FAQ (from the dashboard shortcut)
  await page.goto(B + '/admin');
  await hydrated(page);
  await page.getByRole('link', { name: 'Ajouter une question à la FAQ' }).click();
  await page.getByRole('heading', { name: 'Nouvelle question' }).waitFor();
  await page.getByLabel('Question', { exact: true }).fill('Intervenez-vous le samedi ?');
  await page.getByLabel('Réponse', { exact: true }).fill('Contactez-nous pour connaître nos disponibilités.\n<script>alert(1)</script>');
  await page.getByRole('button', { name: 'Ajouter la question' }).click();
  await page.getByText('Question ajoutée', { exact: false }).waitFor();
  let faq = await html('/fr/faq');
  assert(faq.includes('Intervenez-vous le samedi ?') && faq.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'new question on the FAQ page, markup escaped');
  const items = page.locator('ol > li');
  const n = await items.count();
  for (let i = n; i > 1; i--) {
    await page.getByRole('button', { name: `Monter la question ${i}` }).click();
    await page.locator('ol > li').nth(i - 2).getByText('Intervenez-vous le samedi ?').waitFor();
  }
  assert((await html('/fr/')).includes('Intervenez-vous le samedi ?'), 'moved first: shown on the home page');
  await page.getByRole('button', { name: 'Masquer la question 1' }).click();
  await page.getByText('La question est masquée', { exact: false }).waitFor();
  assert(!(await html('/fr/faq')).includes('Intervenez-vous le samedi'), 'hidden question gone from the site');
  await page.screenshot({ path: SHOTS + '06-faq.png', fullPage: true });
  await page.getByRole('button', { name: 'Supprimer la question 1' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' }).click();
  await page.getByText('La question a été supprimée.').waitFor();
  assert((await html('/fr/faq')).split('<details').length - 1 === 6, 'FAQ back to its 6 questions');

  // ---------- Mobile
  const m = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await m.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  for (const u of ['/admin', '/admin/services', '/admin/faq', '/admin/company', '/admin/quotes', '/admin/projects', '/admin/reviews']) {
    await p.goto(B + u);
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(ov <= 0, `${u}: no horizontal overflow on a phone`);
  }
  await p.goto(B + '/admin');
  await p.screenshot({ path: SHOTS + '07-mobile-tableau-de-bord.png' });
  await p.goto(B + '/admin/company');
  await p.screenshot({ path: SHOTS + '08-mobile-entreprise.png' });
  for (const u of ['/fr/', '/ar/', '/ar/services/air-conditioning-repair', '/ar/faq', '/ar/contact']) {
    await p.goto(B + u);
    assert((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${u}: no horizontal overflow`);
  }

  assert(errors.length === 0, 'no console errors ' + JSON.stringify(errors));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
