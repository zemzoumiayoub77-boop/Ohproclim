# v3 implementation report — premium redesign, admin app (PWA), Web Push

Branch: **`v3/premium-pwa`** (from `v2/phase-14`, which is what runs in
production). Nothing of this is deployed. Production (`www.ohproclim.com`),
DNS, e-mail records, Firebase and `main` were not touched.

## 1. Summary

- **Public site:** new hero with the company's real rooftop photo at full
  strength and the quote request as the main (ember) button; services in an
  editorial layout with a real photo of the company's own work for 5 of the 6
  services and a labelled illustration for the 6th; asymmetric projects grid;
  quote-first buttons everywhere; header bug fixed (logo clipped between 1024
  and 1279 px). Details: `docs/DESIGN_AUDIT.md`.
- **Admin:** new shell (dark sidebar on computers; top bar, bottom tabs and a
  drawer menu on phones), notifications bell with unread count, dashboard
  card, new pages **Notifications** and **Installer l'application**.
- **Admin app (PWA):** installable "O&H Admin" (manifest, maskable icons,
  service worker limited to `/admin` that never caches private data, offline
  page).
- **Real Web Push:** new quote request, new review and weekly-backup failure
  notify the director's devices (encrypted, signed, no customer data), with a
  notification centre (read/unread, history, real delivery status),
  enable/disable/test per device, per-type switches. Details:
  `docs/PWA_ARCHITECTURE.md`.
- **Safe deployment:** the deploy now backs up the production database to
  the private bucket before applying a migration, and creates the push key
  once without ever printing it.

## 2. Screenshots (`docs/v3/`)

| | |
|---|---|
| Home, computer (full page / top) | `accueil-ordinateur.webp`, `accueil-ordinateur-haut.webp` |
| Home, phone | `accueil-telephone.webp` |
| Home, Arabic | `accueil-arabe-haut.webp` |
| Services page | `services-ordinateur.webp` |
| Admin dashboard | `admin-tableau-de-bord.webp`, phone: `admin-iphone-tableau-de-bord.webp`, menu: `admin-iphone-menu.webp` |
| Notification centre | `admin-centre-notifications.webp`, `admin-notifications-activees.webp` |
| Install the app | `admin-installer-ordinateur.webp`, `admin-installer-iphone.webp`, iPhone notifications page: `admin-iphone-notifications.webp` |
| Offline page | `admin-hors-connexion.webp` |

(Made by the browser tests on local test data; the "Mode développement local"
banner only exists locally.)

## 3. Files

**New**
- Push and notifications: `src/lib/push/webpush.ts`, `src/lib/server/notifications.ts`, `src/lib/server/after-response.ts`
- Admin APIs: `src/pages/api/admin/push/{config,test}.ts`, `src/pages/api/admin/push/devices/{index,[id]}.ts`, `src/pages/api/admin/notifications/{index,read,settings}.ts`
- Admin pages and components: `src/pages/admin/{notifications,app}.astro`, `src/components/admin/{NotificationCenter,PushSettings,InstallApp}.tsx`, `src/components/admin/pwa.ts`
- PWA files: `public/pwa/` (manifest, service worker, offline page, 6 icons), `scripts/build-pwa-icons.mjs`
- Public design: `src/components/sections/ServicesEditorial.astro`, `src/components/ui/ServiceVisual.astro`, `src/assets/photos/services/*.webp` (5 real photos)
- Deploy: `scripts/ensure-vapid.mjs`, `scripts/migrate-remote.mjs` (+ `.d.mts`)
- Database: `migrations/0005_admin_notifications.sql`
- Tests: `tests/{webpush,notifications,admin-sw,deploy-scripts}.test.ts`, `e2e/push.cjs`
- Docs: `docs/DESIGN_AUDIT.md`, `docs/PWA_ARCHITECTURE.md`, this file, `docs/v3/`

**Changed**
- `src/layouts/AdminLayout.astro` (new shell, PWA), `src/pages/admin/index.astro` (notifications card), `src/components/admin/{QuotesAdmin,ReviewsAdmin,ui}.tsx` (open a request from a notification: scroll + highlight)
- `src/pages/api/quotes.ts`, `src/pages/api/reviews.ts` (notify after the answer), `src/worker.ts` (notify on backup failure)
- `src/lib/server/security.ts` (CSP `worker-src 'self'` in the admin only), `src/lib/server/admin-log.ts` (journal labels), `src/lib/server/backup.ts`, `scripts/restore-db.mjs` (new tables)
- `src/views/{HomeView,ServicesView,ServiceDetailView}.astro`, `src/components/{layout/SiteHeader,sections/CtaBand,sections/ProjectGrid,cards/ProjectCard,ui/Button}.astro`, `src/i18n/ui.ts`, `scripts/build-images.mjs`
- `public/_headers`, `package.json` (deploy steps), `scripts/check-production.mjs`, `scripts/e2e.mjs`, `e2e/{admin,design}.cjs`
- `docs/{DEPLOYMENT,SECURITY,BACKUP_AND_RECOVERY,TESTING}.md`

## 4. Database migration

`migrations/0005_admin_notifications.sql` — **additive only** (3 new tables
and their indexes, 4 default settings rows). No existing table or row is
changed; the current production code keeps working with it, so a code
rollback never needs a database rollback.

Applied by `npm run deploy` (`scripts/migrate-remote.mjs`), **after** a full
export of the production database to
`ohproclim-private/backups/d1/pre-migration-<date>.sql`; if the export fails,
nothing is migrated or deployed. Rollback: `docs/PWA_ARCHITECTURE.md` §9.

## 5. Worker configuration, variables and secrets

| Name | Kind | Value / how | Status |
|---|---|---|---|
| `VAPID_PRIVATE_KEY` | **Worker secret** | P-256 private key (JSON JWK), created automatically by `scripts/ensure-vapid.mjs` during the first v3 deploy, only if missing. Never printed. Must stay the same afterwards (changing it means re-enabling notifications on each device). | New |
| `PUBLIC_SITE_URL` | var (existing) | Used as the VAPID "subject" (contact URL for push services). | Unchanged |
| `PUSH_TEST_ORIGIN` | test only | Local fake push service of the browser tests. **Refused in production** by `check-production`. | Never in production |

`wrangler.jsonc` is **unchanged** (no new binding, route, cron or var).
`public/_headers` adds headers for `/pwa/*` (`Service-Worker-Allowed: /admin`, no-cache on the worker and manifest).

## 6. Test results (2026-12-05, this branch)

| Suite | Result |
|---|---|
| Type checks (`astro check`, `tsc -p tests`) | 0 errors |
| Unit tests (`vitest`) | **232 passed** (23 files), incl. RFC 8291 test vector byte for byte |
| Browser suites (`npm run test:e2e`, Chromium) | **15/15 passed**: seo, sweep (2,397 checks), csp, design (91 checks), projects, media, reviews, quotes, admin, **push**, backup, security-open (44), security-locked (952), spam, bundle |
| CI on GitHub (incl. WebKit and Firefox for sweep + csp) | green on the branch pushes (see Actions) |

**Not tested automatically — needs a physical device** (checklist in
`docs/PWA_ARCHITECTURE.md` §7): real delivery through Google/Apple/Mozilla
push services and the system notification banner on an Android phone, an
iPhone (iOS ≥ 16.4, installed app) and a computer. The encryption, signature,
payload and every server/browser step up to the push service are tested; the
last hop is not.

Not re-measured: Lighthouse scores on the v3 pages (expected unchanged; to do
on the preview).

## 7. Limitations and decisions

- **iPhone/iPad:** notifications only in the home-screen app, iOS/iPadOS 16.4+
  (Apple's rule); explained on the page.
- **At most 5 devices** receive pushes (Workers Free: 10 ms CPU per request,
  about 1.1 ms per device).
- **"Nouveau message" (contact)** is prepared but never sent: the site has no
  contact form separate from the quote form.
- **Residential air conditioning** has an illustration, not a photo: no real
  photo of a home job exists yet (how to add one: `docs/DESIGN_AUDIT.md` §4).
- **Admin language: French only.** The administration (≈ 2,500 lines of
  screens) is used by the director in French; translating it into Arabic and
  English was not done, to avoid a half-translated admin. The public site
  stays in FR/AR/EN with RTL. **Owner decision needed** if Arabic or English
  admin screens are wanted.
- Push delivery time and display depend on the device (battery saver, Do Not
  Disturb); the server can only confirm that the push service accepted it,
  and the interface says exactly that.

### Law 09-08 (personal data, Morocco)

- Push notifications carry **no customer personal data** (fixed texts and an
  admin address only), and the payload is encrypted end to end, so the push
  providers (Google, Apple, Mozilla, Microsoft — outside Morocco) receive no
  customer data.
- The only new stored data about a person is the director's own devices
  (push address, keys, a device name like "iPhone · Safari"), kept until
  removed, used only to send these notifications.
- Customers' data processing is unchanged (quote form, reviews), and so is the
  privacy page. No CNDP declaration or authorisation is claimed or invented;
  whether the company's processing must be declared to the CNDP is for the
  owner to check (it was already listed in `docs/audit/REQUIRED_FROM_OWNER.md`).

## 8. Owner approvals and actions needed before going live

Nothing below has been done; each needs the owner.

1. **Review the preview.** Choose one:
   - **a. Screenshots only** (`docs/v3/`, available now) — no setup.
   - **b. Preview address** `preview.ohproclim.com` (recommended for the
     phone tests): a second Worker on a new sub-domain. Needs: one DNS record
     created by Cloudflare for the Worker custom domain (**DNS change →
     approval**), the whole hostname protected by Cloudflare Access (only the
     owner's e-mail), the Turnstile widget's allowed hostnames extended to
     `preview.ohproclim.com`, and a decision on data: share the production
     database (simplest; migration 0005 must then be applied first, it is
     additive) or use a copy. I will prepare the configuration once this is
     approved.
2. **Widen the deploy token** `ohproclim-deploy-github`: *D1* → Edit and
   *Workers R2 Storage* → Edit (needed for the backup-then-migrate step;
   `docs/DEPLOYMENT.md` §B11). Without it the deploy stops safely before
   changing anything.
3. **Approve the production deployment** of `v3/premium-pwa` after the
   review: create a `deploy-*` tag/release on this branch, then approve the
   run in GitHub Actions (as for previous deployments). The run will:
   back up the database, apply migration 0005, create the push key, deploy.
4. **After deployment, on a phone:** install the app, enable notifications,
   send a test, then send yourself a real quote request (checklist
   `docs/PWA_ARCHITECTURE.md` §7). Run `npm run check:live`.
5. **Optional decisions:** admin in Arabic/English (§7); a real photo of a
   residential job to replace the illustration.

## 9. Deploy instructions (summary)

1. Owner: actions 2 and (if chosen) 1b above.
2. Wait for CI green on `v3/premium-pwa`.
3. GitHub → Releases → *Draft a new release* → tag `deploy-YYYY-MM-DD-v3`,
   target `v3/premium-pwa` → Publish.
4. GitHub → Actions → *Deploy* → *Review deployments* → approve.
5. Check the run log for "Backup before migration: …", "Applied:
   0005_admin_notifications.sql" and "VAPID_PRIVATE_KEY created".
6. `npm run check:live`, then the phone checklist.

Rollback: Cloudflare → Workers & Pages → ohproclim → Deployments → Rollback
(instant); the new tables can stay (`docs/PWA_ARCHITECTURE.md` §9).
