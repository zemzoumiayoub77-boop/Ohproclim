# Design audit and v3 redesign (public website)

Branch `v3/premium-pwa`, December 2026. Starting point: the version live on
www.ohproclim.com since 2026-12-05 (tag `deploy-2026-12-05-design`, commit
`196c08d`), itself a rework of the first site's dark/cyan style.

Screenshots: `docs/v3/` (made by the automated browser tests, local test data).

## 1. What the audit found (version 196c08d)

| Area | Finding | Severity |
|---|---|---|
| Hero | Photo at 25 % opacity behind a dark gradient: the company's real rooftop VRF job was almost invisible. WhatsApp was the main button, the quote request was secondary (outlined). | Medium |
| Services | Six identical white cards with an icon, on the home page and on /services. No picture of the work at all. | High (the brief: "NOT six identical cards") |
| Projects | Uniform 3-column grid (3 projects on the home page). | Medium |
| Header | At widths between 1024 and 1279 px the full menu, the language switch and the quote button did not fit: the logo text was clipped ("O&H PRO CLI…"). Not caught by the tests (only 390 and 1366 px were checked). | Medium (bug) |
| Buttons | The quote button in the header was WhatsApp green, so the two main actions looked the same. | Low |
| Images | Legacy `types/*.jpg` from the first site: tiny and of unknown origin. Not usable. | — |
| Accessibility, performance, RTL | Already covered by tests (sweep 2,379 checks, CSP, Lighthouse in Phase 11). No regression found. | OK |

What was kept because it works: the Bebas Neue display titles (and IBM Plex
Sans Arabic in Arabic), the navy/cyan palette taken from the logo, the
reveal-on-scroll animations (already `prefers-reduced-motion` aware), the
quote form (all fields unchanged), the reviews, the FAQ and the footer.

## 2. Direction

"Premium corporate + modern editorial + technical elegance":

- **Palette from the logo**: navy (`navy-950…600`), white and light greys
  (`mist`), cyan accents (`ice`, from the snowflake/air side of the logo), and
  a restrained warm accent **ember** (`#c94f1c`, from the flame side of the
  logo), used for the single most important action: *Demander un devis*.
  White on ember-600: contrast 4.55:1 (WCAG AA).
- **Editorial rhythm**: large numbered blocks, hairline dividers, asymmetric
  grids, generous white space, photos of real jobs as the main material.
- **Honesty**: no invented figures, no stock photo presented as the
  company's work (the claims test `tests/claims.test.ts` still guards the
  texts).

## 3. What changed

| Section | v3 |
|---|---|
| Header | Ember *Demander un devis* button; WhatsApp stays in the top contact bar and the floating button, and is added in the phone menu. Full menu from 1280 px, menu button below. New automated check: the logo is never clipped at 1024, 1180, 1280, 1366, 1440 and 1536 px (FR/AR/EN). |
| Hero | The rooftop VRF photo at full strength over 62 % of the width (darkened on phones for legibility). Quote first, WhatsApp second. Under the text: **"Chantiers récents"** = the cities of the published projects, and **"Dernière réalisation"** = the latest published project with its photo. Both come from the admin data, nothing typed by hand. |
| Services (home and /services) | Editorial layout: the first two services as large picture blocks (7/5 columns), the others as a numbered list with a thumbnail. Each service has its own picture (see §4). Order and texts come from admin › Services; a service added later gets the illustration until a photo is added to the build (§4). |
| Service pages | The service picture at the top of the text, quote button first. |
| Projects (home) | Asymmetric 12-column grid: one large project (2 rows) + 2, then 2 side by side (5 projects). /projects keeps the regular grid (it can hold many projects). |
| CTA band, contact block | Quote first (ember), WhatsApp second. |
| About, reviews, contact, footer | Kept (already in the v2 style, all fields and data preserved). |

Animations: existing fade-up / reveal / zoom only, CSS transforms and
opacity (no layout animation), disabled with `prefers-reduced-motion`
(checked by the design suite with `reducedMotion: 'reduce'`).

## 4. Image sources (record)

Rule: real company photos first; licensed stock only if available and never
as a company project; otherwise a designed placeholder.

| Use | File | Source | Licence / rights |
|---|---|---|---|
| Hero | `src/assets/photos/rooftop-vrf-units.jpeg` | Company photo (first site, rooftop VRF units) | Owner's own photo, from the first site (renamed in Phase 2, `docs/phase-2/PHASE_2_REPORT.md`) |
| Installation de climatisation | `src/assets/photos/services/installation-climatisation.webp` | Project *hotel-rabat-climatisation*, photo 02 (technician on a ladder installing a unit) | Owner's own photo (published project) |
| Maintenance | `…/services/maintenance-climatisation.webp` | Project *hotel-rabat-climatisation*, photo 03 (open ceiling, units and ducts) | Owner's own photo |
| Réparation | `…/services/reparation-climatisation.webp` | Project *site-industriel-rabat-armoire*, photo 01 (technician at a cabinet unit) | Owner's own photo |
| Climatisation commerciale | `…/services/climatisation-commerciale.webp` | Project *commerce-kenitra-diffusion-air*, photo 01 (air diffusers and plenum) | Owner's own photo |
| Ventilation | `…/services/ventilation.webp` | Project *restaurant-casablanca-climatisation-gainable*, photo 01 (extraction ducting) | Owner's own photo |
| Climatisation résidentielle | none | **No real photo of a residential job exists yet.** Drawn SVG illustration (navy, grid, air-flow lines, house icon), visibly labelled **"Illustration"** and announced as such to screen readers. | Made for the site |
| Presentation, about, CTA | `src/assets/photos/*.jpeg` | Company photos (first site) | Owner's own photos |

Stock photos: none used. Licensed photo libraries (Unsplash) were looked at
from the build environment but could not be fetched (bot protection), and
none was needed: the company's own photos covered five of six services.

**To replace the residential illustration with a real photo** (recommended
as soon as the company has one of a home job): put the photo at
`src/assets/photos/services/climatisation-residentielle.webp`, add the line
`'service-climatisation-residentielle': { src: …, widths: [480, 720, 960, 1200], quality: 72 }`
in `scripts/build-images.mjs`, and deploy. The component switches to the
photo automatically. (A future improvement could make this an admin upload.)

The photos are reused from projects already published on the site; they are
the company's own work and are shown as such ("photo d'un chantier réalisé
par O&H PRO CLIM" in the alternative text).

## 5. Checks

| Check | Result |
|---|---|
| `e2e/design.cjs` (fonts, RTL, reveal, reduced motion, no-JS, header logo at 6 widths) | 91 checks, 0 problems |
| `e2e/sweep.cjs` (72 pages × viewports, overflow, focus visible, links, WhatsApp) | 2,397 checks, 0 problems |
| `e2e/csp.cjs` | 15 pages, 0 CSP errors |
| WebKit and Firefox (CI: sweep + csp) | see CI run of the branch |
| Phone, tablet, desktop screenshots | `docs/v3/` |

Not done: Lighthouse was not re-measured on the v3 pages. The hero image is
the same file and size as before (preloaded, `fetchpriority=high`), the new
service photos are lazy-loaded WebP in 4 widths, so no regression is
expected. Re-measure on the preview before going live (`docs/SEO_PERFORMANCE.md`).
