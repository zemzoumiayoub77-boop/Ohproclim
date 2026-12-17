# v4 — Visual redesign: AI illustrative images, typography and balance

Branch **`v4/visual-balance`** (merged into `main` and deleted on 2026-12-17) (from `v3/premium-pwa`, which is live since
tag `deploy-2026-12-05-v3`). Nothing is deployed. Production, DNS, e-mail,
Firebase, Cloudflare data and `main` were not touched.

## 0. Status of the AI images

**All images are in (2026-12-05).** The owner generated them with Google
Gemini from the prompts in §3 and sent them in the conversation:
- 8 slots plus the heat pump;
- each one checked by eye: no visible watermark, text or legible logo
  (only tiny unreadable marks on two units); equipment technically
  credible (pipes run to the units, fan grilles, flush cassettes, natural
  hands);
- imported with `scripts/import-illustration.mjs`.

Sizes received:
- 1200 × 896 (4:3), cropped to 1195 × 896;
- hero 1376 × 768 (16:9), cropped to 1365 × 768.

On screens wider than 1365 px the hero is enlarged a little by the
browser. A 2400 px version would be sharper on large screens; it is
optional.

Page weight:
- hero 19–42 KB depending on the screen;
- service cards 7–35 KB each, lazy;
- company image 11–75 KB, lazy.

The images carry Google's invisible SynthID mark (not visible). Their use
is governed by Gemini's terms, which the owner accepted.

## 1. Image inventory (before, on the live v3 home page)

| Where | File | Size | Kind | Problem |
|---|---|---|---|---|
| Hero background | `src/assets/photos/rooftop-vrf-units.jpeg` | 1600×1200, 170 KB | Real company photo (rooftop VRF units) | Too low resolution for a full-width hero; rooftop, not a "premium" interior |
| L'entreprise (home) | `src/assets/photos/kitchen-extraction-ducting.jpeg` | 1599×899, 103 KB | Real photo (kitchen extraction) | A kitchen ducting job does not represent the company as a whole |
| Services 01, 02 | `photos/services/installation-…`, `maintenance-…` | 1200×1600 | Copies of photos of project *hotel-rabat-climatisation* | **Same photos as in Réalisations** |
| Services 03 | `photos/services/reparation-…` | 1204×1600 | Copy, project *site-industriel-rabat-armoire* | Same as Réalisations |
| Services 05 | `photos/services/climatisation-commerciale.webp` | 1200×1600 | Copy, project *commerce-kenitra-diffusion-air* | Same as Réalisations |
| Services 06 | `photos/services/ventilation.webp` | 720×960 | Copy, project *restaurant-casablanca-…* | Same as Réalisations; low resolution |
| Services 04 | — | — | Drawn SVG illustration | No picture |
| Bar under the hero ("Dernière réalisation") | Cover of the latest project (database) | — | Real project photo | **Shown twice**: also first in the projects grid |
| Projects grid | Project photos (database / R2) | — | Real | Kept |
| About page | `photos/ducting-wood-ceiling.jpeg` | 1600×1200 | Real | Kept (not on the home page) |
| CTA band | `photos/hotel-lounge-interior.jpeg` | 1600×1200 | Real, at 30 % opacity | Kept |
| Social sharing image | rooftop photo | 1200×630 | Real | Kept |

## 2. Replaced and new images

| Slot | Replaces | New file (`src/assets/illustrations/`) | Ratio, minimum width | Status |
|---|---|---|---|---|
| Hero background (technician installing an air conditioner) | rooftop photo | `hero-technicien-installation-climatisation.webp` | 16:9, ≥ 1600 px (2400 ideal) | ✓ added |
| L'entreprise (outdoor AC units, clearly visible) | kitchen photo | `entreprise-unites-climatisation-toiture.webp` | 4:3, ≥ 1200 px | ✓ added |
| 01 Installation | project photo | `service-installation-climatisation.webp` | 4:3, ≥ 1200 px | ✓ added |
| 02 Maintenance | project photo | `service-maintenance-climatisation.webp` | 4:3 | ✓ added |
| 03 Réparation | project photo | `service-reparation-climatisation.webp` | 4:3 | ✓ added |
| 04 Résidentielle | SVG drawing | `service-climatisation-residentielle.webp` | 4:3 | ✓ added |
| 05 Commerciale | project photo | `service-climatisation-commerciale.webp` | 4:3 | ✓ added |
| 06 Ventilation | project photo | `service-ventilation.webp` | 4:3 | ✓ added |
| Latest project (bar under the hero) | its photo (duplicate) | none: text link with an icon | — | Done |

If an image file is ever removed, its slot shows the previous picture (hero:
rooftop photo; L'entreprise: kitchen photo) or, for services, the labelled
drawn placeholder: **never a Réalisations photo**. The old service copies in
`src/assets/photos/services/` are no longer used by the site. They are
kept, not deleted, and the original project photos are untouched.

**Honesty:**
- Every AI image is described as an illustration in its alternative text, in
  all three languages ("image d'illustration", "صورة توضيحية", "illustrative
  image").
- (The visible note under the services was removed at the owner's request on
  5 December 2026; the alternative texts above still say "illustration".)
- No AI image is used in Réalisations. The tests check that the services
  never use project photos.

## 3. Prompts

The exact text is in `src/content/illustrations.json`. Each image uses its
own prompt, then the shared style, then the negative prompt.

**Shared style (add after each prompt):**
> Professional corporate architectural photography for a premium HVAC company, full-frame camera, natural soft daylight with subtle warm architectural lighting, clean neutral colour grading with cool white, navy and light blue tones, realistic, sharp, high detail, technically accurate and correctly installed HVAC equipment, tidy professional environment, no text, no letters, no logos, no brand names, no watermark.

**Negative (where the tool allows it):**
> text, letters, numbers, logo, brand name, watermark, signature, futuristic, sci-fi, neon, cartoon, illustration, CGI look, distorted or impossible equipment, floating units, tangled cables, deformed hands, extra fingers, distorted faces, dirty, cluttered, low quality, blurry

**A. Hero, 16:9 wide (owner's request: a technician installing an air conditioner):**
> Wide-angle photograph of a professional HVAC technician in a clean navy blue work uniform, standing on a stepladder and installing a modern white wall-mounted split air conditioner (or a ceiling cassette unit) in a bright, elegant modern commercial interior, hands on the unit, insulated copper refrigerant pipes neatly routed, organised tools, sophisticated architectural lighting and large windows. The technician and the air conditioner are on the right third of the frame; the left 45 % of the image is calm, softly lit and uncluttered (negative space for website text). Wide 16:9 composition, realistic, technically correct installation.

**B. L'entreprise, 4:3 (owner's request: air-conditioning equipment clearly visible):**
> A row of modern white outdoor air-conditioning units (VRF condensers with fan grilles) neatly installed on a clean, well-organised rooftop of a modern building, insulated refrigerant pipes running in tidy cable trays, under a clear blue sky in bright morning light, slight low angle, premium corporate architectural photograph clearly showing professional air-conditioning equipment. 4:3 landscape composition, no people.

**C1. Installation:**
> Two professional HVAC technicians in navy work uniforms installing a modern white wall-mounted split air conditioner indoor unit on a mounting plate in a bright, freshly painted room, one checking the level with a spirit level, the other holding the unit, neatly wrapped insulated copper refrigerant pipes and condensate drain running to the wall, protective sheet on the floor, tidy tools. Realistic and technically credible installation, 4:3 landscape composition.

**C2. Maintenance:**
> Close-up of an HVAC technician wearing nitrile gloves carefully removing and inspecting the washable air filter of a wall-mounted air conditioner with its front panel open, clean evaporator coil fins visible, soft brush and coil cleaner spray on a clean cloth, bright interior with soft daylight, preventive maintenance, meticulous and clean work. 4:3 landscape composition.

**C3. Réparation:**
> HVAC technician kneeling next to an outdoor air-conditioning condenser unit with its side service panel removed, diagnosing the system with a digital refrigerant manifold gauge set connected to the service valves and a clamp multimeter on the electrical terminals, organised tool bag, rooftop or building courtyard in daylight, focused professional repair and diagnostic work, realistic equipment. 4:3 landscape composition.

**C4. Climatisation résidentielle:**
> Elegant modern living room with a discreet, slim white wall-mounted air conditioner neatly integrated high on a light wall above a low wooden console, no visible pipes, comfortable neutral sofa, natural materials, large window with soft daylight and sheer curtains, calm and refined residential atmosphere, interior design magazine quality. 4:3 landscape composition, no people.

**C5. Climatisation commerciale:**
> Modern open-plan office or upscale hotel lounge with a white suspended ceiling fitted with several evenly spaced four-way ceiling cassette air conditioners of a VRF system, clean linear lighting, glass partitions, contemporary furniture, bright natural daylight, empty of people, premium commercial interior photograph. 4:3 landscape composition.

**C6. Ventilation:**
> Clean professional ventilation installation in a commercial building technical space: large galvanized steel rectangular and circular air ducts neatly suspended from the ceiling with threaded rods, an air handling unit with heat recovery, flexible connections, dampers, insulated sections, bright even lighting, orderly and technically accurate, no people. 4:3 landscape composition.

**Checklist before accepting an image:**
- no text, logo or watermark anywhere, including on the units;
- pipes run to the unit;
- the outdoor unit has a fan grille;
- the cassettes sit flush in the ceiling;
- hands and faces are natural;
- the colour grading matches the other images.

The hero must keep its calm area on the left. On the Arabic page the hero
is mirrored automatically, so the text side stays calm.

## 4. Design changes

**Typography:** one scale for the whole site, fluid with `clamp()`
(`src/styles/global.css`). Sizes at 360/390 px → 1440 px:

| Element | Before | After |
|---|---|---|
| Hero title (`text-display`, condensed capitals) | 48 → 100 px | 34 → 61 px (64 max) |
| Inner-page titles (`PageHero`) | 44 → 80 px | same scale as the hero |
| Section titles (`text-h2`) | 38 → 64 px | 32 → 46 px |
| Service card titles (new `text-card-title`, normal case, bold) | 30–48 px condensed capitals | 18 → 22 px |
| Lead text (`text-lead`) | 17 → 20 px | 16 → 18 px |
| Body text in cards | 15 px | 15 px |
| Arabic hero / section titles | 36 → 64 / 28 → 44 px | 30 → 48 / 26 → 36 px |

Condensed capitals are kept only for the hero and section titles.

**Hero (home):**
- full-width background image, with the focal point set per image;
- start-side gradient for contrast, flat dark overlay on phones;
- height 672 px at 1280–1440 px, 512–533 px on tablets, 547–607 px on phones (was up to 928 px);
- title, one-sentence lead, **Demander un devis** (ember), **WhatsApp** and
  **Appeler** buttons. The call button dials the WhatsApp number
  (owner's request). On phones, the quote button is full width with WhatsApp
  and Appeler side by side under it; the phone line with the number shows
  from tablets up;
- the cities and the latest project moved to a slim bar under the hero, as a
  text link with no duplicate photo.

**L'entreprise:**
- two columns (5/7), with the image at 4:3 sized to the short text;
- no rotated decorative frame and smaller rounded corners.

**Services (home, /services, and "other services" on each service page):**
- one card per service: image 16:9 (2:1 on phones), number, title,
  3-line summary and "En savoir plus";
- the whole card is a link, with a subtle lift and image zoom on hover;
- 3 columns on computers, 2 on tablets, 1 on phones;
- the image takes 42–51 % of the card (up to 53 % in Arabic, where the summaries are shorter);
- the old editorial blocks (34 rem tall photos, 48 px titles) and the
  older `ServicesGrid` / `ServiceCard` are removed.

**Spacing:**
- sections reduced from 96/128 px to 64/96 px vertical padding;
- heading-to-content gap reduced from 56 to 40 px.

**Bug fixed:** horizontal overflow at 360–390 px caused by the latest-project
card. It was also present on the live site.

**Owner's changes (v4b, 5 December 2026):**
- header: the top contact bar (phones, e-mail, social icons) is removed; the
  phone, e-mail and social links remain in the footer, the contact page, the
  phone menu and the WhatsApp button;
- home: the "Chantiers récents / Dernière réalisation" bar and the scrolling
  services strip under the hero are removed;
- services: the note about illustrative images is removed;
- home reviews: the "Laisser un avis" button is replaced by the form itself
  (fields shown directly, under the latest reviews; it also shows when there
  are no reviews yet). After sending, the visitor goes to the reviews page,
  which shows the thanks and the new review;
- home Réalisations: up to 6 projects in cards of one size with a 3:2 photo
  (about 374 × 249 px on computers instead of a 32 rem tall first photo):
  3 per row on computers, 2 on tablets, and a row that scrolls sideways on
  phones (cards 78 % of the screen width). The /projects page is unchanged.

## 5. How to add the images

1. Generate each image with the prompts in §3. Sizes: hero 16:9 at 2400 px
   wide if possible (at least 1600); the others 4:3 at 1600 px wide (at least
   1200). Free options for you: ChatGPT (GPT image), Google Gemini (Imagen),
   Microsoft Designer / Bing Image Creator. Read each tool's terms for
   commercial use.
2. **Simplest:** send the 8 files in this conversation, named after their
   slot. I will check each one (technical credibility, no text or logos),
   import it, test and screenshot.

   Or do it yourself:
   ```
   node scripts/import-illustration.mjs hero ~/Downloads/hero.png
   node scripts/import-illustration.mjs service-ventilation ~/Downloads/ventilation.jpg
   …
   node scripts/import-illustration.mjs --list      # ✓ / ✗ for each slot
   node scripts/build-images.mjs                    # page sizes (WebP 400–2400 px)
   git add src/assets/illustrations src/assets/images.json
   ```
   The import tool crops from the centre to the right ratio, reduces the size
   (never enlarges), removes metadata and saves a WebP. To move an image's
   focal point, change `position` in `src/content/illustrations.json`.
3. Run the tests (`npm run test:e2e -- visual design sweep`), then follow the
   usual deploy (`docs/DEPLOYMENT.md` §B11). `check-production` lists any
   missing image.

**Performance:**
- WebP at 4–5 widths with `srcset`/`sizes`, file names with a hash and
  cached for a year;
- the hero image loads first (`fetchpriority=high`, eager); every image below
  the fold is lazy;
- all images have width and height (no layout shift);
- no external hotlinking: every file is served by the site;
- no AVIF: the existing pipeline is WebP-only and every current browser shows
  WebP.

## 6. Tests (2026-12-05, this branch)

| Check | Result |
|---|---|
| `astro check`, `tsc -p tests` | 0 errors |
| Unit tests | 237 passed (24 files): 232 existing + 5 new (`tests/illustrations.test.ts`) |
| **New `e2e/visual.cjs`**: home in FR/AR/EN at 1440, 1280, 768, 390 and 360 px | **744 checks, 0 problems**, run twice: with the fallbacks, and with 8 temporary test pictures in the slots (deleted afterwards) to test the image path, focal point and Arabic mirroring. It checks title sizes and line counts, hero height and buttons visible, WhatsApp button not covering them, company image ratio and weight, service images same ratio and 38–54 % of the card, no overflow, no broken image, width/height set, lazy below the fold, hero high priority. |
| Full browser suite (`npm run test:e2e`, 16 suites) | see `docs/v4/TEST_RESULTS.txt` |

Measured values per page and width: `docs/v4/visual-metrics.json`.

Screenshots: `docs/v4/` (hero, L'entreprise, services, projects at 1440 px;
hero, L'entreprise, services at 390 and 360 px; services at 768 px; Arabic hero
and services), **with the final images**.

## 7. Remaining

1. Optional: a sharper hero (2400 px wide) from the same Gemini conversation.
2. Re-measure Lighthouse on the preview, now with a larger hero image (the
   hero now covers the full width).
3. Owner approval, then deploy as usual.

**Heat pump:** `service-pompe-a-chaleur.webp` is in place. It shows only if the
"Pompe à chaleur" service (a draft today) is published in admin › Services.
