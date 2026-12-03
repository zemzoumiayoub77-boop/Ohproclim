# Phase 2: Premium design system: report

Date: 2026-12-03 · Branch: `v2/phase-2` (based on `v2/phase-1`)

## What was built

A complete, reusable design system and a full **preview page** at `/fr/design/`, `/ar/design/` and `/en/design/` (marked `noindex`; it will be removed when the real pages are built in Phase 3).

| Area | Result |
|---|---|
| Colours | Navy (trust), brand blue (action), mist neutrals; WhatsApp green darkened to `#128c4a` / `#0f7a3e` for white-text contrast (WCAG AA) |
| Typography | Plus Jakarta Sans Variable (Latin) + IBM Plex Sans Arabic (Arabic subset only), self-hosted (no Google Fonts request, no cookie banner needed), 248 KB of font files in total, only the files a page uses are downloaded |
| Arabic / RTL | `dir="rtl"` per locale; all spacing uses logical properties (`ms/me/ps/pe/start/end`), so the layout mirrors automatically; arrows flip; phone numbers stay LTR; letter-spacing forced to 0 in Arabic (it breaks letter joining); reviews written in another language keep their own direction (`dir="auto"`) |
| Components | Header (transparent over the hero, solid on scroll, accessible mobile menu), footer, language switcher, floating WhatsApp button, buttons (6 variants × 3 sizes), section heading, service card, project card, review card, form fields with error state |
| Sections shown | Hero, 6 services, 3 projects, 4-step process, reviews, FAQ, CTA band, design tokens |
| JavaScript | Pages ship **no framework JavaScript**; one tiny inline script for the header/menu |
| Images | Built-in Astro optimisation → WebP at 480/720/960 px, lazy-loaded below the fold |
| Accessibility | Skip link, visible focus ring, `aria-current`, `aria-expanded`, Escape closes menu, star ratings have text labels, `prefers-reduced-motion` respected |

## Content rules respected (from Phase 0 decisions)

- No unverified claims (years of experience, client counts, 24/7, guaranteed savings, certifications, brand partnerships).
- Client names (Marriott, AXA, etc.) are **not** shown; projects use generic titles + city only.
- Photos renamed neutrally (`rooftop-vrf-units.jpeg`, …).
- Address, hours, ICE and RC are **not** displayed (still pending from the owner).
- The single real review shown is "Ghita"; the second card is clearly labelled as a layout example.
- The logo is a temporary text wordmark until the original logo file is supplied.

## Verification

| Check | Result |
|---|---|
| `npm run check` (astro check + tests tsc) | 0 errors, 0 warnings, 0 hints |
| `npm test` | 19 / 19 passed |
| `npm run build` | OK, `dist/client` 2.0 MB (mostly the responsive photo sizes) |
| Local Worker (`wrangler dev`) | `/fr/design/`, `/ar/design/`, `/en/design/` → 200 |
| Playwright, desktop 1440 px + iPhone 13 | No console errors in any capture |

Issues found during the visual review and fixed:

1. Project card details wrapped with a dangling "·" separator, so category and year are now one unit.
2. A French review on the Arabic page had its punctuation flipped, fixed with `dir="auto"`.
3. On a 390 px phone the header "Demander un devis" button pushed the menu button off-screen; the header button now only appears from tablet width (the mobile menu has its own button).
4. The hero phone line was squeezed under the floating WhatsApp button on mobile; it now wraps with reserved space.
5. Three Lucide icon names were deprecated, so they were replaced with the current names.

Note: in the *full-page* mobile screenshots the fixed header and WhatsApp button appear part-way down the page. That is an artefact of full-page capture; the separate mobile-hero and menu screenshots show the real behaviour.

## Screenshots

`docs/phase-2/screenshots/` (WebP):
`fr-desktop-hero`, `ar-desktop-hero`, `fr-desktop-full`, `ar-desktop-full`, `en-desktop-full`, `fr-mobile-hero`, `ar-mobile-hero`, `ar-mobile-menu`, `fr-mobile-full`, `ar-mobile-full`.

## Cost

No new services. Fonts and icons are npm packages bundled at build time. Still 0 MAD/month.

## Not done in this phase (by design)

Real pages, routing from `/` → `/fr/`, SEO tags and sitemap are Phase 3. Forms that submit are later phases. Arabic and English copy still need a native proofreader before launch.

## Next: Phase 3 (awaiting approval)

Build the real public pages (home, about, services, service detail, projects, project detail, reviews, FAQ, contact, privacy) in FR/AR/EN using this design system, with the content from Phase 0.
