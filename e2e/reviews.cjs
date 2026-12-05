/** E2E: reviews. Run with `npm run test:e2e` (docs/TESTING.md). */
const { B, IN, TMP, shots, FAKE_TURNSTILE, sharp: loadSharp, root, LOCAL } = require('./env.cjs');
const SHOTS = shots('reviews');
const sharp = loadSharp();
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('• ok', m); };
// Stand-in for https://challenges.cloudflare.com/turnstile/v0/api.js (not reachable from this sandbox).

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  let tsRequested = 0;
  await ctx.route('https://challenges.cloudflare.com/**', (r) => { tsRequested++; r.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/status of (409|429)/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(B + '/fr/avis');
  await page.screenshot({ path: SHOTS + '01-avis-haut.png' });
  await page.getByRole('link', { name: 'Laisser un avis' }).click();
  await page.locator('#review-form').waitFor();
  await page.waitForFunction(() => document.querySelector('[data-turnstile]')?.textContent?.includes('simulation'));
  assert(tsRequested === 1, 'Turnstile script loaded once, when the form came near');

  // empty submit -> errors
  await page.getByRole('button', { name: 'Publier mon avis' }).click();
  await page.getByText('Corrigez les champs indiqués.').waitFor();
  assert(await page.locator('#rv-name[aria-invalid=true]').count() === 1, 'name flagged');
  assert(await page.getByText('Choisissez une note de 1 à 5 étoiles.').isVisible(), 'rating error shown');
  await page.locator('#review-form').screenshot({ path: SHOTS + '02-erreurs.png' });

  // link refused client-side
  await page.fill('#rv-name', 'Samira B.');
  await page.fill('#rv-city', 'Kénitra');
  await page.locator('[data-star="4"]').click();
  await page.fill('#rv-body', 'Voir www.promo-clim.com');
  await page.getByRole('button', { name: 'Publier mon avis' }).click();
  await page.getByText('Les liens et adresses e-mail ne sont pas acceptés.').waitFor();
  await page.fill('#rv-body', 'Installation d’un climatiseur dans le salon, travail propre et bien expliqué. <b>Merci</b> à l’équipe !');
  await page.locator('#review-form').screenshot({ path: SHOTS + '03-rempli.png' });
  await page.getByRole('button', { name: 'Publier mon avis' }).click();
  await page.waitForURL(/\/fr\/avis\?merci=\d+#avis-\d+$/);
  await page.waitForFunction(() => !location.search);
  await page.getByText('Merci ! Votre avis est publié.').waitFor();
  const card = page.locator('figure:target');
  assert(await card.count() === 1 && (await card.innerText()).includes('<b>Merci</b>'), 'new review shown immediately, markup displayed as text');
  assert(!page.url().includes('merci='), 'thank-you parameter removed from the address bar');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: SHOTS + '04-publie.png' });

  // duplicate
  await page.goto(B + '/fr/avis#review-form');
  await page.waitForFunction(() => document.querySelector('[data-turnstile]')?.textContent?.includes('simulation'));
  await page.fill('#rv-name', 'samira b.');
  await page.locator('[data-star="4"]').click();
  await page.fill('#rv-body', 'Installation d’un climatiseur dans le salon,  travail propre et bien expliqué. <b>Merci</b> à l’équipe !');
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Publier mon avis' }).click();
  await page.getByText('Cet avis a déjà été publié.').waitFor();
  console.log('• ok duplicate refused with a clear message');

  // Arabic
  await page.goto(B + '/ar/reviews#review-form');
  await page.waitForFunction(() => document.querySelector('[data-turnstile]')?.textContent?.includes('simulation'));
  await page.fill('#rv-name', 'يوسف');
  await page.fill('#rv-city', 'الرباط');
  await page.locator('[data-star="5"]').click();
  await page.waitForTimeout(1200);
  await page.locator('#review-form').screenshot({ path: SHOTS + '05-ar-formulaire.png' });
  await page.fill('#rv-body', 'خدمة ممتازة وتركيب نظيف، أنصح بهم بشدة.');
  await page.getByRole('button', { name: 'نشر رأيي' }).click();
  await page.getByText('تم إرسال عدد كبير من الآراء من اتصالكم').waitFor();
  console.log('• ok 3rd submission in 10 minutes from the same connection is rate-limited (message in Arabic)');
  await page.locator('#review-form').screenshot({ path: SHOTS + '05b-ar-limite.png' });
  require('child_process').execSync('npx wrangler d1 execute DB ' + LOCAL + ' --command "DELETE FROM rate_limits"', { cwd: root, stdio: 'ignore' });
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'نشر رأيي' }).click();
  await page.waitForURL(/\/ar\/reviews\?merci=\d+#avis-\d+$/);
  await page.getByText('شكرًا! تم نشر رأيكم.').waitFor();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: SHOTS + '06-ar-publie.png' });
  console.log('• ok Arabic review published');

  // Home page: the form fields are shown directly (no "leave a review" button);
  // after sending, the visitor lands on the reviews page with the thanks.
  require('child_process').execSync('npx wrangler d1 execute DB ' + LOCAL + ' --command "DELETE FROM rate_limits"', { cwd: root, stdio: 'ignore' });
  await page.goto(B + '/en/');
  assert(await page.getByRole('link', { name: 'Leave a review' }).count() === 0, 'home: no "Leave a review" button');
  await page.locator('#review-form-el').scrollIntoViewIfNeeded();
  assert(await page.locator('#rv-name').isVisible() && await page.locator('#rv-body').isVisible(), 'home: review fields visible directly');
  await page.waitForFunction(() => document.querySelector('[data-turnstile]')?.textContent?.includes('simulation'));
  await page.fill('#rv-name', 'Home Visitor');
  await page.locator('[data-star="5"]').click();
  await page.fill('#rv-body', 'Quick and tidy installation of two split units, very professional team.');
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Publish my review' }).click();
  await page.waitForURL(/\/en\/reviews\/?\?merci=\d+#avis-\d+$/);
  await page.locator('[data-thanks]').waitFor();
  assert(await page.locator('figure:target').innerText().then((x) => x.includes('Home Visitor')), 'home: review published, shown on the reviews page with the thanks');

  // mobile form
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await m.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }));
  const mp = await m.newPage();
  await mp.goto(B + '/fr/avis#review-form');
  await mp.waitForTimeout(1500);
  await mp.locator('#review-form-el').scrollIntoViewIfNeeded();
  await mp.waitForTimeout(800);
  await mp.screenshot({ path: SHOTS + '07-mobile-formulaire.png' });

  // admin: hide / show / delete
  await page.goto(B + '/admin/reviews');
  await page.screenshot({ path: SHOTS + '08-admin-avis.png' });
  await page.getByRole('button', { name: 'Masquer l’avis de Samira B.' }).click();
  await page.getByText('est masqué').waitFor();
  let html = await (await fetch(B + '/fr/avis')).text();
  assert(!html.includes('Samira B.'), 'hidden review no longer public');
  await page.getByRole('button', { name: /^Masqués/ }).click();
  await page.screenshot({ path: SHOTS + '09-admin-masques.png' });
  await page.getByRole('button', { name: 'Réafficher l’avis de Samira B.' }).click();
  await page.getByText('de nouveau visible').waitFor();
  html = await (await fetch(B + '/fr/avis')).text();
  assert(html.includes('Samira B.'), 'review visible again');
  await page.getByRole('button', { name: /^Tous/ }).click();
  for (const name of ['Samira B.', 'يوسف', 'Home Visitor']) {
    await page.getByRole('button', { name: `Supprimer l’avis de ${name}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' }).click();
    await page.getByText(`L’avis de ${name} a été supprimé.`).waitFor();
  }
  html = await (await fetch(B + '/fr/avis')).text();
  assert(!html.includes('Samira B.'), 'deleted review gone');
  assert(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
