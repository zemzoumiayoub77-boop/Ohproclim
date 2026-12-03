# IMAGE_INVENTORY — O&H PRO CLIM (legacy site)

Audit date: 2026-12-03. All images below are **in the Git repository** (preserved in `backups/2026-12-03/legacy-site-main-1bdbb6d.tar.gz`).
Firestore was checked: **no image is stored in Firestore**. All 13 `realisations` documents reference repo paths, none hold base64 data. The old admin *could* store base64 JPEGs inside Firestore, but it was never used for that.

No duplicate files (MD5-checked). Total ≈ 2.3 MB.

## 1. Brand

| File | Format | Size (px) | Weight | Use | Notes |
|---|---|---|---|---|---|
| `logo.jpeg` | JPEG | 1280×959 | 50 KB | logo, favicon, apple-touch-icon, JSON-LD | ⚠️ JPEG on white, no transparency. **Request the original vector (SVG/AI/PDF) or a transparent PNG** from the director/designer. Favicon needs a square version. |

## 2. Projects (`realisations/`). Real job-site photos

| File | Size (px) | Weight | Orientation | Linked project | Proposed new key (R2) |
|---|---|---|---|---|---|
| hotel_meridien_marrakech.jpeg | 1200×1600 | 234 KB | portrait | Hôtel Le Méridien, Marrakech | `projects/<id>/hotel-marrakech-vrv-01.webp` |
| axa_kenitra.jpeg | 1600×1200 | 166 KB | landscape | AXA, Kénitra | `projects/<id>/bureaux-kenitra-01.webp` |
| hotel_the_view_bouznika.jpeg | 1600×1200 | 206 KB | landscape | Hôtel The View, Bouznika | `projects/<id>/hotel-bouznika-gainable-01.webp` |
| hotel_marriott_rabat.jpeg | 1200×1600 | 185 KB | portrait | Hôtel Marriott, Rabat (1/3) | `projects/<id>/hotel-rabat-01.webp` |
| hotel_marriott_rabat_2.jpeg | 1600×1200 | 226 KB | landscape | Hôtel Marriott, Rabat (2/3) | `projects/<id>/hotel-rabat-02.webp` |
| hotel_marriott_rabat_3.jpeg | 1200×1600 | 203 KB | portrait | Hôtel Marriott, Rabat (3/3) | `projects/<id>/hotel-rabat-03.webp` |
| lydec_rabat.jpeg | 1204×1600 | 109 KB | portrait | Lydec, Rabat | `projects/<id>/industriel-rabat-01.webp` |
| magasin_kenitra.jpeg | 1200×1600 | 140 KB | portrait | Magasin, Kénitra (1/2) | `projects/<id>/magasin-kenitra-01.webp` |
| magasin_kenitra_2.jpeg | 1200×1600 | 94 KB | portrait | Magasin, Kénitra (2/2) | `projects/<id>/magasin-kenitra-02.webp` |
| restaurant_marrakech.jpeg | 1599×899 | 100 KB | landscape | Restaurant, Marrakech | `projects/<id>/restaurant-marrakech-01.webp` |
| restaurant_casablanca.jpeg | 720×960 | 45 KB | portrait | Restaurant, Casablanca (1/2) | `projects/<id>/restaurant-casablanca-01.webp` |
| restaurant_casablanca_2.jpeg | 1200×1600 | 209 KB | portrait | Restaurant, Casablanca (2/2) | `projects/<id>/restaurant-casablanca-02.webp` |
| hotel_marrakech.jpeg | 1200×1600 | 264 KB | portrait | Hôtel, Marrakech | `projects/<id>/hotel-marrakech-01.webp` |

Observations:

- **Quality**: good enough for web (≥1200 px long side) except `restaurant_casablanca.jpeg` (720×960), usable for thumbnails/gallery only.
- **9 of 13 are portrait**: phone photos. The new **hero** needs a wide landscape image; only `axa_kenitra`, `hotel_the_view_bouznika`, `hotel_marriott_rabat_2` and `restaurant_marrakech` are landscape candidates. We recommend the director supply 2–3 good **landscape** photos (team at work, clean installation) for the hero/about sections.
- **Rights**: photos taken by the company on job sites are fine to use, but **visible client branding/signage** in a photo counts as a client reference. Review each photo before publication if the client name is not authorised.
- File names contain client brand names (`axa_`, `lydec_`, `marriott_`). The proposed new keys are neutral and descriptive (SEO-friendly, no trademark in the URL unless authorised).
- Conversion plan: WebP (quality ~80), max 1920 px long side for the full view, plus a ~800 px variant for cards; EXIF (GPS location!) stripped. To check at migration: the original phone photos may still carry GPS EXIF.

## 3. AC types (`types/`). Small illustrations

| File | Size | Weight |
|---|---|---|
| mono_split.jpg | 250×200 | 5 KB |
| multi_split.jpg | 250×200 | 9 KB |
| gainable.jpg | 250×200 | 10 KB |
| cassette.jpg | 225×180 | 7 KB |
| console.jpg | 250×200 | 4 KB |
| pac.jpg | 250×200 | 4 KB |
| armoire.jpg | 250×200 | 4 KB |
| vrv_vrf.jpg | 250×200 | 10 KB |

- ⚠️ **Too small** for a premium design (250 px wide; blurry on retina screens).
- ⚠️ **Unknown origin**: these look like manufacturer/stock product images. **Copyright not documented.** Recommend replacing them with clean, consistent **custom SVG line illustrations** (made in Phase 2, no licence issue) or the company's own photos.

## 4. Third-party logos (inline SVG/text in `index.html` #marques)

Airwell, Carrier, Daikin, Hitachi, LG, Mitsubishi Electric, Samsung. These are trademarks. Showing them is usually tolerated for "brands we install", but **not as "partners"** without an agreement (see CONTENT_INVENTORY §2).

## 5. External assets

- Google Fonts (Bebas Neue, Outfit, Cairo), loaded from fonts.googleapis.com. The new site will **self-host** fonts (performance + privacy, no third-party request).
- Firebase JS SDK from gstatic.com (will be removed).

## 6. Missing images needed for the new site

1. Logo in vector / transparent PNG + square icon (favicon, 512×512).
2. 2–3 wide landscape "hero" photos (≥1920 px wide).
3. Team / van / workshop photo for the "About" page (optional, only if real).
4. One representative photo per service (installation, maintenance, repair, residential, commercial, ventilation). Can reuse project photos where they fit.
5. Open Graph image 1200×630 (we can compose it from the logo plus a project photo).
