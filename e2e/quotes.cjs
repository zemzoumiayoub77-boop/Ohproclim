/** E2E: quotes. Run with `npm run test:e2e` (docs/TESTING.md). */
const { B, IN, TMP, shots, FAKE_TURNSTILE, sharp: loadSharp, root, LOCAL } = require('./env.cjs');
const SHOTS = shots('quotes');
const sharp = loadSharp();
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('• ok', m); };
const tsReady = (page) => page.waitForFunction(() => document.querySelector('#quote-form [data-turnstile]')?.textContent?.includes('simulation'));
const sql = (q) => execSync(`npx wrangler d1 execute DB ${LOCAL} --command "${q}"`, { cwd: root, stdio: 'pipe' }).toString();

(async () => {
  sql('DELETE FROM rate_limits');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  await ctx.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  // Header CTA -> contact form
  await page.goto(B + '/fr/');
  await page.getByRole('banner').getByRole('link', { name: 'Demander un devis' }).click();
  await page.waitForURL(/\/fr\/contact\/?#quote-form$/);
  await tsReady(page);
  assert(true, 'header "Demander un devis" opens the form, Turnstile rendered');
  await page.waitForTimeout(800);
  await page.screenshot({ path: SHOTS + '01-contact-fr.png' });

  // Empty submit
  await page.getByRole('button', { name: 'Envoyer ma demande' }).click();
  await page.getByText('Corrigez les champs indiqués.').waitFor();
  assert((await page.locator('#quote-form-el [aria-invalid=true]').count()) === 5, 'five required fields flagged');
  assert(await page.evaluate(() => document.activeElement?.id === 'q-fullName'), 'focus moved to the first error');

  // Wrong phone, short description
  await page.fill('#q-fullName', 'Youssef El Amrani');
  await page.fill('#q-phone', '612');
  await page.fill('#q-city', 'Témara');
  await page.selectOption('#q-service', 'installation-climatisation');
  await page.fill('#q-description', 'Court');
  await page.getByRole('button', { name: 'Envoyer ma demande' }).click();
  await page.getByText('Numéro non valide.', { exact: false }).waitFor();
  assert(await page.getByText('Décrivez votre projet en au moins 10 caractères.').isVisible(), 'description too short shown');
  await page.locator('#quote-form').screenshot({ path: SHOTS + '02-erreurs.png' });

  // Too-small photo, then a real phone photo (4032×3024, compressed in the browser)
  await page.setInputFiles('#quote-form input[name=photo]', IN + 'petite.jpg');
  await page.getByText('Photo trop petite.', { exact: false }).waitFor();
  assert(true, 'too-small photo refused');
  await page.setInputFiles('#quote-form input[name=photo]', IN + 'IMG_4512.jpg');
  await page.locator('[data-photo-preview] img[src^="blob:"]').waitFor();
  assert(await page.locator('[data-photo-error]').count() === 0 && !(await page.locator('#q-photo-err').isVisible()), 'large photo compressed and previewed');

  await page.fill('#q-phone', '06 61 23 45 67');
  await page.fill('#q-description', 'Installation de 3 climatiseurs split (salon + 2 chambres) dans un appartement de 110 m² au 4e étage. <b>Disponible</b> le samedi.');
  assert((await page.locator('[data-counter]').innerText()).startsWith('12'), 'character counter updates');
  await page.locator('#quote-form').screenshot({ path: SHOTS + '03-rempli.png' });

  let sent = null;
  page.on('request', (r) => r.url().endsWith('/api/quotes') && (sent = r));
  await page.getByRole('button', { name: 'Envoyer ma demande' }).click();
  await page.getByText('Demande envoyée, merci !').waitFor();
  const photoBytes = sent.postDataBuffer().length;
  assert(photoBytes < 2.2 * 1024 * 1024, `upload is small after compression (${Math.round(photoBytes / 1024)} KB)`);
  const succ = await page.locator('[data-success-text]').innerText();
  assert(/n° \d+/.test(succ) && succ.includes('+212 6 61 23 45 67'), 'confirmation shows request number and phone: ' + succ);
  const wa = await page.locator('[data-success-wa]').getAttribute('href');
  const text = decodeURIComponent(wa.split('?text=')[1]);
  assert(wa.startsWith('https://wa.me/212649811813?text='), 'WhatsApp link goes to the company number');
  assert(text.includes('Youssef El Amrani') && text.includes('Témara') && text.includes('Installation de climatisation') && text.includes('110 m²'), 'WhatsApp message prefilled with the request');
  assert((await page.locator('[data-success-wa]').getAttribute('target')) === '_blank', 'WhatsApp opens in a new tab');
  await page.waitForTimeout(600);
  await page.locator('#quote-form').screenshot({ path: SHOTS + '04-confirmation.png' });
  console.log('   message:\n   ' + text.replace(/\n/g, '\n   '));

  // "Faire une autre demande" resets
  await page.getByRole('button', { name: 'Faire une autre demande' }).click();
  assert((await page.inputValue('#q-fullName')) === '' && (await page.locator('[data-photo-preview]').isHidden()), 'form reset for another request');

  // Service page CTA preselects the service
  await page.goto(B + '/fr/services/maintenance-climatisation');
  await page.getByRole('main').getByRole('link', { name: 'Demander un devis' }).first().click();
  await page.waitForURL(/service=maintenance-climatisation#quote-form$/);
  assert((await page.inputValue('#q-service')) === 'maintenance-climatisation', 'service page preselects its service');

  // Admin
  await page.goto(B + '/admin/quotes');
  const card = page.locator('li', { hasText: 'Youssef El Amrani' });
  await card.waitFor();
  assert(await card.getByText('<b>Disponible</b>', { exact: false }).isVisible(), 'customer markup shown as plain text in admin');
  const img = card.locator('img');
  await img.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('li img')?.naturalWidth > 0);
  const nat = await img.evaluate((i) => [i.naturalWidth, i.naturalHeight]);
  assert(Math.max(...nat) === 1600, 'private photo served to admin, long side 1600: ' + nat.join('×'));
  assert((await card.getByRole('link', { name: 'Répondre sur WhatsApp' }).getAttribute('href')).startsWith('https://wa.me/212661234567?text='), 'reply on WhatsApp goes to the customer');
  assert((await card.getByRole('link', { name: 'Appeler' }).getAttribute('href')) === 'tel:+212661234567', 'call link');
  await page.screenshot({ path: SHOTS + '05-admin.png', fullPage: true });
  await card.getByLabel('Statut').selectOption('contacted');
  await page.getByText('statut « Client contacté »', { exact: false }).waitFor();
  await card.getByLabel('Note interne', { exact: false }).fill('Visite prévue samedi 10h.');
  await card.getByRole('button', { name: 'Enregistrer la note' }).click();
  await page.getByText('Note enregistrée', { exact: false }).waitFor();
  await page.reload();
  assert((await page.locator('li', { hasText: 'Youssef El Amrani' }).getByLabel('Note interne', { exact: false }).inputValue()) === 'Visite prévue samedi 10h.', 'status and note saved');
  await page.getByRole('button', { name: /^Contactées \(1\)$/ }).click();
  assert((await page.locator('main ul > li').count()) === 1, 'status filter');
  await page.screenshot({ path: SHOTS + '06-admin-suivi.png' });

  // AR on a phone
  const m = await browser.newContext({ ...devices['iPhone 13'] });
  await m.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }));
  const p = await m.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(B + '/ar/contact');
  await p.locator('#quote-form').scrollIntoViewIfNeeded();
  await tsReady(p);
  await p.screenshot({ path: SHOTS + '07-ar-mobile-form.png' });
  await p.fill('#q-fullName', 'سعاد بنعلي');
  await p.fill('#q-phone', '+212 7 01 02 03 04');
  await p.fill('#q-city', 'فاس');
  await p.selectOption('#q-service', 'other');
  await p.fill('#q-description', 'المكيف لا يبرد جيدا منذ أسبوع، أريد زيارة للفحص.');
  await p.locator('#quote-form button[type=submit]').click();
  await p.locator('[data-success]:not(.hidden)').waitFor();
  const arWa = decodeURIComponent((await p.locator('[data-success-wa]').getAttribute('href')).split('?text=')[1]);
  assert(arWa.includes('سعاد بنعلي') && arWa.includes('فاس'), 'AR WhatsApp message prefilled');
  // The customer's number inside the Arabic sentence must still read left to right on screen (+212 on the left).
  const order = await p.evaluate(() => {
    const node = document.querySelector('[data-success-text]').firstChild;
    const t = node.textContent;
    const rect = (s, e) => { const r = document.createRange(); r.setStart(node, s); r.setEnd(node, e); return r.getBoundingClientRect(); };
    const a = t.indexOf('+212'), b = t.lastIndexOf('04');
    return { start: rect(a, a + 4).left, end: rect(b, b + 2).left };
  });
  assert(order.start < order.end, `AR confirmation shows the phone number left to right (${Math.round(order.start)} < ${Math.round(order.end)})`);
  await p.waitForTimeout(600);
  await p.screenshot({ path: SHOTS + '08-ar-mobile-confirmation.png' });
  for (const l of ['fr', 'ar', 'en']) {
    await p.goto(`${B}/${l}/contact`);
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(ov <= 0, `${l} contact page: no horizontal overflow on mobile`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(B + '/en/contact#quote-form');
  await tsReady(page);
  await page.waitForTimeout(800);
  await page.screenshot({ path: SHOTS + '09-contact-en.png' });

  // Delete from admin (and its private photo)
  await page.goto(B + '/admin/quotes');
  const c2 = page.locator('li', { hasText: 'Youssef El Amrani' });
  await c2.getByRole('button', { name: /Supprimer/ }).click();
  await page.getByRole('dialog').getByText('et sa photo seront supprimées', { exact: false }).waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' }).click();
  await page.getByText('La demande de Youssef El Amrani a été supprimée.').waitFor();
  assert(true, 'deleted after confirmation');

  assert(errors.length === 0, 'no console errors ' + JSON.stringify(errors));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
