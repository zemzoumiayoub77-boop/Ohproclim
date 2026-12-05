/**
 * E2E: admin app (PWA) and Web Push. Run with `npm run test:e2e -- push`.
 *
 * What is real here: the Worker, the database, the admin pages, the service
 * worker, the RFC 8291 encryption and VAPID signature, the quote and review
 * forms. What is simulated: the browser's push service (Google/Apple/Mozilla
 * servers cannot be reached from the test machine). A local fake push service
 * receives exactly what production would send to Google/Apple, and this test
 * DECRYPTS it with the device keys, like a phone would. The browser's
 * PushManager.subscribe() is replaced so that it points to that fake service.
 * The service worker's push/click handlers are unit-tested in
 * tests/admin-sw.test.ts (headless Chromium cannot show notifications).
 *
 * Not covered (needs a physical device): delivery by the real push services
 * and the system notification banner. See docs/PWA_ARCHITECTURE.md.
 */
const http = require('node:http');
const { B, shots, FAKE_TURNSTILE, sharp: loadSharp, root, LOCAL } = require('./env.cjs');
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const SHOTS = shots('push');
const sharp = loadSharp();
const PORT = Number(process.env.E2E_PUSH_PORT || 8797);
const PUSH = `http://localhost:${PORT}`;
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); console.log('• ok', m); };
const sql = (q) => execSync(`npx wrangler d1 execute DB ${LOCAL} --command "${q}"`, { cwd: root, stdio: 'pipe' }).toString();
const hydrated = (pg) => pg.waitForFunction(() => ![...document.querySelectorAll('astro-island')].some((i) => i.hasAttribute('ssr')));
const subtle = globalThis.crypto.subtle;

// ------------------------------------------------------------ fake push service
const received = [];
const answer = {}; // path -> status
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    received.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) });
    res.writeHead(answer[req.url] ?? 201);
    res.end();
  });
});
const waitPush = async (n, ms = 15000) => {
  const t = Date.now();
  while (received.length < n) {
    if (Date.now() - t > ms) throw new Error(`expected ${n} push message(s), got ${received.length}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  return received[n - 1];
};

/** What the phone does: RFC 8291 decryption with the device private key. */
async function decrypt(body, uaPrivateJwk, uaPublicB64, authB64) {
  const b = new Uint8Array(body);
  const salt = b.slice(0, 16);
  const idlen = b[20];
  const asPublic = b.slice(21, 21 + idlen);
  const ct = b.slice(21 + idlen);
  const uaPublic = Buffer.from(uaPublicB64, 'base64url');
  const auth = Buffer.from(authB64, 'base64url');
  const priv = await subtle.importKey('jwk', uaPrivateJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const pub = await subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
  const hk = async (s, ikm, info, n) => new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const te = new TextEncoder();
  const ikm = await hk(auth, secret, new Uint8Array([...te.encode('WebPush: info\0'), ...uaPublic, ...asPublic]), 32);
  const cek = await hk(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hk(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
  if (plain[plain.length - 1] !== 2) throw new Error('bad padding delimiter');
  return JSON.parse(new TextDecoder().decode(plain.slice(0, -1)));
}

/**
 * Replaces PushManager.subscribe/getSubscription by a subscription whose
 * endpoint is the local fake push service; the device keys are real P-256
 * keys made in the page (kept in localStorage so the test can decrypt).
 */
const FAKE_PUSH_MANAGER = (origin) => `(() => {
  const KEY = '__fakePushSub';
  // Permission prompt stand-in (headless Chromium answers "denied" to real
  // prompts): counts how many times the page asked, and "accepts".
  if (window.Notification) {
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => localStorage.getItem('__perm') || 'default' });
    Notification.requestPermission = async () => {
      localStorage.setItem('__permAsked', String(Number(localStorage.getItem('__permAsked') || 0) + 1));
      localStorage.setItem('__perm', 'granted');
      return 'granted';
    };
  }
  const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  const make = (s) => ({
    endpoint: s.endpoint,
    expirationTime: null,
    options: { userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(s.appKey.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.appKey.length + 3) % 4)), (c) => c.charCodeAt(0)).buffer },
    getKey: () => null,
    toJSON: () => ({ endpoint: s.endpoint, expirationTime: null, keys: s.keys }),
    unsubscribe: async () => { localStorage.removeItem(KEY); return true; },
  });
  PushManager.prototype.getSubscription = async function () {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return s ? make(s) : null;
  };
  PushManager.prototype.subscribe = async function (opts) {
    if (Notification.permission !== 'granted') throw new DOMException('permission denied', 'NotAllowedError');
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const s = {
      endpoint: '${origin}/push/' + crypto.randomUUID(),
      appKey: b64u(opts.applicationServerKey),
      keys: { p256dh: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) },
      priv: await crypto.subtle.exportKey('jwk', pair.privateKey),
    };
    localStorage.setItem(KEY, JSON.stringify(s));
    return make(s);
  };
})();`;

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  sql('DELETE FROM rate_limits');
  sql('DELETE FROM push_subscriptions');
  sql('DELETE FROM admin_notifications');
  const browser = await chromium.launch();
  const errors = [];
  const watch = (pg) => {
    pg.on('console', (m) => m.type() === 'error' && !/status of 4\d\d/.test(m.text()) && errors.push(m.text()));
    pg.on('pageerror', (e) => errors.push(String(e)));
  };

  // ---------------------------------------------------------------- PWA files
  const mres = await fetch(B + '/pwa/admin.webmanifest');
  const m = await mres.json();
  assert(m.name === 'O&H PRO CLIM Admin' && m.short_name === 'O&H Admin' && m.display === 'standalone', 'manifest: names and standalone display');
  assert(m.scope === '/admin' && m.start_url.startsWith('/admin') && m.id === '/admin', 'manifest: start_url and scope are the admin');
  assert(m.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512') && m.icons.some((i) => i.purpose === 'any' && i.sizes === '192x192'), 'manifest: any + maskable icons');
  for (const i of m.icons) {
    const r = await fetch(B + i.src);
    const meta = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
    assert(r.status === 200 && `${meta.width}x${meta.height}` === i.sizes && meta.format === 'png', `icon ${i.src} is a ${i.sizes} PNG`);
  }
  const sw = await fetch(B + '/pwa/admin-sw.js');
  assert(sw.status === 200 && /javascript/.test(sw.headers.get('content-type')), 'service worker file served as JavaScript');
  assert(sw.headers.get('service-worker-allowed') === '/admin', 'Service-Worker-Allowed: /admin (worker file outside the protected area, scope limited to /admin)');
  const swText = await sw.text();
  assert(!/api\/admin[^']*'\s*\)\s*\.then\(.*cache\.put|cache\.put/.test(swText), 'service worker never writes responses to the cache (no cache.put)');
  const adminCsp = (await fetch(B + '/admin')).headers.get('content-security-policy');
  const publicCsp = (await fetch(B + '/fr/')).headers.get('content-security-policy');
  assert(adminCsp.includes("worker-src 'self'") && publicCsp.includes("worker-src 'none'"), "CSP: service workers allowed in the admin only (worker-src 'self'), still forbidden on the public site");

  // ---------------------------------------------------------------- server-side validation
  const post = (u, body) => fetch(B + u, { method: 'POST', headers: { 'content-type': 'application/json', origin: B }, body: JSON.stringify(body) });
  const badEp = await post('/api/admin/push/devices', { endpoint: 'https://evil.example/push', keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) } });
  assert(badEp.status === 400, 'a subscription to an unknown push server is refused (400)');
  const badKeys = await post('/api/admin/push/devices', { endpoint: PUSH + '/push/x', keys: { p256dh: 'x', auth: 'y' } });
  assert(badKeys.status === 400, 'invalid device keys refused (400)');
  const cfg = await (await fetch(B + '/api/admin/push/config')).json();
  assert(cfg.configured === true && /^B[A-Za-z0-9_-]{86}$/.test(cfg.publicKey), 'server exposes only the PUBLIC VAPID key');

  // ---------------------------------------------------------------- service worker + offline
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  await ctx.grantPermissions(['notifications'], { origin: B });
  await ctx.addInitScript(FAKE_PUSH_MANAGER(PUSH));
  await ctx.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_TURNSTILE }));
  const page = await ctx.newPage();
  watch(page);
  await page.goto(B + '/admin');
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  assert(scope === B + '/admin', 'service worker registered with scope /admin only: ' + scope);
  await page.goto(B + '/admin/quotes');
  await page.evaluate(() => fetch('/api/admin/notifications').then((r) => r.json()));
  const cached = await page.evaluate(async () => {
    const out = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
    return out.sort();
  });
  assert(JSON.stringify(cached) === JSON.stringify(['/pwa/badge-96.png', '/pwa/icon-192.png', '/pwa/offline']), 'cache holds only the offline page and icons (no admin page, no API answer): ' + cached.join(', '));
  const pub = await ctx.newPage();
  await pub.goto(B + '/fr/');
  assert((await pub.evaluate(() => navigator.serviceWorker.controller)) === null, 'public website pages are not controlled by the admin service worker');
  await pub.close();
  // Offline. Separate context WITHOUT request routes: Playwright bypasses
  // service workers in contexts that intercept requests.
  const off = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const offPage = await off.newPage();
  watch(offPage);
  await offPage.goto(B + '/admin/quotes');
  await offPage.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });
  await off.setOffline(true);
  await offPage.goto(B + '/admin/quotes').catch(() => {});
  await offPage.getByRole('heading', { name: 'Pas de connexion Internet' }).waitFor({ timeout: 5000 });
  assert(!(await offPage.content()).includes('Demandes de devis'), 'offline: the admin shows the offline page, no stale customer data');
  await offPage.screenshot({ path: SHOTS + '01-hors-connexion.png' });
  await off.setOffline(false);
  // The offline page reloads by itself when the connection comes back.
  await offPage.getByRole('heading', { name: 'Demandes de devis', level: 1 }).waitFor({ timeout: 10000 });
  assert(true, 'back online: the real page comes back by itself');
  await off.close();

  // ---------------------------------------------------------------- enable on this device
  await page.goto(B + '/admin/notifications');
  await hydrated(page);
  const state = () => page.locator('[data-push-state]').getAttribute('data-push-state');
  await page.waitForFunction(() => document.querySelector('[data-push-state]')?.getAttribute('data-push-state') !== 'loading');
  const first = await state();
  assert(first === 'off', 'notifications off at first; no permission asked on page load (state: ' + first + ')');
  await page.screenshot({ path: SHOTS + '02-notifications-desactivees.png', fullPage: true });
  assert((await page.evaluate(() => localStorage.getItem('__permAsked'))) === null, 'permission not requested when the page opens');
  await page.getByRole('button', { name: 'Activer les notifications' }).click();
  await page.waitForFunction(() => document.querySelector('[data-push-state]')?.getAttribute('data-push-state') === 'on');
  await page.getByTestId('device-list').getByText('Cet appareil').waitFor();
  assert((await page.evaluate(() => localStorage.getItem('__permAsked'))) === '1', 'permission requested once, on the click');
  assert(true, 'clicking "Activer" registers this device (listed as "Cet appareil")');
  const dev = await page.evaluate(() => JSON.parse(localStorage.getItem('__fakePushSub')));
  const subRow = sql('SELECT COUNT(*) AS n FROM push_subscriptions WHERE is_active = 1');
  assert(/"n": 1/.test(subRow), 'one active subscription stored in D1');

  // test notification
  await page.getByRole('button', { name: 'Envoyer une notification de test' }).click();
  const t = await waitPush(1);
  assert(t.path === new URL(dev.endpoint).pathname, 'test push sent to this device endpoint');
  assert(t.headers['content-encoding'] === 'aes128gcm' && /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=B[\w-]{86}$/.test(t.headers.authorization) && t.headers.ttl === '172800', 'push request: aes128gcm, VAPID JWT, TTL');
  const tp = await decrypt(t.body, dev.priv, dev.keys.p256dh, dev.keys.auth);
  assert(tp.title === 'Notification de test' && tp.url === '/admin/notifications', 'device decrypts the test notification: ' + JSON.stringify(tp));
  await page.getByText('Notification de test acceptée', { exact: false }).waitFor();
  assert(true, 'UI reports the push service accepted it (worded honestly)');
  await page.screenshot({ path: SHOTS + '03-notifications-activees.png', fullPage: true });

  // ---------------------------------------------------------------- real events
  const form = await ctx.newPage();
  watch(form);
  await form.goto(B + '/fr/contact#quote-form');
  await form.waitForFunction(() => document.querySelector('#quote-form [data-turnstile]')?.textContent?.includes('simulation'));
  await form.fill('#q-fullName', 'Karim Bennani');
  await form.fill('#q-phone', '06 70 11 22 33');
  await form.fill('#q-city', 'Salé');
  await form.selectOption('#q-service', 'installation-climatisation');
  await form.fill('#q-description', 'Climatisation pour un bureau de 40 m² au rez-de-chaussée, test des notifications.');
  await form.waitForTimeout(800); // the Turnstile stand-in answers after 300 ms
  await form.getByRole('button', { name: 'Envoyer ma demande' }).click();
  await form.getByText('Demande envoyée, merci !').waitFor({ timeout: 15000 });
  const quoteId = Number(/n° (\d+)/.exec(await form.locator('[data-success-text]').innerText())[1]);
  const q = await waitPush(2);
  const qp = await decrypt(q.body, dev.priv, dev.keys.p256dh, dev.keys.auth);
  assert(qp.title === 'Nouvelle demande de devis' && qp.body === 'Vous avez reçu une nouvelle demande de devis sur le site O&H PRO CLIM.', 'new quote → push with the fixed French text');
  assert(qp.url === `/admin/quotes#devis-${quoteId}`, 'push opens the quote in the admin: ' + qp.url);
  assert(!/Karim|Bennani|0670|670 ?11|Salé|bureau/.test(JSON.stringify(qp)), 'no customer data in the push payload');

  await form.goto(B + '/fr/avis#review-form');
  await form.waitForFunction(() => document.querySelector('[data-turnstile]')?.textContent?.includes('simulation'));
  await form.fill('#rv-name', 'Nadia T.');
  await form.fill('#rv-city', 'Rabat');
  await form.locator('[data-star="5"]').click();
  await form.fill('#rv-body', 'Entretien de deux climatiseurs, équipe ponctuelle et soigneuse. Test notifications.');
  await form.waitForTimeout(800); // the Turnstile stand-in answers after 300 ms
  form.on('response', async (r) => r.url().endsWith('/api/reviews') && console.log('   /api/reviews', r.status(), (await r.text().catch(() => '')).slice(0, 200)));
  await form.getByRole('button', { name: 'Publier mon avis' }).click();
  await form.waitForURL(/merci=\d+/);
  const r = await waitPush(3);
  const rp = await decrypt(r.body, dev.priv, dev.keys.p256dh, dev.keys.auth);
  assert(rp.title === 'Nouvel avis client' && rp.body === 'Un nouveau client vient de publier un avis sur votre site.' && /^\/admin\/reviews#avis-\d+$/.test(rp.url), 'new review → push with the fixed French text');
  await form.close();

  // The service worker's push / notificationclick handlers are tested in
  // tests/admin-sw.test.ts (headless Chromium cannot display notifications).

  // ---------------------------------------------------------------- notification centre
  await page.goto(B + '/admin/notifications');
  await hydrated(page);
  await page.getByTestId('unread-count').getByText('2 non lues').waitFor();
  assert((await page.locator('[data-unread-badge]:visible [data-unread-number]').first().innerText()) === '2', 'unread badge shows 2 in the menu');
  assert((await page.locator('[data-notification]').count()) === 2, 'both events in the history (the test push is not stored)');
  assert(await page.getByText('Envoyée sur votre appareil').first().isVisible(), 'history shows the real push result');
  await page.screenshot({ path: SHOTS + '04-centre-de-notifications.png', fullPage: true });
  await page.locator('[data-notification][data-read="0"]').filter({ hasText: 'Nouvel avis client' }).getByRole('button', { name: 'Marquer comme lue' }).click();
  await page.getByTestId('unread-count').getByText('1 non lue').waitFor();
  assert(true, 'mark one as read');
  await page.getByRole('button', { name: 'Nouvelle demande de devis' }).click();
  await page.waitForURL(new RegExp(`/admin/quotes#devis-${quoteId}$`));
  await page.locator(`#devis-${quoteId}[data-highlight]`).waitFor();
  assert(true, 'opening a notification goes to the quote, highlighted, and marks it read');
  assert(/"n": 0/.test(sql('SELECT COUNT(*) AS n FROM admin_notifications WHERE read_at IS NULL')), 'no unread notification left in D1');

  // ---------------------------------------------------------------- dashboard + phone layout
  await page.goto(B + '/admin');
  assert((await page.getByTestId('device-count').innerText()).includes('1 appareil reçoit'), 'dashboard shows how many devices receive alerts');

  // ---------------------------------------------------------------- expired device (410) is removed
  answer[new URL(dev.endpoint).pathname] = 410;
  await page.goto(B + '/admin/notifications');
  await hydrated(page);
  await page.waitForFunction(() => document.querySelector('[data-push-state]')?.getAttribute('data-push-state') === 'on');
  await page.getByRole('button', { name: 'Envoyer une notification de test' }).click();
  await page.getByText('ne reconnaît plus cet appareil', { exact: false }).waitFor();
  await page.waitForFunction(() => document.querySelector('[data-push-state]')?.getAttribute('data-push-state') === 'off');
  assert(true, 'push service answered 410: the device is deactivated and the UI says so');
  assert(/"n": 0/.test(sql('SELECT COUNT(*) AS n FROM push_subscriptions WHERE is_active = 1')), 'expired subscription no longer active in D1');
  delete answer[new URL(dev.endpoint).pathname];

  // re-enable, then disable
  await page.evaluate(() => localStorage.removeItem('__fakePushSub'));
  await page.getByRole('button', { name: 'Activer les notifications' }).click();
  await page.waitForFunction(() => document.querySelector('[data-push-state]')?.getAttribute('data-push-state') === 'on');
  assert(/"n": 1/.test(sql('SELECT COUNT(*) AS n FROM push_subscriptions WHERE is_active = 1')), 're-enabled: one active device again');
  await page.getByRole('button', { name: 'Désactiver sur cet appareil' }).click();
  await page.getByText('Notifications désactivées sur cet appareil', { exact: false }).waitFor();
  assert((await state()) === 'off' && /"n": 0/.test(sql('SELECT COUNT(*) AS n FROM push_subscriptions WHERE is_active = 1')) && (await page.evaluate(() => localStorage.getItem('__fakePushSub'))) === null, 'disabled: the device is removed on the server and in the browser');

  // ---------------------------------------------------------------- denied permission
  const denied = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await denied.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'denied' });
    Notification.requestPermission = async () => 'denied';
  });
  const dp = await denied.newPage();
  watch(dp);
  await dp.goto(B + '/admin/notifications');
  await hydrated(dp);
  await dp.waitForFunction(() => document.querySelector('[data-push-state]')?.getAttribute('data-push-state') === 'denied');
  assert(await dp.getByText('Le site ne peut pas vous redemander l’autorisation', { exact: false }).isVisible(), 'blocked permission: explains how to allow it again, no broken button');
  await denied.close();

  // ---------------------------------------------------------------- install page
  await page.goto(B + '/admin/app');
  await hydrated(page);
  assert((await page.locator('[data-install-state]').getAttribute('data-install-state')) === 'manual', 'no install offer from this browser: instructions shown');
  assert((await page.locator('[data-platform]').count()) === 3, 'Android, iPhone and computer instructions');
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt');
    e.prompt = async () => {};
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await page.getByRole('button', { name: 'Installer l’application' }).waitFor();
  assert(true, '"Installer l’application" button appears when the browser offers installation');
  await page.screenshot({ path: SHOTS + '05-installer-ordinateur.png', fullPage: true });
  await page.getByRole('button', { name: 'Installer l’application' }).click();
  await page.getByText('Installation lancée', { exact: false }).waitFor();

  // iPhone (Safari tab: no PushManager outside the installed app)
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  await phone.addInitScript(() => {
    delete window.PushManager;
  });
  const pp = await phone.newPage();
  watch(pp);
  await pp.goto(B + '/admin/notifications');
  await hydrated(pp);
  await pp.waitForFunction(() => document.querySelector('[data-push-state]')?.getAttribute('data-push-state') === 'ios-install');
  assert(true, 'iPhone Safari tab: asks to install the app first (iOS 16.4+ rule)');
  await pp.screenshot({ path: SHOTS + '06-iphone-notifications.png' });
  await pp.goto(B + '/admin/app');
  await hydrated(pp);
  assert((await pp.locator('[data-platform]').first().getAttribute('data-platform')) === 'ios', 'iPhone instructions shown first on an iPhone');
  await pp.screenshot({ path: SHOTS + '07-iphone-installer.png', fullPage: true });
  await pp.goto(B + '/admin');
  assert(await pp.getByRole('navigation', { name: 'Raccourcis' }).isVisible(), 'phone: bottom tab bar');
  await pp.screenshot({ path: SHOTS + '08-iphone-tableau-de-bord.png' });
  await pp.getByRole('navigation', { name: 'Raccourcis' }).getByRole('button', { name: 'Menu' }).click();
  await pp.getByRole('navigation', { name: 'Administration' }).waitFor();
  assert((await pp.getByRole('navigation', { name: 'Administration' }).getByRole('link').count()) === 10, 'phone: the drawer menu has every section');
  await pp.screenshot({ path: SHOTS + '09-iphone-menu.png' });
  await pp.keyboard.press('Escape');
  assert(!(await pp.getByRole('navigation', { name: 'Administration' }).isVisible()), 'Escape closes the menu');
  await phone.close();

  assert(errors.length === 0, 'no console errors ' + JSON.stringify(errors));
  await browser.close();
  server.close();
})().catch((e) => {
  console.error(e);
  server.close();
  process.exit(1);
});
