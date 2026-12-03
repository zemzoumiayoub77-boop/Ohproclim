# Phase 11: search engines and speed

Branch: `v2/phase-11`. Nothing is deployed and nothing was changed on the live site, Firebase or DNS.
The details are in `docs/SEO_PERFORMANCE.md`.

## Summary

| | Before | After |
| --- | --- | --- |
| Sitemap | none (old site: 1 page + anchors) | `/sitemap.xml`: 72 addresses (8 pages + 6 services + 10 projects, × 3 languages), with their language versions, updated from the database |
| robots.txt | none | admin and APIs excluded; any address other than www.ohproclim.com fully blocked |
| Structured data | none | company, website, services, FAQ, breadcrumbs, from verified details only |
| Link previews | no image | 1200 × 630 sharing image; a project's own photo on project pages |
| Old-site links | — | 301 redirects (old page, old photos, logo, `ohproclim.com` → `www`) |
| Speed, home (mobile) | 96, LCP 2.8 s | **100**, LCP 1.6 s |
| Speed, projects page (mobile) | **81**, LCP 5.2 s | **93–98**, LCP 2.4–3.3 s |
| Accessibility, home | 96 | **100** |

## What was done

### 1. Photos are resized again (regression from Phase 8)

**What Lighthouse found:**
- Since every page became server-rendered in Phase 8, the site sent its photos **unresized**.
  - The hero was a 1600 px JPEG.
  - The 68 px logo was a **182 KB PNG**.

**The fix:**
- **New `scripts/build-images.mjs`, run before every build:**
  - makes WebP copies in the needed widths (hero 24–82 KB, logo 3–8 KB), cached for a year;
  - also makes the sharing image.
- **New `StaticImage` component:** the 5 places that used Astro's image component now use it.
- **Safeguards (tests):**
  - no page may use Astro's image component again;
  - the list of generated files must match the settings (`npm run check:images`).

### 2. Project photos: card copies 800 px **wide**

The projects page was slow on phones because of the card copy rule:
- **The rule:** the card copy was "800 px on the long side".
- **The effect:** a portrait photo got a card only 600 px wide, so phones downloaded the full photo instead.
- **The new rule:** the card is **800 px wide**.
- **Where it applies:** the admin's photo compression, the server check and the legacy migration all follow it.
- **Local data:** the 13 local legacy cards were regenerated. Each was checked against its full photo, and the private and public copies are identical.
- **Production:** it has no photos yet, so nothing to redo there.

**Also on the projects page:**
- The first card loads first.
- Image sizes match the real card widths.

### 3. Search engines

**Pages and redirects:**
- **New `/sitemap.xml` and `/robots.txt`**, as described in the summary table.
- **Old addresses:** permanent redirects for the old site's addresses (`/index.html`, `/realisations/*.jpeg`, `/types/*.jpg`, `/logo.jpeg`).
- **`ohproclim.com` → `https://www.ohproclim.com`:** same path, decision D6. It takes effect when DNS points to the new site in Phase 14.

**Structured data:**
- **Built from:** only the details entered in Admin → Entreprise.
- **Address and ICE:** added automatically once filled in; omitted today (D7).
- **Never included:**
  - opening hours in machine format (they are free text);
  - a self-made star rating;
  - founding year, cities or 24/7 (D1);
  - client names (D3).

**Social sharing image:** the rooftop photo with the logo, no text, so it suits all three languages.

**Text fixes:**
- The reviews page descriptions were lengthened in AR and EN (FR adjusted to match).
- A project without a summary now gets a proper description instead of only "title, city".

### 4. Accessibility

- **Logo link name:** it now matches its visible text ("O&H PRO CLIM, Accueil").
- **Service card numbers:** a darker grey, so they reach the contrast level.

### 5. Corrected documentation

`docs/audit/CLOUDFLARE_FREE_PLAN_VERIFICATION.md` still said marketing pages were static files and so did not count toward the Worker quota. That stopped being true in Phase 8, when every page became server-rendered. The doc now says every page view is one Worker request (100,000/day free).

`docs/SEO_PERFORMANCE.md` has the numbers and the reasons for **not** adding an edge cache:
- it would not reduce Worker requests;
- it would delay the director's changes;
- the site is far below every limit.

## Tests

- **Static checks:** `npm run check` reports 0 errors, 0 warnings and 0 hints.
- **Unit tests:** `npm test` passes **175 tests**, 15 of them new:
  - **sitemap:** languages, alternates, dates; drafts never listed; escaping;
  - **robots.txt:** real domain vs. any other address;
  - **redirects:** old addresses and `ohproclim.com` → `www`;
  - **company data:** verified fields only; address and ICE added when filled; no fake social links;
  - **breadcrumbs, service, FAQ data;**
  - **JSON-LD:** cannot break out of its script tag;
  - **images:** list of generated images up to date; no use of Astro's image component; sharing image 1200 × 630;
  - **card rule:** the new card width.
- **Site-wide "no raw HTML" rule:** it now allows exactly one pattern, the structured-data tag, whose content is escaped and tested.
- **New site crawl:** **1,553 checks** on all 72 sitemap addresses, all passing:
  - **each page:**
    - status 200, correct language and direction;
    - title and description present and unique within the language;
    - canonical address equal to the sitemap address;
    - language links identical to the sitemap;
    - exactly one main heading;
    - every image has a description;
    - structured data valid and of the expected type;
    - no forbidden claim;
    - sharing image present;
  - **plus:** robots.txt (both cases), every redirect, the 404 page, and the cache headers and sizes of the generated photos.
- **Earlier browser tests re-run, all passing:**
  - Projects (Phase 5): 21 checks.
    - **Updated for the new card rule:** card width ≤ 800 px.
    - **Leftover test data:** its first run, before that update, left one test project. It was deleted afterwards.
  - Reviews: 12 checks.
  - Quotes: 26 checks.
  - Admin (Phase 8): 39 checks.
  - Photo storage (Phase 10): 40 checks.
  - Content Security Policy check: no blocked script or style.
- **Security:**
  - Access locked: **677 checks**;
  - admin signed in: **44 checks**;
  - bundle and page scan: clean (29 files, 15 pages).
- **Local data:** back to 10 projects, 13 photos, 6 published services, 6 FAQ entries, 1 review and no quote requests. The storage check reports everything in order.

## Free-plan impact

- **No new service and no new cost.**
- **Sitemap and robots.txt:** one Worker request each when a search engine reads them.
- **Generated photos:** static files, free and not counted. There are 19 files, about 0.8 MB in total; the static-file limit is 20,000 files.

## Screenshots (`docs/phase-11/screenshots/`)

1. `01-accueil-bureau.png`: home page, desktop, with the new photos and logo.
2. `02-bandeau-contact.png`: contact band (background photo now 28–85 KB depending on the screen, instead of the 1600 px original).
3. `03-accueil-mobile-ar.png`: Arabic home page on a phone.
4. `04-realisations-mobile.png`: projects page on a phone.
5. `05-sitemap.png`: the sitemap.
6. `06-image-partage.jpg`: the default sharing image.

## For the owner

**After launch** (Phase 14, your decision): Google Search Console and Bing Webmaster Tools (free), and a Google Business Profile once the address is confirmed. Search Console needs either a DNS record or a tag on the site; a DNS record would be explained and approved before it is added.

**Short texts:** a few service and project descriptions are short, mostly in Arabic and English. They work, but longer texts help in search results. The list is in `docs/SEO_PERFORMANCE.md`, section "After launch", point 4.
