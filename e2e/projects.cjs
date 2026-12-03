/** E2E: projects. Run with `npm run test:e2e` (docs/TESTING.md). */
const { B, IN, TMP, shots, FAKE_TURNSTILE, sharp: loadSharp, root, LOCAL } = require('./env.cjs');
const SHOTS = shots('projects');
const sharp = loadSharp();
const { chromium } = require('playwright');
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok', m); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, locale: 'fr-FR' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(B + '/admin/projects');
  await page.screenshot({ path: SHOTS + '01-liste.png' });
  const before = await page.locator('main ul > li').count();
  log('projects listed', before);

  // --- create
  await page.getByRole('link', { name: 'Ajouter un projet' }).click();
  await page.waitForURL('**/admin/projects/new');
  await page.getByRole('button', { name: 'Créer le projet' }).click();
  await page.getByText('Certains champs sont à corriger').waitFor();
  assert(await page.locator('#titleFr[aria-invalid="true"]').count() === 1, 'client-side validation flags the French title');
  await page.screenshot({ path: SHOTS + '02-validation.png' });
  await page.fill('#titleFr', 'Climatisation gainable d’une villa');
  await page.fill('#summaryFr', 'Installation d’un système gainable pour une villa : étude, pose des gaines et mise en service.');
  await page.fill('#titleAr', 'تكييف مركزي بالقنوات لفيلا');
  await page.fill('#summaryAr', 'تركيب نظام تكييف بالقنوات لفيلا: دراسة، تركيب القنوات وتشغيل النظام.');
  await page.fill('#titleEn', 'Ducted air conditioning for a villa');
  await page.fill('#city', 'Casablanca');
  await page.fill('#cityAr', 'الدار البيضاء');
  await page.selectOption('#serviceId', { label: 'Climatisation résidentielle' });
  await page.selectOption('#year', '2025');
  await page.selectOption('#month', '6');
  await page.screenshot({ path: SHOTS + '03-nouveau.png', fullPage: true });
  await page.getByRole('button', { name: 'Créer le projet' }).click();
  await page.waitForURL(/\/admin\/projects\/\d+$/);
  const id = page.url().match(/(\d+)$/)[1];
  await page.getByText('Projet créé').waitFor();
  assert(await page.getByRole('button', { name: 'Publier sur le site' }).isDisabled(), 'publish disabled without photos');

  // --- upload: bad files first
  await page.locator('input[type=file]').setInputFiles([IN + 'notes.txt', IN + 'petite.jpg']);
  await page.getByText('Format non accepté').waitFor();
  await page.getByText('Photo trop petite').waitFor({ timeout: 15000 });
  log('bad files rejected with clear messages');
  await page.screenshot({ path: SHOTS + '04-erreurs-photos.png', fullPage: true });
  const closeBtn = page.getByRole('button', { name: 'Fermer', exact: true });
  while (await closeBtn.count()) await closeBtn.first().click();

  // --- upload: real photos, check progress UI
  const progressSeen = page.locator('[role=progressbar]').first().waitFor({ timeout: 10000 }).then(() => true, () => false);
  await page.locator('input[type=file]').setInputFiles([IN + 'IMG_4512.jpg', IN + 'chantier-bouznika.png', IN + 'salle.webp']);
  assert(await progressSeen, 'progress bar shown during upload');
  await page.waitForFunction(() => document.querySelectorAll('#photos ul:last-of-type > li img').length >= 3 && !document.querySelector('[role=progressbar]'), null, { timeout: 60000 });
  await page.getByText('3 photos ajoutées').waitFor();
  await page.screenshot({ path: SHOTS + '05-photos.png', fullPage: true });

  const api = async (m, u, body) => page.evaluate(async ([m, u, body]) => {
    const r = await fetch(u, { method: m, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json() };
  }, [m, u, body]);
  let { json: { project } } = await api('GET', `/api/admin/projects/${id}`);
  assert(project.images.length === 3, '3 images stored');
  const [first, second, third] = project.images;
  assert(first.mime === 'image/webp' && first.width === 1200 && first.height === 1600, `iPhone photo rotated by EXIF and resized to 1200x1600 WebP (${first.width}x${first.height}, ${first.bytes} B)`);
  assert(second.width === 1600 && second.height === 1200, 'PNG resized to 1600x1200');
  assert(project.coverImageId === first.id, 'first photo is the cover');
  assert(/^projects\/climatisation-gainable-d-une-villa-casablanca\/climatisation-gainable-d-une-villa-casablanca-01-[a-z0-9]{6}\.webp$/.test(first.key), 'descriptive key ' + first.key);
  for (const img of project.images) {
    for (const k of [img.key, img.key.replace(/\.webp$/, '-800.webp')]) {
      const r = await fetch(`${B}/api/admin/media/${k}`);
      const buf = Buffer.from(await r.arrayBuffer());
      const meta = await sharp(buf).metadata();
      if (r.status !== 200 || meta.format !== 'webp' || meta.exif || (k.endsWith('-800.webp') ? meta.width > 800 : Math.max(meta.width, meta.height) > 1600)) throw new Error('bad stored object ' + k + JSON.stringify({ s: r.status, f: meta.format, exif: !!meta.exif, w: meta.width }));
    }
  }
  log('ok all 6 R2 objects are WebP, within size, no EXIF/GPS. sizes:', project.images.map((i) => Math.round(i.bytes / 1024) + ' KB').join(', '));

  // --- cover + order
  await page.getByRole('button', { name: 'Choisir la photo 3 comme photo principale' }).click();
  await page.getByText('Photo principale modifiée').waitFor();
  await page.getByRole('button', { name: 'Placer la photo 3 plus tôt' }).click();
  await page.waitForTimeout(500);
  ({ json: { project } } = await api('GET', `/api/admin/projects/${id}`));
  assert(project.coverImageId === third.id && project.images[1].id === third.id, 'cover changed and order saved');

  // --- edit + unsaved warning
  await page.fill('#titleEn', 'Ducted air conditioning, villa');
  await page.getByText('Modifications non enregistrées').waitFor();
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.getByText('Modifications enregistrées').waitFor();

  // --- public site BEFORE publishing
  const slug = project.slug;
  let r = await fetch(`${B}/fr/realisations/${slug}`);
  assert(r.status === 404, 'draft is not public (404)');

  await page.getByRole('button', { name: 'Publier sur le site' }).click();
  await page.getByText('Projet publié').waitFor();
  await page.screenshot({ path: SHOTS + '06-publie.png', fullPage: true });

  // --- public site AFTER publishing (no rebuild)
  for (const [u, txt] of [[`/fr/realisations/${slug}`, 'Climatisation gainable'], [`/ar/projects/${slug}`, 'تكييف مركزي'], [`/en/projects/${slug}`, 'Ducted air conditioning, villa'], ['/fr/realisations', 'Climatisation gainable'], ['/fr/', 'Climatisation gainable']]) {
    r = await fetch(B + u); const html = await r.text();
    assert(r.status === 200 && html.includes(txt), `public ${u} shows the project`);
  }
  const pub = await ctx.newPage();
  await pub.goto(`${B}/fr/realisations/${slug}`);
  await pub.screenshot({ path: SHOTS + '07-public-fr.png' });
  const firstImg = await pub.locator('main ul img').first().getAttribute('src');
  assert(firstImg.includes(third.key.split('/').pop().replace('.webp', '')), 'cover photo is first in the public gallery');
  await pub.goto(`${B}/ar/projects/${slug}`);
  await pub.screenshot({ path: SHOTS + '08-public-ar.png' });
  await pub.goto(`${B}/fr/realisations`);
  await pub.screenshot({ path: SHOTS + '09-public-liste.png' });

  // --- delete one photo with confirmation
  await page.getByRole('button', { name: 'Supprimer la photo 3' }).click();
  await page.getByRole('dialog').waitFor();
  await page.screenshot({ path: SHOTS + '10-confirmation.png' });
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer la photo', exact: true }).click();
  await page.getByText('Photo supprimée').waitFor();
  const gone = project.images[2];
  r = await fetch(`${B}/api/admin/media/${gone.key}`);
  assert(r.status === 404, 'deleted photo removed from R2');

  // --- list page + unpublish from list
  await page.goto(B + '/admin/projects');
  await page.screenshot({ path: SHOTS + '11-liste-apres.png' });
  await page.getByRole('button', { name: 'Dépublier : Climatisation gainable d’une villa', exact: true }).click();
  await page.getByText('n’est plus visible').waitFor();
  r = await fetch(`${B}/fr/realisations/${slug}`);
  assert(r.status === 404, 'unpublished project disappears from the public site');

  // --- mobile view
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'fr-FR', isMobile: true, hasTouch: true });
  const mp = await m.newPage();
  mp.on('console', (x) => x.type() === 'error' && errors.push('mobile: ' + x.text()));
  await mp.goto(B + '/admin/projects');
  await mp.screenshot({ path: SHOTS + '12-mobile-liste.png' });
  await mp.goto(`${B}/admin/projects/${id}`);
  await mp.screenshot({ path: SHOTS + '13-mobile-projet.png' });
  await mp.locator('#photos').scrollIntoViewIfNeeded();
  await mp.screenshot({ path: SHOTS + '14-mobile-photos.png' });

  // --- delete the whole project
  await page.goto(`${B}/admin/projects/${id}`);
  await page.getByRole('button', { name: 'Supprimer le projet' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer définitivement' }).click();
  await page.waitForURL('**/admin/projects?deleted=1');
  await page.getByText('Le projet a été supprimé').waitFor();
  for (const img of project.images) {
    r = await fetch(`${B}/api/admin/media/${img.key}`);
    if (r.status !== 404) throw new Error('R2 object left: ' + img.key);
  }
  assert(await page.locator('main ul > li').count() === before, 'project and all its R2 photos deleted');

  // console errors: 404s for deliberately-checked deleted media are fetched from Node, not the page
  assert(errors.length === 0, 'no browser console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
