# Phase 8: administration dashboard

Branch: `v2/phase-8`. Nothing is deployed and nothing was changed on the live site, Firebase or DNS.

## What the director gets (`/admin`, in French)

The menu has 7 sections: **Tableau de bord · Devis · Réalisations · Services · Avis · FAQ · Entreprise**, plus **Voir le site** and **Se déconnecter**. On a phone the menu scrolls sideways and opens on the current section. "Devis" shows the number of new requests.

| Section | What it does |
| --- | --- |
| **Tableau de bord** (new) | New quote requests first (the 5 latest still open, link to all). Summary of projects, services, reviews and FAQ. An "À compléter" list: missing official company details, untranslated content, draft projects. Shortcuts: add a project, add a FAQ question, edit phones and e-mail. |
| **Devis** (Phase 7) | Unchanged. |
| **Réalisations** (Phase 5) | Unchanged: photo previews, upload progress, cover photo, publish. |
| **Services** (new) | See below. |
| **Avis** (Phase 6) | Unchanged. |
| **FAQ** (new) | See below. |
| **Entreprise** (new) | See below. |

**Services:**
- List in site order with up/down arrows, status, "À traduire" badge and a link to the public page.
- Edit the icon, name, summary, presentation and "what's included" list in French, Arabic and English, using language tabs. Arabic fields are right-to-left. AR/EN fields show the French text as a hint.
- Add a service (created as a draft), publish or unpublish, and delete with a confirmation. Deleting keeps the linked projects and quotes.
- A service cannot be published without a French name, summary and presentation.
- A page's web address never changes after creation, so existing links stay valid.

**FAQ:**
- Questions in site order with arrows. The first 3 also appear on the home page.
- Edit in 3 languages, hide or show, add, and delete with a confirmation.

**Entreprise:**
- Phones (1 to 3), WhatsApp number (with "Utiliser …" buttons), e-mail, Instagram and Facebook.
- Official details: address, opening hours in 3 languages, ICE and RC. They stay hidden on the site while empty, so nothing is invented.
- Strict checks on the format of phones, e-mail, links (https Instagram/Facebook only) and ICE (15 digits).

All screens give a clear message after every action, ask for confirmation before any deletion, and show errors under the field concerned.

## What changed on the public site

- Services, FAQ and company information are now read from **D1**. The director's changes appear **immediately** on every page and in all three languages: header, footer, contact page, WhatsApp button, quote form, service pages and FAQ.
- If an Arabic or English text is empty, the French text is shown in its place.
- **Seeding:** the current texts were copied into D1 by the migration script. This runs **only once**, so the director's later edits and deletions are never undone.
- **Fallback:** if D1 cannot be reached, the site shows the built-in content instead of an error.
- **Contact page and footer:** they now show the address, opening hours and ICE/RC once the director fills them in.
- **Server rendering:** the services, FAQ, about and privacy pages are now generated on each request, like the other pages, so that edits appear immediately.

## Security

- Every admin page and API goes through the Cloudflare Access check (`src/middleware.ts`).
- Every write needs a same-origin request (CSRF protection).
- Every input is validated on the server, and the same rules run in the browser.
- Every query is a prepared statement.
- Request sizes are limited.
- All text is displayed as plain text, never as HTML: a test showed `<script>` typed in a FAQ answer appears literally.
- **Logout:** `/cdn-cgi/access/logout`, which ends the Cloudflare Access session. It only works once Access is enabled (Phase 14); in local development it does nothing.

## Database

- **Migration `0003_services_admin.sql`** adds:
  - `slug_en`, the Arabic/English page address;
  - `included_fr/ar/en`, the "what's included" list.
- **Seed script** (`npm run migrate:legacy`):
  - fills the full service texts and the 6 FAQ questions;
  - on a database seeded before Phase 8, it only fills empty fields;
  - marker rows (`seed_services`, `seed_faqs`) make it run once.

## Free-plan impact

- Every public page view runs the Worker: about 3 small D1 queries (company, services, page content).
- Free-plan limits: Workers 100,000 requests/day, D1 5 million rows read/day. For a site of this size that is a lot of headroom, but not unlimited.
- Phase 11 can add a short edge cache if traffic grows.

## Tests

- **Static checks:** `npm run check` reports 0 errors and 0 warnings.
- **Unit tests:** `npm test` passes **124 tests**, 18 of them new. They cover:
  - company, service and FAQ validation;
  - unique web addresses, which never change after creation;
  - publish rules, ordering and deletion;
  - D1 loading with French fallback;
  - a corrupted company record;
  - the dashboard counts;
  - the one-time seed never undoing admin edits.
- **Browser test for Phase 8 (Playwright):** 40 checks pass, with no console errors. It runs the real admin and checks the public site after every change:
  - change the WhatsApp number and opening hours: they appear everywhere;
  - rename a service: the page changes immediately, at the same address;
  - an incomplete draft cannot be published;
  - create, publish, reorder and delete a service, with its FR/AR/EN pages and the quote-form entry;
  - add, move, hide and delete a FAQ question;
  - no horizontal overflow on a phone for all 7 admin screens and the Arabic pages.

  All test data was restored afterwards.
- **Earlier browser tests re-run:**
  - Phase 5 (projects): passes.
  - Phase 6 (reviews): passes.
  - Phase 7 (quotes): passes, 26/26. One selector in the test had to be scoped to the page content because of the new menu.

## Screenshots (`docs/phase-8/screenshots/`)

1. `01-tableau-de-bord.png`: the dashboard.
2. `02-entreprise-erreurs.png`: company form with validation messages.
3. `03-contact-horaires.png`: the opening hours appearing on the contact page.
4. `04-service-arabe.png`: editing a service in Arabic.
5. `05-services.png`: the services list.
6. `06-faq.png`: the FAQ list.
7. `07-mobile-tableau-de-bord.png`: the dashboard on a phone.
8. `08-mobile-entreprise.png`: the company form on a phone.

## For you to decide (not blocking)

- **Draft services:** "Pompe à chaleur", "Bilan énergétique" and "Réfrigération" are still drafts without text. You can complete and publish them from Admin → Services if you offer them, or delete them.
- **Official details:** address, opening hours, ICE and RC can now be entered in Admin → Entreprise once you have the official values.
- **Facebook:** the link is still the temporary `share/…` URL. Replace it with the page's permanent address in Admin → Entreprise.
