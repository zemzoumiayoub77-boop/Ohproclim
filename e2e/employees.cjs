/**
 * E2E: admin › Employés. Run with `npm run test:e2e -- employees`.
 *  - add two technicians (daily pay 250 and 200 DH);
 *  - automatic attendance: Monday to Saturday everyone is already counted
 *    « Journée » (Sunday: day off, notice shown); the admin only marks a half
 *    day with a note; yesterday recorded by hand (before the date of entry);
 *  - a person added with a date of entry 6 days ago: 6 days counted (one
 *    Sunday in any 7 days);
 *  - the list shows days worked and pay for the month;
 *  - a raise only counts for new days (today keeps 250 DH);
 *  - one person's month: calendar, an advance and its deletion, what is left
 *    to pay, the WhatsApp recap link;
 *  - deleting a person; phone layout without horizontal scrolling.
 * Screenshots in .e2e/shots/employees/.
 */
const { B, shots } = require('./env.cjs');
const SHOTS = shots('employees');
const { chromium } = require('playwright');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('• ok', m); };
const hydrated = (pg) => pg.waitForFunction(() => ![...document.querySelectorAll('astro-island')].some((i) => i.hasAttribute('ssr')));
const mad = (s) => s.replace(/\s+/g, ' ').trim();

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  const yesterday = d.toISOString().slice(0, 10);
  const sameMonth = yesterday.slice(0, 7) === today.slice(0, 7);
  const sunday = new Date(`${today}T00:00:00Z`).getUTCDay() === 0;

  // ---------- Menu entry and empty list
  await page.goto(B + '/admin');
  await page.getByRole('navigation', { name: 'Administration' }).getByRole('link', { name: 'Employés' }).click();
  await page.waitForURL('**/admin/employees');
  await hydrated(page);
  assert(await page.getByText('Aucun employé pour le moment').isVisible(), 'empty list explains what to do');

  // ---------- Add two people
  const add = async (name, role, phone, rate) => {
    await page.getByRole('button', { name: 'Ajouter un employé' }).click();
    await page.getByLabel('Nom et prénom *').fill(name);
    await page.getByLabel('Poste (ex. : technicien, aide)').fill(role);
    await page.getByLabel('Téléphone').fill(phone);
    await page.getByLabel('Salaire d’une journée (DH)').fill(rate);
    await page.getByRole('button', { name: 'Ajouter l’employé' }).click();
    await page.getByText(`« ${name} » ajouté.`).waitFor();
  };
  await page.getByRole('button', { name: 'Ajouter un employé' }).click();
  await page.getByRole('button', { name: 'Ajouter l’employé' }).click();
  await page.getByText('Indiquez le nom.').waitFor();
  assert(true, 'a card without a name is refused with a clear message');
  errors.length = 0; // the 400 of that refusal is expected
  await page.getByRole('button', { name: 'Annuler' }).click();
  await add('Youssef Amrani', 'Technicien', '06 11 22 33 44', '250');
  await add('Karim Bennani', 'Aide', '', '200');
  assert((await page.locator('[data-employee]').count()) === 2, 'two employees in the list');
  await page.screenshot({ path: `${SHOTS}/1-liste.png`, fullPage: true });

  // ---------- Pointage of today
  await page.getByRole('link', { name: 'Pointage du jour' }).click();
  await page.waitForURL('**/admin/employees/pointage');
  await hydrated(page);
  assert((await page.locator('[data-day]').getAttribute('data-day')) === today, 'pointage opens on today (Morocco time)');
  assert(await page.getByRole('button', { name: 'Enregistrer le pointage' }).isDisabled(), 'nothing to save at first');
  const youssefBoard = page.locator('[data-board]', { hasText: 'Youssef Amrani' });
  const karim = page.locator('[data-board]', { hasText: 'Karim Bennani' });
  if (sunday) {
    assert(await page.locator('[data-sunday]').isVisible(), 'Sunday: day off notice, nobody counted');
    assert(!(await youssefBoard.locator('input[value="full"]').isChecked()), 'Sunday: not counted automatically');
    await youssefBoard.getByText('Journée', { exact: true }).click();
  } else {
    assert(await youssefBoard.locator('input[value="full"]').isChecked(), 'weekday: already counted « Journée » automatically');
    assert(await karim.locator('input[value="full"]').isChecked(), 'weekday: everyone counted automatically');
    assert((await page.locator('[data-sunday]').count()) === 0, 'no Sunday notice on a weekday');
  }
  await karim.getByText('½ journée').click();
  await karim.getByLabel('Chantier / note').fill('Hôtel Atlas');
  const nChanges = sunday ? 2 : 1;
  assert(await page.getByText(`${nChanges} modification${nChanges > 1 ? 's' : ''} à enregistrer.`).isVisible(), 'unsaved changes are counted');
  await page.screenshot({ path: `${SHOTS}/2-pointage.png`, fullPage: true });
  await page.getByRole('button', { name: 'Enregistrer le pointage' }).click();
  await page.getByText('Tout est enregistré.').waitFor();
  assert(await page.getByText(/Pointage du .* enregistré\./).isVisible(), 'pointage saved');
  await page.reload();
  await hydrated(page);
  assert(await karim.locator('input[value="half"]').isChecked(), 'half day kept after reload');
  assert((await karim.getByLabel('Chantier / note').inputValue()) === 'Hôtel Atlas', 'note kept after reload');

  // Yesterday: Youssef worked, Karim absent.
  await page.getByRole('button', { name: 'Jour précédent' }).click();
  await page.waitForURL(`**/pointage?date=${yesterday}`);
  await hydrated(page);
  assert(!(await youssefBoard.locator('input[value="full"]').isChecked()), 'the day before the date of entry is not counted');
  await youssefBoard.getByText('Journée', { exact: true }).click();
  await karim.getByText('Absent').click();
  await page.getByRole('button', { name: 'Enregistrer le pointage' }).click();
  await page.getByText('Tout est enregistré.').waitFor();
  assert(await page.getByRole('button', { name: 'Revenir à aujourd’hui' }).isVisible(), 'a way back to today');

  // ---------- The list computes the month
  await page.goto(B + '/admin/employees');
  await hydrated(page);
  const youssef = page.locator('[data-employee]', { hasText: 'Youssef Amrani' });
  const ydays = sameMonth ? '2' : '1';
  const yearned = sameMonth ? '500,00 DH' : '250,00 DH';
  assert((await youssef.locator('[data-days]').innerText()).startsWith(ydays), `Youssef: ${ydays} day(s) this month`);
  assert(mad(await youssef.locator('[data-earned]').innerText()) === yearned, `Youssef earned ${yearned}`);
  assert(mad(await page.locator('[data-employee]', { hasText: 'Karim Bennani' }).locator('[data-earned]').innerText()) === '100,00 DH', 'Karim: half day = 100 DH');

  // ---------- A raise counts for new days only
  await youssef.getByRole('button', { name: 'Modifier Youssef Amrani' }).click();
  await page.getByLabel('Salaire d’une journée (DH)').fill('300');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.getByText('« Youssef Amrani » enregistré.').waitFor();
  await page.reload();
  await hydrated(page);
  assert(mad(await youssef.locator('[data-earned]').innerText()) === yearned, 'days already recorded keep their pay after a raise');
  const ytext = mad(await youssef.innerText());
  assert(ytext.includes('300,00 DH / jour'), `new daily pay shown (${ytext.slice(0, 120)})`);

  // ---------- One person's month: calendar, advance, recap
  await youssef.getByRole('link', { name: 'Jours et paie' }).click();
  await page.waitForURL('**/admin/employees/*?month=*');
  await hydrated(page);
  assert((await page.locator(`[data-cal="${today}"]`).getAttribute('data-status')) === 'full', 'today is a full day in the calendar');
  await page.getByLabel('Montant (DH) *').fill('120');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.getByText('Avance de 120,00 DH enregistrée.').waitFor();
  assert(mad(await page.locator('[data-paid]').innerText()) === '120,00 DH', 'advance counted as given this month');
  const owedMonth = sameMonth ? '380,00 DH' : '130,00 DH';
  assert(mad(await page.locator('[data-owed]').innerText()) === owedMonth, `left to pay this month: ${owedMonth}`);
  const since = mad(await page.locator('[data-owed-total]').innerText());
  assert(since.includes('reste à payer 380,00 DH'), `left to pay since the start: 380 DH (${since})`);
  const wa = await page.getByRole('link', { name: 'Envoyer le récapitulatif par WhatsApp' }).getAttribute('href');
  assert(wa.startsWith('https://wa.me/212611223344?text=') && mad(decodeURIComponent(wa)).includes('Déjà reçu : 120,00 DH'), `WhatsApp recap to the employee’s number (${'recap'})`);
  await page.screenshot({ path: `${SHOTS}/3-mois.png`, fullPage: true });
  await page.getByRole('button', { name: /^Supprimer avance du/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
  await page.getByText('Paiement supprimé.').waitFor();
  assert(mad(await page.locator('[data-paid]').innerText()) === '0,00 DH', 'advance deleted');
  await page.locator(`[data-cal="${today}"]`).click();
  await page.waitForURL(`**/pointage?date=${today}`);
  assert(true, 'a calendar day opens its pointage');

  // ---------- Phone layout
  const phone = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 });
  const pp = await phone.newPage();
  for (const url of ['/admin/employees', '/admin/employees/pointage']) {
    await pp.goto(B + url);
    await hydrated(pp);
    const over = await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(over <= 0, `phone 360px ${url}: no horizontal scrolling`);
  }
  await pp.goto(B + '/admin/employees');
  await hydrated(pp);
  const yHref = await pp.locator('[data-employee]', { hasText: 'Youssef Amrani' }).getByRole('link', { name: 'Jours et paie' }).getAttribute('href');
  await pp.goto(B + yHref);
  await hydrated(pp);
  assert((await pp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, 'phone 360px month page: no horizontal scrolling');
  await pp.screenshot({ path: `${SHOTS}/4-mois-telephone.png`, fullPage: true });
  await pp.goto(B + '/admin/employees/pointage');
  await hydrated(pp);
  await pp.screenshot({ path: `${SHOTS}/5-pointage-telephone.png`, fullPage: true });
  await phone.close();

  // ---------- Date of entry 6 days ago: 6 days counted automatically
  await page.goto(B + '/admin/employees');
  await hydrated(page);
  const e6 = new Date(`${today}T00:00:00Z`);
  e6.setUTCDate(e6.getUTCDate() - 6);
  await page.getByRole('button', { name: 'Ajouter un employé' }).click();
  await page.getByLabel('Nom et prénom *').fill('Hassan Idrissi');
  await page.getByLabel('Salaire d’une journée (DH)').fill('200');
  await page.getByLabel('Date d’entrée').fill(e6.toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Ajouter l’employé' }).click();
  await page.getByText('« Hassan Idrissi » ajouté.', { exact: false }).waitFor();
  const hassan = page.locator('[data-employee]', { hasText: 'Hassan Idrissi' });
  await hassan.locator('[data-owed]').waitFor();
  const hOwed = mad(await hassan.locator('[data-owed]').innerText());
  assert(hOwed === '1 200,00 DH', `entered 6 days ago: 6 days × 200 DH counted automatically (${hOwed})`);

  // ---------- Delete a person
  await page.getByRole('button', { name: 'Supprimer Karim Bennani' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' }).click();
  await page.getByText('« Karim Bennani » supprimé, avec ses journées et paiements.').waitFor();
  await page.reload();
  await hydrated(page);
  assert((await page.locator('[data-employee]').count()) === 2, 'two employees left after deletion');


  assert(errors.length === 0, `no console errors (${errors.join(' | ')})`);
  await browser.close();
  console.log('\nemployees: all checks passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
