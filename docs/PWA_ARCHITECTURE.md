# Admin app (PWA) and Web Push notifications

The administration (`/admin`) can be installed as an app ("O&H Admin") on a
phone or a computer, and sends a real push notification to the director's
devices when a customer sends a quote request or publishes a review.
No paid service, no Firebase, no third-party push SDK: standard Web Push
(RFC 8030), encrypted (RFC 8291) and signed (VAPID, RFC 8292) by the
Cloudflare Worker itself with Web Crypto.

## 1. Pieces

| Piece | Where | Notes |
|---|---|---|
| Manifest | `public/pwa/admin.webmanifest` | name "O&H PRO CLIM Admin", short_name "O&H Admin", `display: standalone`, `id`/`scope` `/admin`, `start_url` `/admin?source=pwa`, icons 192/512 (any + maskable), shortcuts (Devis, Notifications). |
| Icons | `public/pwa/*.png` | Made from the logo by `scripts/build-pwa-icons.mjs` (white tile; maskable inside the 80 % safe zone; monochrome 96 px badge for Android's status bar). |
| Service worker | `public/pwa/admin-sw.js` | Served from `/pwa/` with `Service-Worker-Allowed: /admin` (`public/_headers`), registered with scope `/admin`. |
| Offline page | `public/pwa/offline.html` (served at `/pwa/offline`) | Static, no data. Reloads by itself when the connection returns. |
| Admin shell | `src/layouts/AdminLayout.astro` | Manifest link, iOS meta tags, service worker registration, `beforeinstallprompt` kept for the install page, unread badge refreshed when a push arrives. |
| Notification centre + settings | `/admin/notifications` (`NotificationCenter.tsx`, `PushSettings.tsx`) | History, read/unread, enable/disable/test, devices, per-type switches. |
| Install page | `/admin/app` (`InstallApp.tsx`) | Install button where the browser offers it, Android / iPhone / computer steps (the current platform first). |
| Browser helpers | `src/components/admin/pwa.ts` | Registration, platform detection, subscribe / unsubscribe, key rotation handling. |
| Push protocol | `src/lib/push/webpush.ts` | aes128gcm encryption, VAPID JWT (ES256), endpoint allow-list, `sendPush`. |
| Events, delivery, storage | `src/lib/server/notifications.ts` | Record (deduplicated), deliver (retries), devices, settings. |
| Database | `migrations/0005_admin_notifications.sql` | 3 new tables, additive only. |

## 2. Security rules

**The service worker never stores private data.** It pre-caches only
`/pwa/offline`, `/pwa/icon-192.png` and `/pwa/badge-96.png` (public files) and
never calls `cache.put`. It only answers *page navigations* inside `/admin`:
the request goes to the network unchanged (so **Cloudflare Access checks every
page**, the service worker cannot bypass it); only if the network fails is the
offline page shown. API calls (`/api/admin/...`), uploads, other methods and
the public website are not touched. Checked by `tests/admin-sw.test.ts` and
by the `push` browser suite (it lists the cache contents after browsing the
admin and calling the API).

**CSP:** `worker-src 'self'` on admin pages only; the public site keeps
`worker-src 'none'` (checked by the `push` suite).

**Who can subscribe:** the `/api/admin/push/*` and `/api/admin/notifications/*`
routes are behind Cloudflare Access *and* the Worker's own Access token check,
like the rest of the admin API (same-origin JSON only, rate-limited, logged in
the admin journal). The locked-server security suite tries every admin route
without a valid token.

**Server-side validation of a subscription:** endpoint must be `https://` on a
known browser push service (`fcm.googleapis.com`, `*.push.services.mozilla.com`,
`web.push.apple.com`, `*.push.apple.com`, `*.notify.windows.com`), no port, no
user/password, at most 1024 characters; keys must be a valid P-256 point and
a 16-byte secret. Anything else → 400. This prevents the Worker from being
used to send requests to arbitrary addresses.

**What a push contains:** only the fixed French texts below and the admin
page to open (e.g. `/admin/quotes#devis-42`). Never the customer's name,
phone, city or message. The payload is encrypted for the device; the push
service (Google, Apple, Mozilla, Microsoft) cannot read it.

| Event | Title | Text | Opens |
|---|---|---|---|
| New quote request | Nouvelle demande de devis | Vous avez reçu une nouvelle demande de devis sur le site O&H PRO CLIM. | `/admin/quotes#devis-<n°>` (scrolled to and highlighted) |
| New review | Nouvel avis client | Un nouveau client vient de publier un avis sur votre site. | `/admin/reviews#avis-<n°>` |
| Weekly backup failed | Sauvegarde hebdomadaire échouée | La sauvegarde automatique de la base de données n’a pas pu être faite. … | `/admin` |
| Test (button) | Notification de test | Les notifications fonctionnent sur cet appareil. | `/admin/notifications` |

"Nouveau message" (contact) is defined but **never sent**: the site has no
contact form separate from the quote form (the contact page uses the quote
form). It is ready if such a form is added.

The service worker re-checks the address when the notification is clicked:
anything that is not an `/admin…` page of this site opens `/admin`.

**VAPID private key:** only in the Worker secret `VAPID_PRIVATE_KEY` (a JSON
JWK). It is created once by `scripts/ensure-vapid.mjs` during `npm run deploy`
if missing, sent to Cloudflare through stdin, never printed, never written to
a file, never in the database or the code. The browser only receives the
public key (`GET /api/admin/push/config`). `check-production` refuses a
`VAPID_PRIVATE_KEY` in `wrangler.jsonc` and the test-only setting
`PUSH_TEST_ORIGIN` anywhere in production.

## 3. How a notification travels

1. A customer submits the quote form. The Worker validates and saves it, and
   **answers the customer immediately**.
2. After the answer (`waitUntil`), `notifyAdmin()`:
   - inserts one row in `admin_notifications` with `dedupe_key = 'quote:<id>'`
     (`ON CONFLICT DO NOTHING`: the same event can never notify twice);
   - if pushes are enabled for that type, encrypts and sends the message to
     each active device (`push_subscriptions`);
   - retries a busy push service (429/5xx/network) after 2 s and 6 s;
   - deactivates a device the push service no longer knows (404/410) or that
     failed 10 times in a row;
   - records the real outcome on the notification: `sent`, `partial`,
     `failed`, `no_device` or `disabled`. The centre shows it ("Envoyée sur
     votre appareil", "Notification push non envoyée (échec)", …): a delivery
     that failed is never shown as sent.
   - Any error is caught and logged without the endpoint or customer data;
     **it can never make the customer's submission fail.**
3. The push service wakes the device; the service worker shows the
   notification (icon, badge, `tag` so the same event is not shown twice) and
   tells any open admin page to refresh its unread counter.
4. Tap → the service worker focuses an open admin window and navigates it,
   or opens one.

"Accepted by the push service" (HTTP 201) is the last point the server can
see. Whether the phone then displays it depends on the phone (permission,
battery saver, Do Not Disturb). The test button says exactly that.

## 4. Data (migration 0005, additive)

- `admin_notifications`: id, type, title, body, target_url (CHECK starts with
  `/admin`), related_record_id, dedupe_key UNIQUE, created_at, read_at,
  push_status, push_sent, push_failed, push_attempted_at. Read notifications
  older than 180 days are deleted automatically; unread ones are kept.
  "Supprimer les anciennes" deletes read notifications older than 30 days.
- `push_subscriptions`: endpoint UNIQUE, p256dh, auth, device_label (e.g.
  "iPhone · Safari (application)"), created_at, last_used_at, last_status,
  failures, is_active. **At most 5 active devices** (see §6).
- `notification_settings`: one row per type, push on/off (all on by default).

All three tables are in the weekly backup and the restore script
(`docs/BACKUP_AND_RECOVERY.md`).

## 5. The director's side

1. Install: admin › **Installer l'application** (button, or the steps for the device).
2. Open the app, go to **Notifications**, tap **Activer les notifications**.
   The browser asks for permission **only at that moment**.
3. Tap **Envoyer une notification de test**.
4. On each other device (computer, second phone): same steps.
5. To stop on a device: **Désactiver sur cet appareil**, or **Retirer** it in
   "Appareils inscrits" from any device.

States handled on the page: not supported by this browser; iPhone/iPad
outside the installed app (explains that Apple requires the home-screen app);
key not yet configured on the server; permission blocked (explains how to
re-allow it per platform, since a site cannot ask again); off; on.

### iPhone and iPad (Apple's rules)

- Web Push on iPhone/iPad needs **iOS / iPadOS 16.4 or later**, and works
  **only in the app added to the home screen** from Safari ("Partager → Sur
  l'écran d'accueil"), not in a Safari tab and not in other browsers' tabs.
- Permission must be asked from a tap (done: the "Activer" button).
- Apple may stop delivering to a web app that is rarely opened; opening the
  app from time to time avoids it.
- No badge count on the icon is set by this version.
- Notifications are shown with the app's icon; images inside notifications
  are not used.

### Android

Works in Chrome, Edge, Samsung Internet and Firefox, in the browser and in
the installed app. Battery-saver settings of some brands can delay pushes.

### Computers

Chrome, Edge, Firefox (Windows, macOS, Linux) and Safari 16+ on macOS. The
browser must be running (it can be in the background) to receive pushes.

## 6. Free-plan limits (Cloudflare Workers Free)

- **CPU 10 ms per request**, including the work done after the answer. One
  push costs about **1.1 ms of CPU per device** (measured: ECDH + HKDF +
  AES-GCM + ECDSA, Node/OpenSSL). The number of devices is therefore capped
  at **5**; a 6th is refused with a clear message. Waiting for the push
  service's answer is network time, not CPU.
- **Subrequests: 50 per request**: 5 devices × 3 attempts = 15 at most.
- Push services are free (Google, Apple, Mozilla, Microsoft) and have their
  own fair-use limits, far above a few notifications a day.
- D1 writes: 1 insert + 1 update per event + 1 per device: negligible.

## 7. Tests

**Automated (run on every change, `npm test` and `npm run test:e2e`):**

| Test | What it proves |
|---|---|
| `tests/webpush.test.ts` | Encryption equals the **RFC 8291 test vector byte for byte**; a browser-side decryption of random messages; VAPID JWT verified with the public key; endpoint allow-list; push service answers (201/410/503/400). |
| `tests/notifications.test.ts` | Dedupe, no customer data, mark read / all, clear old (keeps unread), target outside admin refused, multi-device, 410 deactivation, retries, honest failure, network error, missing VAPID, per-type settings, device validation, 5-device cap. |
| `tests/admin-sw.test.ts` | The real service worker file: pre-cache content, network-first navigation, offline page without redirect, API/other requests untouched, push display, URL sanitising, click focus/navigate/open. |
| `tests/deploy-scripts.test.ts` | VAPID key creation format, pending-migration detection, production checks for push settings. |
| `e2e/push.cjs` (real browser + real Worker + local D1) | Manifest and icons, `Service-Worker-Allowed`, CSP, scope `/admin`, public pages not controlled, cache contents, offline page and automatic return, permission asked only on click, device registered, **real quote and review submissions produce encrypted pushes that the test decrypts with the device key** (fixed texts, admin URL, no customer data), notification centre (badge, mark read, open → highlighted quote), 410 → device deactivated and UI says so, re-enable, disable, blocked permission, install button and instructions, iPhone flow (install first), phone layout and menu. |

The push service itself is simulated in the browser suite (a local server
receiving exactly what Google/Apple would receive), because the test machine
cannot reach the real ones, and headless Chromium cannot display system
notifications.

**Needs a physical device (not yet done — to do on the preview, §8):**

- [ ] Android phone, Chrome: install, enable, test, real quote → notification, tap opens the quote.
- [ ] iPhone (iOS ≥ 16.4): add to home screen, enable from the app, test, real quote.
- [ ] Computer (Chrome or Edge): install, enable, test.
- [ ] Disable on one device, check the others still receive.
- [ ] Airplane mode in the app → offline page; back online → admin returns.

## 8. Going live

See `docs/IMPLEMENTATION_REPORT.md` §8 (owner approvals) and
`docs/DEPLOYMENT.md` §B11. In short: the deploy token needs *D1 Edit* and
*Workers R2 Storage Edit* for the migration step; `npm run deploy` then
backs up the database to the private bucket, applies migration 0005, creates
the VAPID key if missing, and deploys.

## 9. Rollback

- **Code:** redeploy the previous tag or use Cloudflare's *Rollback* (instant).
  The previous version ignores the three new tables.
- **Turn pushes off without a deploy:** admin › Notifications › switches; or
  delete the secret (`npx wrangler secret delete VAPID_PRIVATE_KEY`): events
  are still recorded in the centre, nothing is sent.
- **Uninstall on a device:** remove the app like any app; the device is
  deactivated automatically at the next push (410) or can be removed from
  "Appareils inscrits".
- **Database:** the migration only adds tables. If ever needed:
  `DROP TABLE admin_notifications; DROP TABLE push_subscriptions; DROP TABLE notification_settings; DELETE FROM d1_migrations WHERE name = '0005_admin_notifications.sql';`
  (only after the code using them has been rolled back). Full restore: D1
  Time Travel (7 days on the Free plan) or the pre-migration export in
  `ohproclim-private/backups/d1/pre-migration-*.sql`.
