# Search engines and speed

How the site helps Google and other search engines, how link previews work, and how the site stays fast. Set up in Phase 11.

## 1. What search engines see

| Address | What it is |
| --- | --- |
| `/sitemap.xml` | The list of every public page in French, Arabic and English, built from the database on each request. A project or service appears as soon as it is **published** and disappears when it is unpublished or deleted. Drafts, the admin and the APIs are never listed. Each page lists its other languages, and the date of the last change for projects and services. |
| `/robots.txt` | On `www.ohproclim.com`: everything may be crawled except `/admin` and `/api/`, plus the sitemap address. **On any other address** (local tests, a preview), crawling is refused, so a copy of the site is never indexed. |

**On every page:**
- a title and a description;
- the canonical address (`https://www.ohproclim.com/...`);
- links to the same page in the other two languages (`hreflang`), with French as the default;
- Open Graph tags for link previews (Facebook, WhatsApp, LinkedIn…).

The 404 page is marked `noindex`.

### Structured data (JSON-LD)

Machine-readable descriptions that search engines can use. **They are built only from details the director has entered in Admin → Entreprise**, and never from invented data.

| Page | Data |
| --- | --- |
| Home | The company (`HVACBusiness`): name, address of the site, logo, sharing image, main phone, every phone as a contact point, email, Instagram and Facebook links, area served: Morocco. Plus the website (`WebSite`). |
| Contact | The company, as above |
| Each service | The service (`Service`), linked to the company |
| FAQ | The questions and answers (`FAQPage`) |
| Every page except home | The breadcrumb trail (Home › Section › Page) |

**Added automatically once the director fills them in:**
- **the address** (Admin → Entreprise);
- **the ICE number**.

While they are empty, they are left out (decision D7).

**Deliberately left out:**
- **Opening hours:** the director writes them as free text, which cannot be turned into the strict machine format without guessing. They still appear on the contact page.
- **A star rating from the site's own reviews:** Google does not accept ratings that a business collects about itself on its own site.
- **The legacy claims removed in Phase 0:** founding year, list of cities, 24/7 (decision D1).
- **Client names** (decision D3).

**Note:** Google shows the company's address and opening hours in its results mainly through a free **Google Business Profile**, not through the website. Once the address is confirmed, creating that profile is the most useful local-search step. It is outside this project and is the owner's decision.

### Old-site addresses

The old site (GitHub Pages) was a single page. Its addresses redirect permanently (301) so that links and search rankings carry over:

| Old address | New address |
| --- | --- |
| `/index.html` | `/fr/` |
| `/realisations/<photo>.jpeg` | `/fr/realisations/` |
| `/types/<photo>.jpg` | `/fr/services/` |
| `/logo.jpeg` | `/icon-512.png` |
| `ohproclim.com/...` (without www) | `https://www.ohproclim.com/...` (same path, decision D6) |
| `/` | the visitor's language (`/fr/`, `/ar/` or `/en/`); 302, because it depends on the browser |

The old `/#services`, `/#faq`… links land on `/`, which leads to the home page.

The old `/admin/` address is now the new protected administration.

**Phase 14 note:** the redirect from `ohproclim.com` to `www` only works once `ohproclim.com` points to the Worker. That is a DNS step, explained and approved before it is done. A Cloudflare redirect rule (free) can do the same job.

## 2. Link previews

**Default sharing image:** `public/_img/og-default-*.jpg`, 1200 × 630 JPEG.
- **Made from:** the rooftop photo, with the O&H logo on a white tile.
- **No text on it:** it works in all three languages and makes no claim.
- **Changing it:** edit `OG` in `scripts/build-images.mjs`.

**Project pages:** the first photo of the project is shared first, with the default JPEG as a second image. Some apps (notably WhatsApp) do not always show WebP photos; they can fall back to the second image.

Every image tag gives its size, type and description.

## 3. Photos and speed

**The problem found in Phase 11:**
- Since Phase 8, every page is rendered on request.
- On such pages, Astro's image component no longer resizes photos: it sent the original files.
  - The hero image was a 1600 px JPEG.
  - The 68 px logo was a 182 KB PNG.

**The fix: `scripts/build-images.mjs`.** It runs automatically before every build.
- **What it makes:** WebP copies of the site's own photos in the widths the layout needs, stored in `public/_img/`. The browser picks the right width for the screen.
- **File names:**
  - each name contains a fingerprint of the photo and its settings, so the files can be cached for **1 year** (`public/_headers`);
  - a changed photo gets a new name, so visitors never see an old version.
- **Committed:** the list of files, `src/assets/images.json`.
- **Not committed:** the files themselves; every build recreates them.
- **Check:** `npm run check:images` (also a unit test) fails if that list is out of date.
- **Changing a site photo:**
  1. Replace the file in `src/assets/photos/`, keeping the same name.
  2. Run `node scripts/build-images.mjs`.
  3. Commit `src/assets/images.json`.

**Project photos (uploaded in the admin):**
- **Rule change in Phase 11:** the small "card" copy of each photo is now **800 px wide** (it was "800 px on the long side").
  - Cards are cropped landscape boxes, so a portrait photo needs its width, not its height.
  - Before, phones downloaded the full 1600 px photo for portrait projects.
- **Where the rule applies:** the admin's in-browser compression, the server check and the legacy migration.
- **Local test copies** were regenerated.
- **Production:** no photo exists there yet.

**Other changes:**
- The first project card on the projects page is loaded first (`fetchpriority="high"`).
- Image `sizes` now match the real card widths.

### Measured (Lighthouse 12.8, mobile simulation, local Worker)

| Page | Before Phase 11 | After |
| --- | --- | --- |
| `/fr/` | Performance 96, LCP 2.8 s, Accessibility 96 | **100**, LCP 1.6 s, Accessibility **100** |
| `/ar/` | (measurement failed) | **97**, LCP 2.3 s |
| `/en/` | | **100**, LCP 1.6 s |
| `/fr/realisations/` | **81**, LCP 5.2 s, about 1 MB of oversized images | **93–98**, LCP 2.4–3.3 s |
| Service page | 100 | 100, LCP 1.4 s |
| Project page | | 99, LCP 2.0 s |
| `/fr/contact/` | 100 | 100 |

**How to read these results:**
- **Layout shift (CLS):** 0 on every page. **Blocking time (TBT):** 0 ms everywhere.
- **Variation between runs:** results vary by a few points because of the simulated slow network.
- **Arabic accessibility (96):** it reports one false alarm. The white logo text over the dark hero photo is measured against a white background, because the tool cannot see the photo.
- **Contact "best practices" (96):** the anti-spam widget cannot load in the test sandbox.
- **SEO score locally:** it shows 69 because the local robots.txt correctly blocks crawling. Before that rule existed, every SEO check scored 100.

## 4. Free-plan limits (no edge cache, on purpose)

| Limit (Workers Free / D1 Free) | Use by this site |
| --- | --- |
| **100,000 Worker requests / day** | Each **page view** is one request. Photos, styles, scripts and fonts are static files: free and not counted. Project photos come from R2 (`media.ohproclim.com`): not counted either. |
| **5 million D1 rows read / day** | A page reads the company details, the published services and, depending on the page, the FAQ, a few projects and reviews. **Estimate:** 20 to 60 rows per page view today, and a few hundred for the projects page if the company publishes 100+ projects. Estimated from table sizes, because local D1 does not report rows read; to be checked in the Cloudflare dashboard after launch. |
| 100,000 D1 rows written / day | Only admin changes, quote requests and reviews. |

**What this means:** the site can serve tens of thousands of page views per day before reaching a limit, and the first limit would be Worker requests, not D1.

**Why no edge cache:**
- Caching pages at Cloudflare's edge would save D1 reads.
- It would **not** save Worker requests, because the Worker still runs to answer from the cache.
- It would make the director's changes appear minutes late.
- At this traffic level that is a cost with no benefit.

**When to revisit:** if the Cloudflare dashboard ever shows more than half of a daily limit in use.

**If a limit is reached:**
- **Worker requests:** pages show Cloudflare error 1027 until 00:00 UTC.
- **D1 reads:** until 00:00 UTC, pages fall back to the built-in services and company details, project and review lists come back empty, and individual project pages show an error.
- **Either way:** nothing is billed on the Free plan.

## 5. After launch (Phase 14, owner's decision)

**1. Google Search Console (free).**
- **Verify the site:** either a DNS TXT record (a DNS change, explained and approved first) or an HTML tag added to the site.
- **Submit the sitemap:** `https://www.ohproclim.com/sitemap.xml`.
- **The same for Bing Webmaster Tools (free).**

**2. Google Business Profile (free).** Possible once the address is confirmed.

**3. Check a few pages** with Google's Rich Results Test and the Facebook Sharing Debugger.

**4. Texts the director may want to lengthen.** The site check found these descriptions short (under about 60 characters). They are not errors, but longer texts help search results.
- **Services:**
  - the summary of "Réparation de climatisation" (all languages);
  - the Arabic/English summaries of "Climatisation résidentielle";
  - the Arabic summary of "Climatisation commerciale".
- **Projects:** the Arabic summaries of several projects.
- **Where to edit them:** Admin → Services and Admin → Réalisations.
- **Long project titles:** a few are cut off in Google's results (over about 65 characters with the city).
