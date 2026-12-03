# Phase 13: testing everything

Branch: `v2/phase-13`. Nothing is deployed and nothing was changed on the live site, Firebase or DNS.
How to run the tests, and what each one proves: **`docs/TESTING.md`**.

## Summary

| | Result |
| --- | --- |
| Unit tests | **190 passed**: 2 new, on database migrations |
| Browser suites (`npm run test:e2e`) | **13 / 13 passed**, ~4 min. They also run on every push (CI), on a fresh copy of the site |
| Same pages in Safari's engine (WebKit) and Firefox (CI) | **passed**: sweep (~2,600 checks) and CSP in each |
| Whole-site sweep | 72 pages × phone / tablet / desktop: **2,595 checks, 0 problems** |
| Admin locked without Cloudflare Access | **727 checks**: every admin page and API, every method |
| Spam (robot-style requests) | **15 checks**: nothing stored |
| Lighthouse, 10 pages in FR/AR/EN (mobile) | Performance 94–100, Accessibility 96–100, Best practices 96–100 |
| Critical problems found | **1, fixed**: in Arabic, the customer's phone number appeared in reverse order on the quote confirmation |

## What was done

### 1. The browser tests are now part of the project

Until Phase 12, the browser tests were scripts on the development machine only. They are now in the repository (`e2e/`), with one command, `npm run test:e2e`, which:
1. builds the site;
2. creates an **empty** database and storage in a temporary folder;
3. loads the migrated content (10 projects, 13 photos, services, FAQ);
4. starts two local servers:
   - **open**: the admin is reachable, to test what the director does;
   - **locked**: set up like production, with the anti-robot check always failing, to test what a stranger or a robot cannot do;
5. runs every suite, and prints a summary.

The developer's own data is never touched. GitHub runs the same command on every push (free: the repository is public).

### 2. Coverage of the Phase 13 list

| Requested | Where it is tested | Result |
| --- | --- | --- |
| FR / AR / EN | `sweep` (every page in each language: `lang`, titles, language switcher → same page), `seo`, unit tests (every text exists in the 3 languages) | ✓ |
| Arabic right-to-left | `sweep` (`dir="rtl"` on every Arabic page, layout on 3 screen sizes), `admin` (Arabic fields right-to-left), `quotes` (new: phone number order on screen) | ✓ after fix §3 |
| Responsive | `sweep`: 360 / 768 / 1366 px, no horizontal scrolling, phone menu. Admin pages on a phone (`admin`, `media`, `projects`) | ✓ |
| Projects | `projects`: create, validate, edit, cover, order, publish (visible at once in 3 languages), unpublish, delete | ✓ |
| Photo uploads | `projects`, `media`: wrong type and too-small photos refused; phone photo rotated, resized, GPS removed; draft photos private | ✓ |
| Deletion | photo (with confirmation), project (all files removed), review, quote, service, FAQ | ✓ |
| Reviews | `reviews`: FR/AR form, published at once, shown as plain text, hide / show / delete | ✓ |
| Spam | `spam` (**new**): forged origin, honeypot, links, oversized, malformed, failed anti-robot check, missing token, rate limit. Nothing stored | ✓ |
| Quote requests | `quotes`: validation, photo compression, confirmation, admin follow-up | ✓ |
| WhatsApp | `quotes`: message prefilled with the request (FR/AR), company number. `sweep` (**new**): **every** WhatsApp / phone / e-mail link of the site matches the details saved in the admin. `admin`: changing the number changes every link | ✓ |
| Admin authentication | `security-locked`: every admin page and API refused without a valid Cloudflare Access sign-in (also forged tokens). Unit tests on token checks | ✓ (real Access login: Phase 14) |
| Unauthorized API access | `security-locked`, `security-open` (other sites, no Origin, odd ids) | ✓ |
| Migrations | Fresh database: CI and every test run. **New**: a database holding data, upgraded one migration at a time, ends identical to a fresh one with no row lost. Migrations numbered without gaps | ✓ |
| SEO | `seo` (~1,550 checks), unit tests, Lighthouse | ✓ |
| Production build | `npm run build` on every push; `bundle` (no secret in browser files); `npm run check:prod` refuses to deploy until the Phase 14 settings exist | ✓ |

Also checked:
- **Keyboard:**
  - the first Tab shows "skip to content", which works;
  - every element reached with Tab shows the focus;
  - tested in French, Arabic and English.
- **Content Security Policy:** 15 pages, no blocked resource; every interactive part starts.
- **Outside requests:** none, except Cloudflare Turnstile.
- **Error pages:** translated, not indexed.

### 3. Problem found and fixed

**Arabic quote confirmation: the phone number was shown in reverse order** (critical: a customer checking the number would think it was wrong).

![Fixed confirmation](screenshots/04-ar-devis-confirmation-whatsapp.png)

- **Cause:** the number was inserted into an Arabic sentence as plain text, and the browser's right-to-left rules reordered its groups of digits. "+212 7 01 02 03 04" appeared as "04 03 02 01 7 212+".
- **Fix:** the number is now marked as left-to-right with invisible Unicode marks (`QuoteForm.astro`).
- **Test:** a new check measures the position of "+212" and of the last digits **on screen**. It fails without the fix and passes with it.
- **Other places:** the other phone numbers (header, menu, footer, contact and home pages) were already marked left-to-right in the page itself.

### 4. Checked and not a problem

| Finding | Why it is not a problem |
| --- | --- |
| Lighthouse "contrast" on the Arabic home page (logo over the photo) | Lighthouse cannot see the photo and assumes a white background. Measured on the rendered page: at least **5.7 : 1** in Arabic and **4.0 : 1** in French; 3 : 1 is required for this large bold text |
| Lighthouse "errors in console" on contact and reviews pages | The Cloudflare Turnstile script cannot be downloaded in this sandbox (no Internet). With Turnstile replaced by a local stand-in, the `csp` and `sweep` suites see no error |
| Lighthouse SEO 69 locally | `robots.txt` deliberately blocks every address except www.ohproclim.com (Phase 11) |
| Header logo dark for 0.3 s when the phone menu opens | The header fades to white in 300 ms. The logo switches at once, so during the fade it is briefly dark on the photo. It is readable once the fade ends (checked). Cosmetic, not changed |

### 5. One unexplained failure (Firefox, CI)

On the first CI run with Firefox, the Firefox sweep failed once, after 22 seconds.
- **Its log was lost:** CI skipped hidden folders when saving test results. That is fixed now (`include-hidden-files`), and the runner now prints the end of a failed suite's log.
- **Since then:** the following CI runs passed in Firefox, and the cause has not been seen again.
- **Assessment:** Chromium and WebKit never failed. This looks like an intermittent test-timing issue rather than a site problem, but that is not proven.
- **If it happens again:** the reason will now be visible in the CI log.

### 6. Do the tests catch problems?

A fault was planted on purpose in the FAQ page: an image without alt text and an element wider than the screen. The sweep reported it in all 3 languages and on every screen size (21 problems), then passed again once the fault was removed. The new phone-number check was tested the same way (§3).

## Lighthouse (mobile, local server)

| Page | Performance | Accessibility | Best practices | LCP | CLS |
| --- | --- | --- | --- | --- | --- |
| /fr/ | 100 | 100 | 100 | 1.6 s | 0 |
| /ar/ | 97 | 96* | 100 | 2.3 s | 0 |
| /en/ | 100 | 100 | 100 | 1.6 s | 0 |
| /fr/realisations/ | 94 | 100 | 100 | 3.1 s | 0 |
| /ar/projects/hotel-rabat-climatisation/ | 95 | 100 | 100 | 2.6 s | 0.001 |
| /en/services/air-conditioning-installation/ | 100 | 100 | 100 | 1.4 s | 0 |
| /fr/contact/ | 100 | 100 | 96* | 1.5 s | 0 |
| /ar/reviews/ | 97 | 100 | 96* | 2.3 s | 0.002 |
| /en/faq/ | 100 | 100 | 100 | 1.4 s | 0 |
| /fr/a-propos/ | 100 | 100 | 100 | 1.5 s | 0 |

\* See §4: both are measurement artifacts.

## Screenshots

| | |
| --- | --- |
| ![Arabic home, phone](screenshots/01-ar-telephone-accueil.png) | ![Arabic menu, phone](screenshots/02-ar-telephone-menu.png) |
| ![French menu, phone](screenshots/03-fr-telephone-menu.png) | ![Arabic project page](screenshots/05-ar-realisation-publiee.png) |

## Not testable before Phase 14

These need the Cloudflare account and the real domain. They are on the Phase 14 checklist:
- the real Cloudflare Access login (e-mail code);
- the real Turnstile widget;
- the public photo domain;
- HTTPS;
- the weekly backup in production;
- a final check on a real Android phone and a real iPhone.
