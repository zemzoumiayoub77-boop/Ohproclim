# Phases 3 and 4: multilingual website and public pages: report

Date: 2026-12-03 · Branch: `v2/phase-3` (based on `v2/phase-2`) · Nothing deployed: the live site, Firebase and DNS are untouched.

The brief defines **Phase 3 (multilingual website)** and **Phase 4 (public pages)** separately. The migration plan grouped them ("3–4") because the pages cannot be built without the language system, and the reverse is true too. This branch delivers **both**. The checklists below follow the brief.

## Brief checklist: Phase 3 (multilingual)

| Requirement | Status |
|---|---|
| French default, Arabic RTL, English LTR | ✅ `<html lang dir>` per language; layout mirrors in Arabic |
| URLs `/fr`, `/ar`, `/en` | ✅ (`/` redirects by browser language, French by default) |
| Language selector | ✅ Opens the *same* page in the other language |
| Correct RTL alignment | ✅ Logical CSS properties; arrows flip; phone numbers and e-mails stay LTR |
| Fully translated pages | ✅ All 10 pages; AR/EN need native proofreading |
| Translated forms and validation messages | ⏳ No public forms yet. The review form (Phase 6) and quote form (Phase 7) are built directly in 3 languages; the base form strings already exist |
| Localized metadata | ✅ Title, description, canonical, hreflang, Open Graph locale per page |
| Consistent navigation | ✅ Same header, footer and order in every language |
| Editable content in 3 languages | ✅ D1 columns `_fr/_ar/_en` (+ city names, migration 0002) |

## Brief checklist: Phase 4 homepage

Premium hero ✅ · Company presentation ✅ · Strong quote CTA ✅ (→ contact page until the quote form exists, Phase 7) · WhatsApp button ✅ (hero, floating, contact section) · Services overview ✅ · Featured projects ✅ (latest 3 from D1) · Why choose us ✅ (no statistics) · Work process ✅ · Customer reviews ✅ (D1) · FAQ ✅ · Contact section ✅ (WhatsApp, both phones, email) · Professional footer ✅

## Pages built (10 pages × 3 languages + 404)

| Page | FR URL | AR / EN URL | How it is served |
|---|---|---|---|
| Home | `/fr/` | `/ar/`, `/en/` | **On request** (latest 3 projects + 3 reviews from D1) |
| About | `/fr/a-propos/` | `/…/about/` | Static |
| Services | `/fr/services/` | `/…/services/` | Static |
| Service detail ×6 | `/fr/services/installation-climatisation/` … | `/…/services/air-conditioning-installation/` … | Static |
| Projects | `/fr/realisations/` | `/…/projects/` | **On request** (D1) |
| Project detail | `/fr/realisations/<slug>/` | `/…/projects/<slug>/` | **On request** (D1 + R2 photos) |
| Reviews | `/fr/avis/` | `/…/reviews/` | **On request** (D1), with average rating |
| FAQ | `/fr/faq/` | `/…/faq/` | Static |
| Contact | `/fr/contact/` | `/…/contact/` | Static |
| Privacy policy | `/fr/confidentialite/` | `/…/privacy/` | Static |
| 404 | any unknown URL | same | In the visitor's language |

- `/` redirects (302) to `/fr/`, `/ar/` or `/en/` according to the browser language; French by default.
- "On request" pages read D1 each time, so a project or review added later (admin, Phase 8) **appears without redeploying**. Static pages cost no Worker request at all.
- The language switcher always opens the **same page** in the other language (including service and project detail pages).
- Each page has its title, description, canonical URL (`https://www.ohproclim.com/…`), `hreflang` links (fr-MA, ar-MA, en, x-default) and Open Graph tags. Sitemap, structured data and the social sharing image are Phase 11.
- The Phase 2 design-preview page was removed; its screenshots stay in `docs/phase-2/`.

## Content

All copy is in `src/content/` (services, FAQ, page texts) in FR, AR and EN.

- **No unverified claims** (D1, D2): no response times, no 7/7, no "free quote", no certifications, no founding year, no client counts, no partnership claims, no guaranteed savings. The FAQ answers from the old site were rewritten accordingly. A test now **fails the build** if any of these claims, or a client name, is added to the site by mistake (`tests/claims.test.ts`).
- **No client names** (D3): projects use generic titles ("Climatisation des espaces communs d’un hôtel", Rabat).
- **No address, opening hours, ICE or RC** (D7): they are not shown anywhere.
- **Contact page**: WhatsApp (main action), both phone numbers, email, Instagram and Facebook, and a checklist of what to send for a quote. The quote **form** is not shown yet: it arrives with its back end in Phase 7, so there is no unfinished feature on the site.
- **"Leave a review" form**: Phase 6. The reviews page currently lists published reviews only.
- The six services have detailed pages (what is included, system types, common problems for repairs). The **Ventilation** text is new, written from the project photos (extraction ductwork). The owner should confirm it.

## Legacy data migration (local only)

`npm run migrate:legacy` (script: `scripts/migrate-legacy.ts`):

| Legacy | New |
|---|---|
| 13 Firestore project documents / 13 photos | **10 projects** (Hôtel Rabat ×3 photos and Magasin Kénitra ×2 photos merged; the two Casablanca restaurants stay separate because their years and photos differ) |
| Client names (Marriott, Le Méridien, AXA, Lydec, The View) | Generic titles, `client_name` empty; original titles only in the Phase 0 backup |
| JPEG photos | WebP, 1600 px + 800 px card size; EXIF orientation applied, **all metadata removed** (checked: no EXIF, XMP or ICC data in the output) |
| Reviews | **Ghita** migrated. **"Ayoub / Bon service" not migrated** (probable test entry, pending owner confirmation) |
| Services | 6 published; Pompe à chaleur, Bilan énergétique, Réfrigération stored as **drafts** (not shown) until confirmed (D4) |

- I checked every photo for visible client signage: none found.
- The script is **idempotent and non-destructive** (INSERT OR IGNORE): verified by running it twice. It never overwrites content edited later.
- It writes to the real Cloudflare D1/R2 only with `--remote --confirm-remote` (Phase 14, with your approval).
- New migration `0002_project_city_translations.sql` adds Arabic/English city names (e.g. "القنيطرة" on Arabic pages).
- In local development photos are served by the Worker from the local R2 emulator (`/media/…`). In production they will come straight from `media.ohproclim.com` (R2 public domain), which costs no Worker requests.

## Privacy policy (needs your review before launch)

Written for Moroccan Law 09-08: data collected (quote form, reviews, hashed IP for anti-abuse, Turnstile), purposes, recipients (Cloudflare as host, servers possibly outside Morocco), retention, rights of access, correction and objection, and the possibility of complaining to the CNDP. **Please have it checked**, in particular:

1. **CNDP formalities**: collecting customer names and phone numbers usually requires a **declaration to the CNDP**, and hosting data outside Morocco may require an **authorisation for transfer abroad**. I have not stated that any declaration exists.
2. **Retention periods**: I wrote "as long as needed" rather than inventing durations. If you choose fixed durations (e.g. 3 years for quote requests), I will add them.

## Verification

| Check | Result |
|---|---|
| `npm run check` | 0 errors, 0 warnings, 0 hints |
| `npm test` | **51 / 51** passed (schema, routes, language detection, FR/AR/EN parity, media keys, review fingerprint, seed, claims guard) |
| `npm run build` | OK: 33 static pages + Worker |
| Local Worker (`wrangler dev`) | All 30 page URLs return 200; unknown project or page returns 404; `/` redirects by language; private keys under `/media/quotes/…` are refused (404) |
| Playwright (desktop 1440 px, iPhone 13) | 16 screenshots, **no console errors and no failed requests** (except the intentional 404 test) |

Found and fixed during the visual review: on detail pages the "back" link sat on the same line as the section label.

## Screenshots

`docs/phase-3/screenshots/`: `fr-home`, `ar-home`, `en-home`, `fr-projects`, `fr-project-detail`, `ar-project-detail`, `fr-service-detail`, `en-services`, `fr-about`, `fr-reviews`, `fr-contact`, `fr-faq`, `ar-privacy`, `fr-404`, `ar-home-mobile`, `fr-contact-mobile`, `en-project-mobile`.

## Cost

No new service. Each visit to the home, projects or reviews pages uses one Worker request and a few small D1 reads (free plan: 100,000 requests and 5 million rows read per day). All other pages are static files (free).

## Still needed from you

1. Confirm the **service texts** (especially Ventilation) and the **project titles and descriptions** (they were written from the photos).
2. Confirm whether **Pompe à chaleur, Bilan énergétique, Réfrigération** (and "Fluide" from the logo) are offered.
3. Is the **"Ayoub / Bon service"** review real?
4. Have the **Arabic and English** texts proofread by a native speaker.
5. The privacy-policy points above (CNDP, retention).
6. Optional: 2–3 good **landscape photos** (team at work, finished installation) for the home and about pages.

## Next: Phase 5, project management (awaiting approval)

The admin's project tools: add, edit, publish or unpublish, delete, and upload photos (resized and compressed to WebP in the browser, stored in R2). The admin area is protected by Cloudflare Access (email one-time code).

Note: Phase 5 needs the admin protection to be testable. Locally I test with a simulated Access token. Activating the real Cloudflare Access (Zero Trust Free, Option A) requires your Cloudflare account, so it is only described and prepared, not switched on, until you are ready.
