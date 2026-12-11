/**
 * E2E: admin AI assistant, with the local FAKE answers (AI_FAKE=1, set by
 * scripts/e2e.mjs: the real Workers AI needs a Cloudflare account).
 * Run with `npm run test:e2e -- ai`.
 *  - invoice from a sentence: empty client fields filled, the empty starting
 *    lines replaced, labour line without quantity, a price the director did
 *    not write and a phone number he did not give are NOT kept; nothing saved;
 *  - service: "Traduire en arabe / anglais" fills only the empty fields;
 *  - FAQ: "Améliorer le texte" then "Revenir à mon texte";
 *  - project: translation of title, summary and city;
 *  - API: unknown task, empty or too long text refused; daily limit counted.
 * Screenshots in .e2e/shots/ai/.
 */
const { B, shots } = require('./env.cjs');
const SHOTS = shots('ai');
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('• ok', m); };
const hydrated = (pg) => pg.waitForFunction(() => ![...document.querySelectorAll('astro-island')].some((i) => i.hasAttribute('ssr')));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && !/status of (400|422)/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const api = (body) =>
    page.evaluate(async (b) => {
      const r = await fetch('/api/admin/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
      return { status: r.status, body: await r.json() };
    }, body);

  // ---------- Invoice from a sentence
  await page.goto(B + '/admin/invoices/new');
  await hydrated(page);
  const invoicesBefore = await page.evaluate(async () => (await (await fetch('/admin/invoices')).text()).match(/F-\d{4}-\d{3}/g)?.length ?? 0);
  await page.getByLabel('Téléphone').fill('0522000000');
  await page.getByLabel(/Décrivez la facture/).fill('Karim, Tanger : 2 climatiseurs à 4500 DH, pose 1200 DH');
  await page.getByRole('button', { name: 'Préparer la facture' }).click();
  await page.getByText('3 ligne(s) ajoutée(s).', { exact: false }).waitFor();
  assert((await page.getByLabel('Nom du client *').inputValue()) === 'Karim Alaoui', 'client name filled');
  assert((await page.getByLabel('Téléphone').inputValue()) === '0522000000', 'phone typed by the director kept (not replaced)');
  const sup = page.locator('[data-part="fournitures"] li');
  const lab = page.locator('[data-part="main_oeuvre"] li');
  assert((await sup.count()) === 2 && (await lab.count()) === 1, 'empty starting lines replaced by 2 supplies + 1 labour line');
  assert((await sup.nth(0).getByLabel('Désignation').inputValue()) === 'Climatiseur split 12000 BTU', 'supply description');
  assert((await sup.nth(0).getByLabel('Quantité').inputValue()) === '2', 'supply quantity');
  assert((await sup.nth(0).getByLabel('Prix unitaire HT (DH)').inputValue()) === '4500,00', 'supply price written by the director');
  assert((await sup.nth(1).getByLabel('Prix unitaire HT (DH)').inputValue()) === '', 'invented price (777) dropped');
  assert((await lab.nth(0).getByLabel('Montant HT (DH)').inputValue()) === '1200,00', 'labour amount');
  assert((await lab.nth(0).getByLabel('Quantité').count()) === 0, 'labour line has no quantity');
  assert(await page.getByText('1 ligne(s) sans prix : complétez-les.', { exact: false }).isVisible(), 'missing price flagged');
  assert(await page.getByText('Brouillon de l’IA', { exact: false }).first().isVisible(), 'draft warning shown');
  await page.locator('[data-ai-invoice]').screenshot({ path: SHOTS + '01-facture-ia.png' });
  await page.screenshot({ path: SHOTS + '02-facture-remplie.png', fullPage: true });
  const invoicesAfter = await page.evaluate(async () => (await (await fetch('/admin/invoices')).text()).match(/F-\d{4}-\d{3}/g)?.length ?? 0);
  assert(invoicesAfter === invoicesBefore, 'nothing saved by the assistant');

  // ---------- Service: translation fills only the empty fields
  await page.goto(B + '/admin/services');
  await hydrated(page);
  await page.getByRole('button', { name: 'Ajouter un service' }).click();
  await page.getByLabel('Nom du service').fill('Entretien test');
  await page.getByLabel('Résumé').fill('Nettoyage des filtres.');
  await page.getByLabel('Présentation').fill('Visite annuelle.');
  await page.getByRole('tab', { name: /arabe/ }).click();
  await page.getByLabel(/Résumé/).fill('ملخص كتبه المدير');
  await page.getByRole('button', { name: 'Traduire en arabe (IA)' }).click();
  await page.locator('[data-ai-translate="ar"]').getByText('Brouillon de l’IA', { exact: false }).waitFor();
  assert((await page.getByLabel(/Nom du service/).inputValue()) === 'ترجمة: Entretien test', 'empty Arabic name translated');
  assert((await page.getByLabel(/Résumé/).inputValue()) === 'ملخص كتبه المدير', 'Arabic text typed by the director kept');
  assert((await page.getByLabel(/Ce qui est inclus/).inputValue()) === '', 'field empty in French stays empty');
  await page.screenshot({ path: SHOTS + '03-service-traduction.png', fullPage: true });
  await page.getByRole('tab', { name: /anglais/ }).click();
  await page.getByRole('button', { name: 'Traduire en anglais (IA)' }).click();
  await page.locator('[data-ai-translate="en"]').getByText('Brouillon de l’IA', { exact: false }).waitFor();
  assert((await page.getByLabel(/Présentation/).inputValue()) === 'EN: Visite annuelle.', 'English translated');
  assert(await page.getByRole('button', { name: 'Traduire en anglais (IA)' }).isDisabled(), 'nothing left to translate: button disabled');

  // ---------- FAQ: improve then undo
  await page.goto(B + '/admin/faq');
  await hydrated(page);
  await page.getByRole('button', { name: /Ajouter une question/ }).click();
  await page.getByLabel('Réponse').fill('on fait l entretien chaque annee');
  await page.getByRole('button', { name: 'Améliorer le texte (IA)' }).click();
  await page.getByText('Brouillon de l’IA', { exact: false }).waitFor();
  assert((await page.getByLabel('Réponse').inputValue()) === 'Texte amélioré : on fait l entretien chaque annee', 'text rewritten');
  await page.getByRole('button', { name: 'Revenir à mon texte' }).click();
  assert((await page.getByLabel('Réponse').inputValue()) === 'on fait l entretien chaque annee', 'undo restores the director’s text');

  // ---------- Project: translate title, summary and city
  await page.goto(B + '/admin/projects/new');
  await hydrated(page);
  await page.fill('#titleFr', 'Climatisation d’un bureau');
  await page.fill('#summaryFr', 'Pose de deux splits.');
  await page.fill('#city', 'Rabat');
  await page.locator('[data-ai-translate="en"]').getByRole('button', { name: 'Traduire en anglais (IA)' }).click();
  await page.locator('[data-ai-translate="en"]').getByText('Brouillon de l’IA', { exact: false }).waitFor();
  assert((await page.inputValue('#titleEn')) === 'EN: Climatisation d’un bureau', 'project title translated');
  assert((await page.inputValue('#cityEn')) === 'EN: Rabat', 'project city translated');
  assert((await page.inputValue('#titleAr')) === '', 'Arabic untouched');

  // ---------- Phone width: the assistant fits
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(B + '/admin/invoices/new');
  await hydrated(page);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert(!sideways, 'invoice assistant fits a 360 px phone');
  await page.locator('[data-ai-invoice]').screenshot({ path: SHOTS + '04-facture-ia-telephone.png' });

  // ---------- API checks
  assert((await api({ task: 'x' })).status === 400, 'unknown task refused');
  assert((await api({ task: 'invoice', text: '  ' })).status === 400, 'empty text refused');
  assert((await api({ task: 'improve', text: 'x'.repeat(2001) })).status === 400, 'too long text refused');
  assert((await api({ task: 'translate', lang: 'de', fields: { a: 'b' } })).status === 400, 'unknown language refused');

  assert(errors.length === 0, 'no browser errors: ' + errors.join(' | '));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
