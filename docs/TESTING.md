# Testing

There are three levels of tests:
- **unit tests** (fast, no browser);
- **browser tests** on a throw-away copy of the whole site;
- **manual checks** that need a real Cloudflare account or a real phone.

The first two run on every push (GitHub Actions, `.github/workflows/ci.yml`). The repository is public, so the CI minutes are free.

## How to run

```bash
npm run check          # type checks (Astro + tests)
npm test               # unit tests (Vitest), ~10 s
npm run test:e2e       # build + every browser suite, ~4 min
npm run test:e2e -- --no-build sweep spam    # only some suites, reuse dist/
E2E_BROWSER=webkit npm run test:e2e -- --no-build sweep csp   # Safari's engine (or firefox)
```

**What `npm run test:e2e` (`scripts/e2e.mjs`) does:**
1. Builds the site.
2. Creates an **empty** database and storage in a temporary folder.
3. Loads the migrated content into it: migrations, 10 projects, 13 photos, services, FAQ, 1 review.

Your own local data (`.wrangler/`) is never touched, and the temporary folder is deleted at the end (`--keep` keeps it).

**It then starts two local servers on that copy:**

| Server | Port | Admin | Turnstile (anti-robot) |
|---|---|---|---|
| open | 8799 | Reachable without Cloudflare Access (localhost development sign-in): tests what the director does | Cloudflare's "always passes" test key |
| locked | 8798 | Configured like production: Access required | Cloudflare's "always fails" test key: the forms behave as for a robot |

Logs and screenshots go to `.e2e/` (ignored by Git). When a CI run fails, they are attached to it as `e2e-results`.

**Requirements:**
- Node 22.23+;
- `npm ci`;
- once, `npx playwright install chromium` (plus `webkit firefox` for the other browsers).

No Cloudflare account or Internet access is needed: Turnstile is replaced by a local stand-in, and any other outside request fails the sweep.

## Test matrix

### Unit tests (`tests/`, 190)

| Area | File |
|---|---|
| Database schema: constraints, triggers, foreign keys | `schema.test.ts` |
| Migrations: in order; a database **with data** upgraded one migration at a time ends identical to a fresh one, nothing lost | `schema.test.ts` |
| Legacy migration seed, idempotent re-runs | `seed.test.ts`, `scripts.test.ts` |
| Admin: projects, services, FAQ, company details | `admin-projects.test.ts`, `admin-content.test.ts`, `project-input.test.ts` |
| Photos: type sniffing, sizes, private/public copies, storage check and repair | `image-sniff.test.ts`, `media.test.ts`, `media-store.test.ts` |
| Reviews and quotes: validation, Turnstile, rate limits, duplicates, honeypot | `reviews.test.ts`, `quotes.test.ts` |
| Admin sign-in: Access token checks, dev bypass limited to localhost | `access.test.ts` |
| Security: headers, CSP, SQL audit (no value ever put into SQL text), admin log | `security.test.ts` |
| SEO: sitemap, robots, redirects, structured data | `seo.test.ts` |
| Languages: every text in FR/AR/EN, no unverified business claims | `i18n.test.ts`, `claims.test.ts` |
| Backups and restore | `backup.test.ts` |

### Browser suites (`e2e/`, `npm run test:e2e`)

| Suite | What it proves |
|---|---|
| `seo` | Every sitemap page in the 3 languages: status, title, description (unique), canonical, hreflang, one h1, image alt text, structured data. Old-site redirects. ~1,550 checks |
| `sweep` | 72 pages × phone (360 px), tablet (768 px; one page in three) and desktop (1366 px), ~2,600 checks. Status; `lang`/`dir` (Arabic right-to-left); no horizontal scrolling; no browser error; no outside request; images with alt; named links and buttons; labelled form fields. Every internal link and image answers. **Every WhatsApp, phone and e-mail link uses the company details saved in the admin.** The language switcher points at the same page in each language. Phone menu opens, stays on screen, closes with Escape. Keyboard: skip link, visible focus. Translated 404 pages |
| `csp` | 8 admin screens and 7 public pages under the strict Content-Security-Policy: every interactive part starts, no blocked resource, no error or warning |
| `design` | Home and inner pages (FR/AR/EN, phone and desktop): display font loaded, Arabic titles in the Arabic font and normal case, no bar or scrolling strip under the hero, review form fields on the home page, no animated block left hidden after scrolling, nothing hidden with "reduce motion" or without JavaScript, no contact bar in the header, header phones are the saved ones. Screenshots in `.e2e/shots/design/` |
| `visual` | (v4) Home in FR/AR/EN at 1440, 1280, 768, 390 and 360 px: title sizes within the type scale and line counts, hero height and both buttons visible, WhatsApp button not covering them, company image ratio and weight against its text, six service images with one ratio and 38–54 % of their card, no horizontal overflow, no broken image, width/height on every image, lazy loading below the fold, hero image high priority, project photos all 3:2, one size, at most 280 px tall, 3 per row on computers / 2 on tablets / a sideways row on phones. Screenshots of each section and `metrics.json` in `.e2e/shots/visual/` (`docs/VISUAL_REDESIGN.md`) |
| `projects` | Director creates a project; validation; upload: wrong file refused, too-small photo refused, phone photo rotated + resized + GPS removed, progress bar; cover and order; edit; draft not public; publish → public in 3 languages without rebuild; delete a photo (confirmation); unpublish; delete the project → every stored file deleted |
| `media` | Draft photos private, published photos public, unpublish removes public copies, a leaked draft photo is detected and repaired, delete removes everything, private route refuses path tricks |
| `reviews` | Review form in FR and AR: validation, publication at once, text shown as text (no HTML), duplicate refused, rate limit, form on the home page (fields shown directly, then the reviews page with the thanks), hide/show/delete in the admin |
| `invoices` | Admin › Factures: settings saved, invoice started from a quote request (client pre-filled), validation messages, supplies and labour lines with live totals, number F-<year>-001 then 002, print page (both parts, subtotals, totals, amount in words, footer, toolbar hidden when printed, A4 PDF written), status « Payée », only the last invoice of a year can be deleted (page and API), **numbering** (a number already used is refused; next invoice set to 20 → F-<year>-020), phone layout without horizontal scroll. Screenshots and `facture.pdf` in `.e2e/shots/invoices/` |
| `estimates` | Company stamp uploaded in Factures › Réglages (reduced, white paper transparent, cropped) and printed on the devis and in its PDF; admin › Devis: devis created from a website request (client and validity date pre-filled, number D-<year>-001, request « contacté »), print page (title, validity, « Bon pour accord », buttons hidden when printed), **Télécharger le PDF** (real PDF made in the browser, CSP respected), **Envoyer sur WhatsApp** on a computer (PDF downloaded + wa.me on the client's number with the message), the website request then « Terminée » and its visitor in Clients, a request put in « Client contacté » adds its visitor to the clients and on a phone (PDF given to the share menu), **Transformer en facture** (devis « Accepté » and linked, request done), invoice PDF, phone layout. Screenshots, `devis.pdf` and `facture.pdf` in `.e2e/shots/estimates/` |
| `employees` | Admin › Employés: menu entry, empty list, card refused without a name, two technicians added (250 and 200 DH a day), **automatic attendance** (Monday–Saturday already « Journée », Sunday notice), **Pointage** of today (a half day with a chantier note, counter of unsaved changes, kept after reload) and of yesterday (before the date of entry: not counted), a person entered 6 days ago has 6 days counted, month totals in the list (days, pay), a raise only for new days, one person's month (calendar, advance added then deleted, left to pay this month and since the start, WhatsApp recap on the employee's number), a calendar day opens its pointage, deleting a person, phone layout at 360 px. Screenshots in `.e2e/shots/employees/` |
| `responsive` | Every admin page (including invoice and devis editors and print pages) and the public pages at 320, 360, 390, 412, 768, 1024, 1280 and 1440 px: no sideways scroll, nothing cut off, invoice logo and title not overlapping, amounts aligned; **lines of text**: no text out of its box or cut (except a « … » on purpose), no title with one word alone on its last line, no short button label on two lines. 360 px screenshots in `.e2e/shots/responsive/` |
| `quotes` | Quote form: validation and focus, photo compression, confirmation with number, **WhatsApp message prefilled with the request** (FR/AR), service preselected from a service page, admin: private photo, reply on WhatsApp, call link, status, delete |
| `admin` | Menu, dashboard, company details (every WhatsApp link follows the change), services and FAQ (create, publish, order, hide, delete, all visible on the site at once), phone layouts |
| `push` | Admin app and Web Push (v3): manifest/icons, service worker scope and headers, nothing private cached, offline page, permission asked only on click, **real quote and review submissions produce encrypted pushes that the test decrypts like a phone would**, notification centre, expired device (410), disable/re-enable, blocked permission, install page, iPhone flow. A local fake push service stands in for Google/Apple (`docs/PWA_ARCHITECTURE.md` §7) |
| `backup` | "Sauvegardes" card, download, weekly backup (scheduled run), stored backups, admin log |
| `security-open` | Admin changes from another site, without Origin, as forms or plain text are refused. Oversized bodies, non-numeric and SQL-like ids are refused. Security headers on every page type |
| `security-locked` | **Every admin page and admin API (all methods) refuses a visitor without a valid Cloudflare Access sign-in**, plus forged tokens. ~730 checks |
| `spam` | Robot-style requests to the review and quote forms: other site / no Origin, honeypot, links, oversized, malformed, unknown service, failed Turnstile, missing token, rate limit. **Nothing is stored or shown** |
| `bundle` | No secret, secret name or server code in the browser files or the rendered pages |

On CI, `sweep` and `csp` also run in **WebKit** (Safari, iPhone) and **Firefox**. The keyboard checks run in Chromium and Firefox only: Safari only moves between links with Tab when the user turns that on.

### Checks done by hand in Phase 13 (`docs/phase-13/PHASE_13_REPORT.md`)

- Lighthouse (mobile) on 10 pages in the 3 languages.
- `npm run check:prod`: refuses to deploy until the Phase 14 settings exist.
- A deliberate-fault test: the sweep must fail when a page is broken on purpose.

### Not testable before Phase 14 (no Cloudflare account yet)

These are on the Phase 14 checklist:
- the real Cloudflare Access login (e-mail code);
- the real Turnstile widget;
- the real R2 public domain;
- the weekly backup in production (`docs/BACKUP_AND_RECOVERY.md` §B9);
- HTTPS and the custom domain;
- a check on a real phone (Android and iPhone) after deployment.

## Adding a test

- **A new page:** it appears in the sitemap and is swept automatically.
- **A new admin action:** add it to the relevant suite in `e2e/`. Every admin route is already covered by `security-locked`, which walks `src/pages`.
- **A new table:** see `docs/BACKUP_AND_RECOVERY.md` §B8. A test fails until it is added to the backup.
