/** E2E: backup. Run with `npm run test:e2e` (docs/TESTING.md). */
const { B, IN, TMP, shots, FAKE_TURNSTILE, sharp: loadSharp, root, LOCAL } = require('./env.cjs');
const SHOTS = shots('backup');
const sharp = loadSharp();
// Phase 12 E2E: backup card, download (fresh + stored), admin log, weekly job.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('• ok', m); };
const hydrated = (pg) => pg.waitForFunction(() => ![...document.querySelectorAll('astro-island')].some((i) => i.hasAttribute('ssr')));
const wr = (a) => execSync(`npx wrangler ${a}`, { cwd: root, stdio: 'pipe' }).toString();

(async () => {
  // start from no automatic backup
  const listed = await (await fetch(B + '/api/admin/backups')).json();
  for (const s of listed.snapshots) wr(`r2 object delete ohproclim-private/${s.key} ${LOCAL}`);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, locale: 'fr-FR', acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Sauvegardes' }) });

  await page.goto(B + '/admin');
  await hydrated(page);
  await card.getByText('Aucune n’a encore été faite').waitFor();
  assert(true, 'no automatic backup yet: explained');
  const firstText = await card.innerText();
  assert(/Dernière copie téléchargée|Aucune copie téléchargée/.test(firstText), 'download status shown');

  // Fresh download
  const [dl] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: 'Télécharger une sauvegarde' }).click()]);
  const name = dl.suggestedFilename();
  assert(/^ohproclim-sauvegarde-\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(name), 'file name ' + name);
  const file = TMP + name;
  await dl.saveAs(file);
  const snap = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert(snap.format === 'ohproclim-backup' && snap.counts.projects === 10 && snap.counts.project_images === 13 && snap.counts.services === 9, 'downloaded backup is complete: ' + JSON.stringify(snap.counts));
  await card.getByText('Sauvegarde téléchargée').first().waitFor();
  assert(await card.getByText('elle contient les coordonnées de vos clients', { exact: false }).isVisible(), 'privacy reminder shown');
  await card.getByText(/Dernière copie téléchargée sur votre ordinateur : .*\d{4}/).waitFor();
  assert(true, 'card shows the date of the last download');

  // Weekly job runs (Wrangler local scheduled trigger)
  const r = await fetch(B + '/cdn-cgi/handler/scheduled?cron=17+2+*+*+SUN');
  assert(r.status === 200, 'weekly job triggered');
  await page.waitForTimeout(1500);
  await page.reload();
  await hydrated(page);
  await card.getByText(/Sauvegarde automatique chaque dimanche\. Dernière : .*\d{4}/).waitFor();
  assert(true, 'automatic backup listed with its date and size');
  await card.screenshot({ path: SHOTS + '01-carte-sauvegardes.png' });
  await card.getByText(/Sauvegardes automatiques conservées \(1\)/).click();
  await card.screenshot({ path: SHOTS + '02-sauvegardes-automatiques.png' });
  const [dl2] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: /Télécharger la sauvegarde du/ }).click()]);
  await dl2.saveAs(TMP + 'stored.json');
  const stored = JSON.parse(fs.readFileSync(TMP + 'stored.json', 'utf8'));
  assert(stored.format === 'ohproclim-backup' && stored.counts.projects === 10, 'stored weekly backup downloads and is complete');

  // Admin log
  const log = page.locator('section', { has: page.getByRole('heading', { name: 'Dernières modifications' }) });
  await page.reload();
  await log.getByText('Sauvegarde téléchargée').first().waitFor();
  assert(true, 'downloads recorded in the admin log');

  // Security: names, GET, cross-origin
  const api = (body, origin = B) => fetch(B + '/api/admin/backups/download', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(body) });
  assert((await api({ name: '../projects/hotel-rabat-climatisation/01.webp' })).status === 404, 'path tricks refused');
  assert((await api({ name: 'auto-2020-01-01-0000.json' })).status === 404, 'unknown backup: 404');
  assert((await api({}, 'https://evil.example')).status === 403, 'cross-origin download refused (CSRF)');
  assert((await fetch(B + '/api/admin/backups/download')).status !== 200, 'no download by plain link (GET)');
  const pub = await fetch(B + '/media/backups/d1/' + (await (await fetch(B + '/api/admin/backups')).json()).snapshots[0].name);
  assert(pub.status === 404, 'backups are never reachable through the public media route');

  // Storage card counts backups in space used, still "en ordre"
  const storage = page.locator('section', { has: page.getByRole('heading', { name: 'Photos et stockage' }) });
  await storage.getByText('Tout est en ordre').waitFor();
  assert(true, 'storage check still in order with backups present');

  // Mobile
  const m = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  await m.goto(B + '/admin');
  const mc = m.locator('section', { has: m.getByRole('heading', { name: 'Sauvegardes' }) });
  await mc.getByText('Sauvegarde automatique chaque dimanche').waitFor();
  await mc.scrollIntoViewIfNeeded();
  await mc.screenshot({ path: SHOTS + '03-mobile-sauvegardes.png' });
  assert((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'no horizontal overflow on a phone');

  assert(errors.length === 0, 'no console errors ' + JSON.stringify(errors));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
