/*
 * Service worker of the O&H PRO CLIM admin app (PWA).
 * Registered by the admin pages with scope "/admin" (see AdminLayout.astro).
 *
 * Security rules (docs/PWA_ARCHITECTURE.md):
 *  - It NEVER caches an admin page, an API answer, a customer detail or a
 *    login token. The only things cached are the offline page and the icons
 *    (public files, no data).
 *  - It only answers page navigations inside /admin: the request goes to the
 *    network exactly as the browser made it (so Cloudflare Access still checks
 *    every page); only when the network is unreachable is the offline page shown.
 *  - API calls (/api/admin/...) and every other request are not touched.
 *  - Notification clicks can only open an /admin page of this site.
 */
const VERSION = 'v2';
const SHELL_CACHE = `ohp-admin-shell-${VERSION}`;
// Cloudflare serves /pwa/offline.html at /pwa/offline (no redirect at this address).
const OFFLINE_URL = '/pwa/offline';
const SHELL_FILES = [OFFLINE_URL, '/pwa/icon-192.png', '/pwa/badge-96.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ohp-admin-') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const inAdmin = (url) => url.origin === self.location.origin && (url.pathname === '/admin' || url.pathname.startsWith('/admin/'));

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.mode !== 'navigate' || req.method !== 'GET' || !inAdmin(new URL(req.url))) return; // browser default
  event.respondWith(fetch(req).catch(offlinePage));
});

/**
 * The offline page, rebuilt as a fresh response: a navigation cannot be
 * answered with a response that went through a redirect.
 */
async function offlinePage() {
  const cached = await caches.match(OFFLINE_URL);
  if (!cached) return new Response('Hors connexion', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return new Response(await cached.blob(), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/** Only a relative /admin address of this site; anything else opens the dashboard. */
function safeTarget(raw) {
  try {
    const url = new URL(typeof raw === 'string' ? raw : '/admin', self.location.origin);
    return inAdmin(url) ? url.pathname + url.search + url.hash : '/admin';
  } catch {
    return '/admin';
  }
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === 'string' && data.title ? data.title.slice(0, 120) : 'O&H PRO CLIM';
  const body = typeof data.body === 'string' ? data.body.slice(0, 300) : 'Nouvelle notification sur votre site.';
  const url = safeTarget(data.url);
  const tag = typeof data.tag === 'string' && data.tag ? data.tag.slice(0, 64) : undefined;
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        tag,
        lang: 'fr',
        dir: 'ltr',
        icon: '/pwa/icon-192.png',
        badge: '/pwa/badge-96.png',
        data: { url },
      }),
      // Open admin pages refresh their unread counter.
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => list.forEach((c) => c.postMessage({ type: 'ohp-notification' }))),
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = safeTarget(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = list.find((c) => inAdmin(new URL(c.url)));
      if (open) {
        await open.focus();
        if ('navigate' in open) return open.navigate(target).catch(() => self.clients.openWindow(target));
        return undefined;
      }
      return self.clients.openWindow(target);
    })(),
  );
});

// The browser replaced the subscription (rare): register the new one,
// best effort. The admin page also re-checks it every time it is opened.
self.addEventListener('pushsubscriptionchange', (event) => {
  const old = event.oldSubscription;
  const key = old && old.options && old.options.applicationServerKey;
  if (!key) return;
  event.waitUntil(
    (async () => {
      const sub = event.newSubscription || (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
      const json = sub.toJSON();
      const post = (method, body) =>
        fetch('/api/admin/push/devices', { method, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      await post('POST', { endpoint: json.endpoint, keys: json.keys, label: 'Appareil (renouvelé)' });
      if (old.endpoint && old.endpoint !== json.endpoint) await post('DELETE', { endpoint: old.endpoint });
    })().catch(() => undefined),
  );
});
