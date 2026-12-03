# REQUIRED_FROM_OWNER — information and assets still needed

Status: 2026-12-03. Tick items as they are provided. **Bold = blocks Phase 1**; the rest can arrive later. Anything not provided is **left out of the site, never invented** (decisions D1, D7).

## A. Access, exports & security (I cannot do these myself)

- [ ] **A1. Namecheap DNS screenshots**: *Domain List → ohproclim.com → Advanced DNS* (all records, incl. URL redirects) **and** *Mail Settings / Email Forwarding* (list of forwarding rules). Needed before any DNS plan.
- [ ] **A2. Do you use any `@ohproclim.com` email address?** (yes/no, which ones). Determines the email migration path.
- [x] ~~**A3. GitHub access for Claude**~~ done 2026-12-03, branch `audit/phase-0` pushed.: reconnect at https://claude.ai/connect-github and install the Claude GitHub App on `zemzoumiayoub77-boop/Ohproclim`, so the `audit/phase-0` branch can be pushed. Until then the audit is secured in Google Drive and as downloadable files.
- [ ] A4. Firebase console: check collection `avis` for documents with `hidden = true` and send them (or confirm none). The old `/admin/` page → *Avis clients* also lists them.
- [ ] A5. Firebase console → Firestore → *Rules*: copy the deployed rules text.
- [ ] A6. GitHub → repo → *Settings → Pages*: screenshot (rollback reference).

## B. Decisions

- [x] **B1. Payment card decision**: ✅ Option A approved 2026-12-03 (D9). Was: Option A (add a card, expected €0, enables Access + R2) or Option B (no card, D1 images + passkey admin). See CLOUDFLARE_FREE_PLAN_VERIFICATION.md §3.
- [ ] **B2. Additional services**: which of *Pompe à chaleur*, *Bilan énergétique*, *Réfrigération* are really offered?
- [ ] **B3. Review "Ayoub – Bon service" (2026-11-27)**: real customer or test? (migrate or skip; never deleted from Firebase)
- [ ] B4. Brands: do you want a "Marques que nous installons" list? If yes, confirm which brands you actually install (no "partner" wording without proof).
- [ ] B5. Project photo series: OK to merge them (Marriott ×3, Magasin Kénitra ×2, Restaurant Casablanca ×2) into one project each, giving ~9 projects?
- [ ] B6. Which service areas/cities to list (only cities you really serve)?
- [ ] B7. Which email will be the **single admin login**? (default: `ohproclim93@gmail.com`)

## C. Business information (official only)

- [x] **C1. Phones confirmed 2026-12-03 (D10).** WhatsApp = phone 1 (`+212 649-811813`), as on the current site; tell me if it should be phone 2.
- [ ] C2. Business address (or confirm "no public address, service-area business").
- [ ] C3. Opening hours.
- [ ] C4. Legal identifiers for the legal notice: legal form & registered name, ICE, RC (+ city), IF, Patente, CNSS (whichever apply).
- [ ] C5. Company creation date. Optional, only if you want it shown.
- [ ] C6. Permanent Facebook page URL (current link is a `share/…` link). Confirm Instagram `@oh.pro.clim`.
- [ ] C7. Any **real, provable** facts you *do* want shown (certifications with certificate copies, warranty duration actually given, years of personal experience of the founders worded truthfully, etc.).
- [ ] C8. Short company presentation text (who you are, what you do), or approval for me to draft one from the verified facts only.
- [ ] C9. Ventilation service: what exactly do you offer (VMC, extraction, CTA, kitchen hoods…)?
- [ ] C10. Data-protection contact for the privacy policy (name/email), and whether a CNDP declaration has been made (Moroccan law 09-08).

## D. Assets

- [ ] **D1a. Logo source**: SVG / AI / PDF, or a high-resolution transparent PNG.
- [ ] D2. 2–3 **landscape** photos (≥ 1920 px wide) for the homepage hero: real installations, team at work.
- [ ] D3. Optional: team/van/workshop photo for the About page (only if real).
- [ ] D4. Original (full-resolution) versions of the 13 project photos, if available.
- [ ] D5. For each project: confirm the city, the year, and that photos show **no client signage** you are not allowed to show.
- [ ] D6. Short description of each project (FR is enough; I translate to AR/EN for your review).

## E. Translations

- [ ] E1. A native **Arabic** reviewer and an **English** reviewer (can be you) to proof-read before launch.
- [ ] E2. Preferred Arabic style: Modern Standard Arabic (recommended for a website) or Moroccan Darija for some CTAs?
