/** E2E: media. Run with `npm run test:e2e` (docs/TESTING.md). */
const { B, IN, TMP, shots, FAKE_TURNSTILE, sharp: loadSharp, root, LOCAL } = require('./env.cjs');
const SHOTS = shots('media');
const sharp = loadSharp();
// Phase 10 E2E: draft photos stay private, publish/unpublish move the public
// copies, admin previews come from the private bucket, storage check & repair.
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('• ok', m); };
const status = async (u) => (await fetch(B + u)).status;
const pub = (k) => status('/media/' + k);
const adm = (k) => status('/api/admin/media/' + k);
const hydrated = (pg) => pg.waitForFunction(() => ![...document.querySelectorAll('astro-island')].some((i) => i.hasAttribute('ssr')));
const wr = (args) => execSync(`npx wrangler ${args}`, { cwd: root, stdio: 'pipe' }).toString();

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  const api = async (m, u, body) => page.evaluate(async ([m, u, body]) => {
    const r = await fetch(u, { method: m, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json() };
  }, [m, u, body]);

  // Storage clean at start
  await page.goto(B + '/admin');
  const card = page.locator('section', { has: page.getByRole('heading', { name: 'Photos et stockage' }) });
  await card.getByText('Tout est en ordre').waitFor();
  assert(/13 photos de réalisations · [\d,]+ Mo utilisés sur les 10 Go gratuits/.test(await card.innerText()), 'dashboard shows photos and space used: ' + (await card.innerText()).split('\n')[1]);
  await card.screenshot({ path: SHOTS + '01-stockage-ok.png' });

  // Create a draft project with 2 photos
  await page.goto(B + '/admin/projects/new');
  await hydrated(page);
  await page.fill('#titleFr', 'Test stockage privé');
  await page.fill('#city', 'Rabat');
  await page.getByRole('button', { name: 'Créer le projet' }).click();
  await page.waitForURL(/\/admin\/projects\/\d+$/);
  const id = page.url().match(/(\d+)$/)[1];
  await hydrated(page);
  await page.locator('input[type=file]').setInputFiles([IN + 'IMG_4512.jpg', IN + 'chantier-bouznika.png']);
  await page.getByText('2 photos ajoutées').waitFor({ timeout: 60000 });
  let { json: { project } } = await api('GET', `/api/admin/projects/${id}`);
  const keys = project.images.flatMap((i) => [i.key, i.key.replace(/\.webp$/, '-800.webp')]);
  assert(keys.length === 4, '2 photos (4 files) stored');
  for (const k of keys) {
    assert((await pub(k)) === 404, 'draft photo NOT public: ' + k.split('/').pop());
    assert((await adm(k)) === 200, 'draft photo visible to the admin (private copy)');
  }
  await page.waitForFunction(() => [...document.querySelectorAll('#photos img')].length >= 2 && [...document.querySelectorAll('#photos img')].every((i) => i.complete && i.naturalWidth > 0));
  const srcs = await page.locator('#photos img').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
  assert(srcs.every((s) => s.startsWith('/api/admin/media/projects/')), 'admin thumbnails load from the private route');
  await page.locator('#photos').screenshot({ path: SHOTS + '02-brouillon-apercu-prive.png' });

  // Draft listed with its cover in the admin list
  await page.goto(B + '/admin/projects');
  const li = page.locator('main ul > li', { hasText: 'Test stockage privé' });
  await li.locator('img').evaluate((i) => i.decode());
  assert((await li.locator('img').evaluate((i) => i.naturalWidth)) > 0, 'draft cover shown in the admin list');

  // Publish -> copies appear on the public bucket and the page shows them
  ({ json: { project } } = await api('GET', `/api/admin/projects/${id}`));
  let r = await api('POST', `/api/admin/projects/${id}/status`, { status: 'published' });
  assert(r.status === 200, 'published');
  for (const k of keys) assert((await pub(k)) === 200, 'published photo public: ' + k.split('/').pop());
  const p2 = await ctx.newPage();
  await p2.goto(`${B}/fr/realisations/${project.slug}`);
  await p2.waitForFunction(() => [...document.querySelectorAll('main img')].some((i) => i.complete && i.naturalWidth > 0));
  assert(true, 'public project page shows its photos');
  const cache = (await fetch(B + '/media/' + keys[0])).headers.get('cache-control');
  console.log('   public cache-control (local media route):', cache);

  // Photo added while published goes online at once
  await page.goto(`${B}/admin/projects/${id}`);
  await hydrated(page);
  await page.locator('input[type=file]').setInputFiles([IN + 'salle.webp']);
  await page.getByText('Photo ajoutée.', { exact: true }).waitFor({ timeout: 60000 });
  ({ json: { project } } = await api('GET', `/api/admin/projects/${id}`));
  const third = project.images[2].key;
  assert((await pub(third)) === 200, 'photo added to a published project is public at once');

  // Unpublish -> public copies removed, private kept
  await page.goto(B + '/admin/projects');
  await hydrated(page);
  await page.getByRole('button', { name: 'Dépublier : Test stockage privé', exact: true }).click();
  await page.getByText('n’est plus visible').waitFor();
  const all = project.images.flatMap((i) => [i.key, i.key.replace(/\.webp$/, '-800.webp')]);
  for (const k of all) assert((await pub(k)) === 404 && (await adm(k)) === 200, 'unpublished: removed from public, kept privately: ' + k.split('/').pop());

  // Leak simulation: copy a draft photo into the public bucket by hand
  const tmp = TMP + 'leak.webp';
  wr(`r2 object get ohproclim-private/${third} ${LOCAL} --file ${tmp}`);
  wr(`r2 object put ohproclim-media/${third} ${LOCAL} --file ${tmp} --content-type image/webp`);
  assert((await pub(third)) === 200, 'simulated leak: draft photo made public by hand');
  await page.goto(B + '/admin');
  await hydrated(page);
  await card.getByText('À corriger').waitFor();
  assert(await card.getByText('1 fichier public qui ne devrait pas l’être', { exact: false }).first().isVisible(), 'storage check finds the leaked draft photo');
  await card.screenshot({ path: SHOTS + '03-stockage-a-corriger.png' });
  await card.getByRole('button', { name: 'Réparer' }).click();
  await page.getByRole('dialog').getByText('il sera retiré du site', { exact: false }).waitFor();
  await page.getByRole('dialog').screenshot({ path: SHOTS + '04-confirmation-reparation.png' });
  await page.getByRole('dialog').getByRole('button', { name: 'Réparer' }).click();
  await card.getByText('Stockage réparé : tout est en ordre.').waitFor();
  assert((await pub(third)) === 404 && (await adm(third)) === 200, 'repair removed the public copy, private copy intact');
  await card.screenshot({ path: SHOTS + '05-stockage-repare.png' });
  const log = page.locator('section', { has: page.getByRole('heading', { name: 'Dernières modifications' }) });
  await page.reload();
  await log.getByText('Stockage des photos vérifié et réparé').first().waitFor();
  assert(true, 'repair recorded in the admin log');

  // Mobile
  const m = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  await m.goto(B + '/admin');
  const mc = m.locator('section', { has: m.getByRole('heading', { name: 'Photos et stockage' }) });
  await mc.getByText('Tout est en ordre').waitFor();
  await mc.scrollIntoViewIfNeeded();
  await mc.screenshot({ path: SHOTS + '06-mobile-stockage.png' });
  assert((await m.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, 'no horizontal overflow on a phone');

  // Delete the project -> every copy gone
  r = await api('DELETE', `/api/admin/projects/${id}`);
  assert(r.status === 200, 'project deleted');
  for (const k of all) assert((await pub(k)) === 404 && (await adm(k)) === 404, 'deleted everywhere: ' + k.split('/').pop());

  // Admin media route: only project photos, nothing else
  assert((await status('/api/admin/media/quotes/2026/12/x.webp')) === 404, 'admin media route refuses quote photos (own route)');
  assert((await status('/api/admin/media/projects/../quotes/x.webp')) === 404, 'admin media route refuses path tricks');

  assert(errors.length === 0, 'no console errors ' + JSON.stringify(errors));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
