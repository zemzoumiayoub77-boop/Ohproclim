/**
 * E2E: devis (admin › Devis) and sending a document as PDF on WhatsApp.
 * Run with `npm run test:e2e -- estimates`.
 *  - a website request → « Créer un devis »: client pre-filled, validity date,
 *    number D-<year>-001, the request moves to « contacté »;
 *  - the printable devis: title, validity, « Bon pour accord »;
 *  - « Télécharger le PDF »: a real PDF made in the browser (CSP respected);
 *  - « Envoyer sur WhatsApp »: on a computer, PDF downloaded + wa.me opened on
 *    the client's number; on a phone, the share sheet gets the PDF file;
 *  - sending it on WhatsApp closes the website request (« Terminée ») and its
 *    visitor is in admin › Clients; a request marked « Client contacté » by
 *    hand also adds its visitor to the clients;
 *  - « Transformer en facture »: the invoice copies the devis, the devis
 *    becomes « Accepté » with a link to its invoice, the request is done;
 *  - phone layout without horizontal scrolling.
 * Screenshots and the PDFs in .e2e/shots/estimates/.
 */
const { B, shots, LOCAL, root } = require('./env.cjs');
const SHOTS = shots('estimates');
const fs = require('fs');
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('• ok', m); };
const hydrated = (pg) => pg.waitForFunction(() => ![...document.querySelectorAll('astro-island')].some((i) => i.hasAttribute('ssr')));

const isPdf = (file) => {
  const t = fs.readFileSync(file).toString('latin1');
  return { ok: t.startsWith('%PDF-1.4') && t.trimEnd().endsWith('%%EOF'), pages: (t.match(/\/Type \/Page /g) || []).length, size: t.length };
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  // A computer: no file sharing.
  await ctx.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }); });
  // WhatsApp is not opened for real: the address asked for is kept.
  const waUrls = [];
  await ctx.route(/^https:\/\/(api\.)?wa\.me\//, (r) => { waUrls.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: 'WhatsApp' }); });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  require('child_process').execSync(
    `npx wrangler d1 execute DB ${LOCAL} --command "INSERT INTO quote_requests (id, full_name, phone, city, service_label, description) VALUES (9101, 'Riad Zitoun', '06 38 92 88 39', 'Fès', 'Installation climatisation', 'Trois splits pour les chambres')"`,
    { cwd: root, stdio: 'ignore' },
  );
  const year = new Date().getFullYear();

  // ---------- Company stamp (Factures › Réglages): a blue stamp photographed on white paper
  await page.goto(B + '/admin/invoices');
  await hydrated(page);
  const stampJpeg = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 900;
    const x = c.getContext('2d');
    x.fillStyle = '#f7f6f2';
    x.fillRect(0, 0, 1200, 900);
    x.strokeStyle = '#1d3f9a';
    x.lineWidth = 18;
    x.beginPath();
    x.arc(600, 450, 260, 0, Math.PI * 2);
    x.stroke();
    x.fillStyle = '#1d3f9a';
    x.font = 'bold 70px sans-serif';
    x.textAlign = 'center';
    x.fillText('O&H TEST', 600, 475);
    return c.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  const stampFile = require('path').join(SHOTS, 'cachet-test.jpg');
  fs.writeFileSync(stampFile, Buffer.from(stampJpeg, 'base64'));
  const stampBox = page.locator('[data-stamp-settings]');
  assert(await stampBox.getByText('Aucun cachet').isVisible(), 'no stamp at first');
  await stampBox.getByLabel('Photo du cachet').setInputFiles(stampFile);
  await stampBox.getByRole('img', { name: 'Aperçu du nouveau cachet' }).waitFor();
  await stampBox.getByRole('button', { name: 'Enregistrer le cachet' }).click();
  await page.getByText('Cachet enregistré').waitFor();
  const stampSize = await stampBox.getByRole('img', { name: 'Cachet de l’entreprise' }).evaluate((i) => new Promise((r) => (i.complete ? r([i.naturalWidth, i.naturalHeight]) : (i.onload = () => r([i.naturalWidth, i.naturalHeight])))));
  assert(stampSize[0] > 500 && stampSize[0] <= 800 && Math.abs(stampSize[0] - stampSize[1]) < 10, `stamp reduced and cropped around the circle (${stampSize.join('×')})`);
  const corner = await stampBox.getByRole('img', { name: 'Cachet de l’entreprise' }).evaluate((i) => {
    const c = document.createElement('canvas');
    c.width = i.naturalWidth;
    c.height = i.naturalHeight;
    const x = c.getContext('2d');
    x.drawImage(i, 0, 0);
    return [x.getImageData(2, 2, 1, 1).data[3], x.getImageData(Math.round(i.naturalWidth / 2), 9, 1, 1).data[3]];
  });
  assert(corner[0] === 0 && corner[1] === 255, `white paper transparent, ink kept (alpha ${corner.join(', ')})`);
  await stampBox.screenshot({ path: SHOTS + '00-cachet-reglages.png' });

  // ---------- From a website request
  await page.goto(B + '/admin/quotes#devis-9101');
  await hydrated(page);
  await page.locator('#devis-9101').getByRole('link', { name: 'Créer un devis' }).click();
  await page.waitForURL(/\/admin\/estimates\/new\?devis=9101$/);
  await hydrated(page);
  assert((await page.getByLabel('Nom du client *').inputValue()) === 'Riad Zitoun', 'client from the request');
  const valid = await page.getByLabel('Valable jusqu’au').inputValue();
  assert(/^\d{4}-\d{2}-\d{2}$/.test(valid) && valid > (await page.getByLabel('Date du devis *').inputValue()), `validity date proposed (${valid})`);
  const sup = page.locator('[data-part="fournitures"]');
  const lab = page.locator('[data-part="main_oeuvre"]');
  await sup.getByLabel('Choisir un article pour la ligne 1').selectOption({ label: 'Climatiseur split murale puissance 12000btu (u)' });
  await sup.getByLabel('Quantité').first().fill('3');
  await sup.getByLabel('Prix unitaire HT (DH)').first().fill('4200');
  await lab.getByLabel('Désignation 1').fill('Pose et mise en service');
  await lab.getByLabel('Montant HT (DH)').first().fill('1500');
  await page.getByLabel('Objet').fill('Climatisation des chambres');
  await page.screenshot({ path: SHOTS + '01-nouveau-devis.png', fullPage: true });
  await page.getByRole('button', { name: 'Créer le devis' }).click();
  await page.getByRole('heading', { name: `Devis D-${year}-001` }).waitFor();
  assert(await page.getByText(`Devis D-${year}-001 créé.`).isVisible(), 'created with D-<year>-001');
  const devisUrl = page.url().replace(/\?.*/, '');
  assert((await page.getByLabel('Statut').inputValue()) === 'pending', 'status « En attente »');

  await page.goto(B + '/admin/quotes');
  await hydrated(page);
  const card = page.locator('#devis-9101');
  assert(await card.getByRole('link', { name: `Devis D-${year}-001` }).isVisible(), 'request links to its devis (still to handle, now contacted)');

  // ---------- Printable devis
  await page.goto(devisUrl + '/print');
  const doc = page.locator('[data-invoice]');
  const text = await doc.innerText();
  assert(text.includes(`N° D-${year}-001`) && /DEVIS/i.test(text) && text.includes('Riad Zitoun'), 'devis number, title and client');
  assert(text.includes('Valable jusqu') && text.includes('Bon pour accord') && text.includes('Arrêté le présent devis'), 'validity, « Bon pour accord » and amount sentence');
  assert((await page.locator('[data-stamp]').count()) === 0 && !text.includes('Cachet et signature'), 'devis: no « Cachet et signature » box, only « Bon pour accord »');
  await page.screenshot({ path: SHOTS + '02-devis-imprimable.png', fullPage: true });
  await page.emulateMedia({ media: 'print' });
  assert(!(await page.locator('[data-doc-actions]').isVisible()), 'buttons hidden when printed');
  await page.emulateMedia({ media: 'screen' });

  // ---------- Download the PDF
  let [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Télécharger le PDF' }).click()]);
  assert(dl.suggestedFilename() === `Devis-D-${year}-001.pdf`, `file name ${dl.suggestedFilename()}`);
  await dl.saveAs(SHOTS + 'devis.pdf');
  let pdf = isPdf(SHOTS + 'devis.pdf');
  assert(pdf.ok && pdf.pages === 1 && pdf.size > 20000, `PDF made in the browser (${pdf.pages} page, ${Math.round(pdf.size / 1024)} KB)`);
  await page.getByText(`PDF téléchargé : Devis-D-${year}-001.pdf`).waitFor();

  // ---------- WhatsApp on a computer: download + conversation with the client
  const [popup, dl2] = await Promise.all([
    page.waitForEvent('popup'),
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Envoyer sur WhatsApp' }).click(),
  ]);
  await popup.waitForLoadState();
  await popup.close();
  const wa = new URL(waUrls[0] || 'about:blank');
  assert(wa.hostname === 'wa.me' && wa.pathname === '/212638928839', `WhatsApp opened on the client's number (${wa.pathname})`);
  const msg = wa.searchParams.get('text') || '';
  assert(msg.includes('Bonjour Riad Zitoun') && msg.includes(`D-${year}-001`) && msg.includes('TTC'), 'message with the number and the amount');
  assert(dl2.suggestedFilename() === `Devis-D-${year}-001.pdf`, 'PDF downloaded to attach');
  await page.getByText(/joignez-le au message/).waitFor();
  await page.getByText('La demande du client est passée en « Terminée ».').waitFor();
  console.log('• ok sent on WhatsApp: the website request is « Terminée »');
  await page.goto(B + '/admin/quotes');
  await hydrated(page);
  assert((await page.locator('#devis-9101').count()) === 0, 'request no longer « à traiter » once the devis is sent');
  await page.goto(B + '/admin/clients');
  await hydrated(page);
  assert((await page.locator('[data-client]', { hasText: 'Riad Zitoun' }).count()) === 1, 'the visitor is now a client');
  await page.goto(devisUrl + '/print');

  // ---------- WhatsApp on a phone: the share sheet gets the PDF
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await m.addInitScript(() => {
    window.__shared = null;
    Object.defineProperty(navigator, 'canShare', { value: (d) => !!d?.files, configurable: true });
    Object.defineProperty(navigator, 'share', {
      value: async (d) => { window.__shared = { names: d.files.map((f) => f.name), types: d.files.map((f) => f.type), size: d.files[0].size, text: d.text }; },
      configurable: true,
    });
  });
  const mp = await m.newPage();
  mp.on('pageerror', (e) => errors.push(String(e)));
  await mp.goto(devisUrl + '/print');
  await mp.getByRole('button', { name: 'Envoyer sur WhatsApp' }).click();
  await mp.getByText('Choisissez WhatsApp puis le client dans la liste.').waitFor();
  const shared = await mp.evaluate(() => window.__shared);
  assert(shared && shared.names[0] === `Devis-D-${year}-001.pdf` && shared.types[0] === 'application/pdf' && shared.size > 20000, 'phone: PDF file given to the share sheet');
  assert(shared.text.includes('Riad Zitoun'), 'phone: message with it');
  await mp.screenshot({ path: SHOTS + '03-telephone-devis.png', fullPage: true });

  // ---------- Devis → facture
  await page.goto(devisUrl);
  await hydrated(page);
  await page.getByRole('link', { name: 'Transformer en facture' }).click();
  await page.waitForURL(/\/admin\/invoices\/new\?devis-doc=\d+$/);
  await hydrated(page);
  assert((await page.getByLabel('Nom du client *').inputValue()) === 'Riad Zitoun' && (await page.getByLabel('Objet').inputValue()) === 'Climatisation des chambres', 'invoice copies the devis');
  assert((await sup.getByLabel('Désignation 1').inputValue()).startsWith('Climatiseur split murale'), 'lines copied');
  await page.getByRole('button', { name: 'Créer la facture' }).click();
  await page.getByRole('heading', { name: /^Facture F-\d{4}-\d{3}$/ }).waitFor();
  const invNumber = (await page.getByRole('heading', { name: /^Facture F-/ }).innerText()).replace('Facture ', '');
  await page.goto(devisUrl);
  await hydrated(page);
  assert((await page.getByLabel('Statut').inputValue()) === 'accepted', 'devis now « Accepté »');
  assert(await page.getByRole('link', { name: new RegExp(`Facture ${invNumber}`) }).isVisible(), 'devis links to its invoice');
  assert((await page.getByRole('link', { name: 'Transformer en facture' }).count()) === 0, 'cannot be transformed twice');

  await page.goto(B + '/admin/clients');
  await hydrated(page);
  assert((await page.locator('[data-client]', { hasText: 'Riad Zitoun' }).count()) === 1, 'still one client card for him after the invoice');

  // ---------- A request marked « Client contacté » by hand: the visitor becomes a client
  require('child_process').execSync(
    `npx wrangler d1 execute DB ${LOCAL} --command "INSERT INTO quote_requests (id, full_name, phone, city, service_label, description) VALUES (9102, 'Karim Bennani', '0661 22 33 44', 'Meknès', 'Maintenance', 'Entretien de deux splits')"`,
    { cwd: root, stdio: 'ignore' },
  );
  await page.goto(B + '/admin/quotes#devis-9102');
  await hydrated(page);
  await page.locator('#devis-9102').getByLabel('Statut').selectOption('contacted');
  await page.getByText('Karim Bennani est dans vos clients.').waitFor();
  await page.goto(B + '/admin/clients');
  await hydrated(page);
  const karim = page.locator('[data-client]', { hasText: 'Karim Bennani' });
  assert((await karim.count()) === 1 && (await karim.innerText()).includes('0661 22 33 44') && (await karim.innerText()).includes('Meknès'), 'contacted visitor added to the clients (phone, city)');

  // The invoice too can be sent as PDF.
  const invId = (await page.evaluate(async () => (await (await fetch('/api/admin/invoices')).json()).invoices[0].id));
  await page.goto(`${B}/admin/invoices/${invId}/print`);
  assert((await page.locator('[data-stamp] img').evaluate((i) => i.complete && i.naturalWidth > 0)) === true, 'invoice: company stamp printed in « Cachet et signature »');
  [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Télécharger le PDF' }).click()]);
  assert(dl.suggestedFilename() === `Facture-${invNumber}.pdf`, 'invoice PDF file name');
  await dl.saveAs(SHOTS + 'facture.pdf');
  pdf = isPdf(SHOTS + 'facture.pdf');
  assert(pdf.ok && pdf.pages >= 1, 'invoice PDF made');

  // ---------- List and phone layout
  await page.goto(B + '/admin/estimates');
  await hydrated(page);
  assert(await page.locator('ul > li', { hasText: `D-${year}-001` }).getByText('Accepté').isVisible(), 'devis listed as accepted');
  await page.screenshot({ path: SHOTS + '04-liste-devis.png', fullPage: true });
  for (const u of ['/admin/estimates', '/admin/estimates/new', devisUrl.replace(B, ''), devisUrl.replace(B, '') + '/print']) {
    await mp.goto(B + u);
    await hydrated(mp);
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert(over <= 0, `phone ${u}: no horizontal scrolling (${over})`);
  }
  await m.close();

  assert(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
