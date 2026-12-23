/**
 * E2E: invoices (admin › Factures). Run with `npm run test:e2e -- invoices`.
 *  - settings (payment terms) saved; no footer field and no footer printed;
 *  - a new invoice from a quote request: client pre-filled, supplies and
 *    labour lines, live totals, validation messages, number F-<year>-001;
 *  - numbering: next invoice set to 20 (a number already used is refused);
 *  - the print page (A4): both parts with their subtotals, totals, amount in
 *    words, no footer line; nothing of the screen toolbar when printed (PDF made);
 *  - status "Payée", second invoice gets 002, only the last one can be deleted;
 *  - phone layout without horizontal scrolling.
 * Screenshots in .e2e/shots/invoices/ (with a PDF of the printed invoice).
 */
const { B, shots, LOCAL, root } = require('./env.cjs');
const SHOTS = shots('invoices');
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('• ok', m); };
const hydrated = (pg) => pg.waitForFunction(() => ![...document.querySelectorAll('astro-island')].some((i) => i.hasAttribute('ssr')));
const NNBSP = ' ';
const NBSP = ' ';

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && !/status of (400|409)/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  // A quote request to start from.
  require('child_process').execSync(
    `npx wrangler d1 execute DB ${LOCAL} --command "INSERT INTO quote_requests (id, full_name, phone, city, service_label, description) VALUES (9001, 'Hôtel Atlas', '+212612345678', 'Kénitra', 'Installation climatisation', 'Deux splits pour le hall')"`,
    { cwd: root, stdio: 'ignore' },
  );

  // ---------- Settings
  await page.goto(B + '/admin/invoices');
  await hydrated(page);
  assert(await page.getByText('Aucune facture pour le moment.').isVisible(), 'empty list');
  assert((await page.getByLabel('Pied de facture').count()) === 0, 'no « Pied de facture » field any more');
  await page.getByLabel('Conditions de paiement par défaut').fill('Paiement à réception de la facture.');
  await page.getByRole('button', { name: 'Enregistrer les réglages' }).click();
  await page.getByText('Réglages des factures enregistrés.').waitFor();

  // ---------- From a quote request
  await page.goto(B + '/admin/quotes#devis-9001');
  await hydrated(page);
  await page.locator('#devis-9001').getByRole('link', { name: 'Créer une facture' }).click();
  await page.waitForURL(/\/admin\/invoices\/new\?devis=9001$/);
  await hydrated(page);
  assert((await page.getByLabel('Nom du client *').inputValue()) === 'Hôtel Atlas', 'client name from the quote');
  assert((await page.getByLabel('Téléphone').inputValue()) === '+212612345678', 'phone from the quote');
  assert((await page.getByLabel('Conditions de paiement').inputValue()) === 'Paiement à réception de la facture.', 'default payment terms');
  assert((await page.getByLabel('TVA (%)').inputValue()) === '20', 'default VAT');

  // Validation: a supply line with a price but no description, a bad ICE.
  const sup = page.locator('[data-part="fournitures"]');
  const lab = page.locator('[data-part="main_oeuvre"]');
  await sup.getByLabel('Prix unitaire HT (DH)').first().fill('4500');
  await page.getByLabel('ICE du client (entreprise)').fill('123');
  await page.getByRole('button', { name: 'Créer la facture' }).click();
  await page.getByText('Certains champs sont à corriger.').waitFor();
  assert(await page.getByText('Décrivez la ligne.').isVisible(), 'line without description refused');
  assert(await page.getByText('L’ICE compte 15 chiffres.').isVisible(), 'wrong ICE refused');
  await page.getByLabel('ICE du client (entreprise)').fill('');

  await sup.getByLabel('Désignation 1').fill('Climatiseur split 12 000 BTU');
  await sup.getByLabel('Quantité').first().fill('2');
  await sup.getByRole('button', { name: 'Ajouter une fourniture' }).click();
  // Supplies list: the article fills the description and the unit.
  await sup.getByLabel('Choisir un article pour la ligne 2').selectOption({ label: 'Cuivre 5/8 3/8 (m)' });
  assert((await sup.getByLabel('Désignation 2').inputValue()) === 'Cuivre 5/8 3/8', 'article chosen in the supplies list');
  assert((await sup.getByLabel('Unité').nth(1).inputValue()) === 'm', 'its unit (m) filled');
  assert((await sup.getByLabel('Choisir un article pour la ligne 1').locator('option', { hasText: 'Climatiseur gainable puissance 36000btu' }).count()) === 1, 'starting list has the gainable 36000 BTU');
  await sup.getByLabel('Quantité').nth(1).fill('7,5');
  await sup.getByLabel('Prix unitaire HT (DH)').nth(1).fill('85,50');
  await lab.getByLabel('Désignation 1').fill('Pose et mise en service');
  assert((await lab.getByLabel('Quantité').count()) === 0 && (await lab.getByLabel('Unité').count()) === 0, 'labour lines: no quantity nor unit');
  await lab.getByLabel('Montant HT (DH)').first().fill('1200');
  await page.getByLabel('Objet').fill('Climatisation du hall');
  const ttc = `13${NNBSP}009,50${NBSP}DH`;
  assert((await page.locator('[data-total-ttc]').innerText()) === ttc, `live total TTC ${ttc}`);
  assert((await lab.innerText()).includes(`1${NNBSP}200,00${NBSP}DH`), 'labour subtotal');
  await page.screenshot({ path: SHOTS + '01-nouvelle-facture.png', fullPage: true });
  await page.getByRole('button', { name: 'Créer la facture' }).click();
  await page.waitForURL(/\/admin\/invoices\/\d+\?created=1$/);
  const year = new Date().getFullYear();
  await page.getByRole('heading', { name: `Facture F-${year}-001` }).waitFor();
  assert(await page.getByText(`Facture F-${year}-001 créée.`).isVisible(), 'created with the first number of the year');
  const firstUrl = page.url().replace(/\?.*/, '');

  // ---------- Print page
  await page.getByRole('link', { name: 'Imprimer · PDF · WhatsApp' }).click();
  await page.waitForURL(/\/print$/);
  const inv = page.locator('[data-invoice]');
  const text = await inv.innerText();
  assert(text.includes(`N° F-${year}-001`) && text.includes('Hôtel Atlas') && text.includes('Climatisation du hall'), 'number, client and subject printed');
  assert(text.includes('FOURNITURES ET MATÉRIEL') && text.includes('MAIN-D’ŒUVRE'), 'both parts printed');
  assert((await page.locator('[data-labour-line]').count()) === 1 && !(await page.locator('[data-labour-line]').innerText()).includes('×'), 'labour printed without quantity');
  assert(text.includes('Sous-total main-d’œuvre') && text.includes(`1${NNBSP}200,00${NBSP}DH`), 'labour subtotal printed');
  assert((await page.locator('[data-print-ttc]').innerText()) === ttc, 'total TTC printed');
  assert(text.includes('treize mille neuf dirhams et cinquante centimes'), 'amount in words');
  assert(!text.includes('CNSS') && !text.includes('Patente') && (await page.locator('footer').count()) === 0 && text.includes('Paiement à réception'), 'payment terms printed, no footer line at the bottom');
  assert(text.includes('ohproclim93@gmail.com') && !text.includes('ICE : \n'), 'company details from admin › Entreprise, empty ones not printed');
  await page.screenshot({ path: SHOTS + '02-impression-ecran.png', fullPage: true });
  await page.emulateMedia({ media: 'print' });
  assert(!(await page.locator('[data-print]').isVisible()), 'toolbar hidden when printed');
  await page.pdf({ path: SHOTS + 'facture.pdf', format: 'A4', printBackground: true });
  await page.emulateMedia({ media: 'screen' });
  console.log('• ok PDF of the printed invoice written');

  // ---------- Status, second invoice, delete rules
  await page.goto(firstUrl);
  await hydrated(page);
  await page.getByLabel('Statut').selectOption('paid');
  await page.getByText(`Facture F-${year}-001 : payée.`).waitFor();
  assert((await page.getByRole('button', { name: 'Supprimer', exact: true }).count()) === 1, 'last invoice of the year can be deleted');

  await page.goto(B + '/admin/invoices/new');
  await hydrated(page);
  await page.getByLabel('Nom du client *').fill('Client Test');
  await lab.getByLabel('Désignation 1').fill('Entretien annuel');
  await lab.getByLabel('Montant HT (DH)').first().fill('600');
  await page.getByLabel('TVA (%)').fill('0');
  await page.getByRole('button', { name: 'Créer la facture' }).click();
  await page.getByRole('heading', { name: `Facture F-${year}-002` }).waitFor();
  console.log('• ok second invoice numbered 002');

  await page.goto(firstUrl);
  await hydrated(page);
  assert((await page.getByRole('button', { name: 'Supprimer', exact: true }).count()) === 0, 'an older invoice cannot be deleted (only cancelled)');
  const r = await page.evaluate(async (u) => (await fetch(u, { method: 'DELETE' })).status, firstUrl.replace('/admin/', '/api/admin/'));
  assert(r === 409, `API also refuses to delete an older invoice (${r})`);

  // ---------- The quote request is done, with a link to its invoice
  await page.goto(B + '/admin/quotes');
  await hydrated(page);
  assert((await page.locator('#devis-9001').count()) === 0, 'request with an invoice no longer « à traiter »');
  await page.getByRole('button', { name: /^Terminées \(1\)/ }).click();
  assert(await page.locator('#devis-9001').getByRole('link', { name: `Facture F-${year}-001` }).isVisible(), 'done request links to its invoice');

  // ---------- Clients: added by the invoices, new invoice from a card, edit, delete
  await page.goto(B + '/admin/clients');
  await hydrated(page);
  const cards = page.locator('[data-client]');
  assert((await cards.filter({ hasText: 'Hôtel Atlas' }).count()) === 1 && (await cards.filter({ hasText: 'Client Test' }).count()) === 1, 'both invoice clients added, once each');
  const atlas = cards.filter({ hasText: 'Hôtel Atlas' });
  assert((await atlas.innerText()).includes('1 facture') && (await atlas.innerText()).includes('+212612345678'), 'client card: phone and invoice count');
  await page.screenshot({ path: SHOTS + '05-clients.png', fullPage: true });
  await page.getByRole('button', { name: 'Ajouter un client' }).click();
  await page.getByRole('button', { name: 'Ajouter le client' }).click();
  await page.getByText('Indiquez le nom du client.').waitFor();
  await page.getByLabel('Nom du client *').fill('Société Test');
  await page.getByLabel('Téléphone').fill('0522 00 00 00');
  await page.getByLabel('Adresse / ville').fill('Casablanca');
  await page.getByRole('button', { name: 'Ajouter le client' }).click();
  await page.getByText('Client « Société Test » ajouté.').waitFor();
  await cards.filter({ hasText: 'Société Test' }).getByRole('link', { name: 'Nouvelle facture' }).click();
  await page.waitForURL(/\/admin\/invoices\/new\?client=\d+$/);
  await hydrated(page);
  assert((await page.getByLabel('Nom du client *').inputValue()) === 'Société Test' && (await page.getByLabel('Téléphone').inputValue()) === '0522 00 00 00', 'invoice started from a client card');
  await page.getByLabel('Client déjà enregistré').selectOption({ label: 'Hôtel Atlas · +212612345678' });
  assert((await page.getByLabel('Nom du client *').inputValue()) === 'Hôtel Atlas', 'saved client chosen in the invoice');
  await page.goto(B + '/admin/clients');
  await hydrated(page);
  await page.getByRole('button', { name: 'Supprimer Société Test' }).click();
  await page.getByRole('button', { name: 'Supprimer le client' }).click();
  await page.getByText('Client « Société Test » supprimé.').waitFor();
  await atlas.getByRole('link', { name: 'Voir ses factures' }).click();
  await page.waitForURL(/\/admin\/invoices\?client=\d+$/);
  await hydrated(page);
  assert((await page.locator('ul > li a', { hasText: /^F-\d{4}-\d{3}$/ }).count()) === 1, 'invoices of one client');

  await page.goto(B + '/admin/invoices');
  await hydrated(page);
  assert((await page.locator('ul > li a', { hasText: /^F-\d{4}-\d{3}$/ }).count()) === 2, 'two invoices listed');
  assert(await page.getByText('1 à payer').isVisible(), 'unpaid count');
  await page.screenshot({ path: SHOTS + '03-liste.png', fullPage: true });

  // ---------- Numbering: the next invoice can start at 20 (never at a number already used)
  const num = page.locator('[data-numbering]');
  assert((await num.locator('[data-next]').innerText()) === `F-${year}-003`, 'next invoice shown: 003');
  await num.getByLabel('Numéro de la prochaine facture').fill('2');
  await num.getByRole('button', { name: 'Enregistrer' }).click();
  await num.getByText(`La facture F-${year}-002 existe déjà`).waitFor();
  assert(true, 'a number already used is refused with a clear message');
  await num.getByLabel('Numéro de la prochaine facture').fill('20');
  await num.getByRole('button', { name: 'Enregistrer' }).click();
  await num.getByText(`Enregistré : la prochaine facture sera F-${year}-020.`).waitFor();
  const n20 = await page.evaluate(async (y) => {
    const r = await fetch('/api/admin/invoices', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ issueDate: `${y}-06-01`, clientName: 'Test numérotation', tvaRate: '20', lines: [{ part: 'main_oeuvre', description: 'Test', quantity: '1', unit: '', unitPrice: '100' }] }) });
    return (await r.json()).invoice;
  }, year);
  assert(n20 && n20.number === `F-${year}-020`, `next invoice numbered F-${year}-020 (${n20 && n20.number})`);
  await page.evaluate((id) => fetch(`/api/admin/invoices/${id}`, { method: 'DELETE' }), n20.id);
  await num.screenshot({ path: SHOTS + '03b-numerotation.png' });

  // ---------- Phone
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const mp = await m.newPage();
  for (const u of ['/admin/invoices', '/admin/invoices/new', '/admin/clients', firstUrl.replace(B, '')]) {
    await mp.goto(B + u);
    await hydrated(mp);
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(over <= 0, `phone ${u}: no horizontal scrolling (${over})`);
  }
  await mp.goto(B + '/admin/invoices/new');
  await hydrated(mp);
  await mp.screenshot({ path: SHOTS + '04-telephone.png', fullPage: true });
  await m.close();

  assert(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
