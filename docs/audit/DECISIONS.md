# DECISIONS — Owner decisions recorded during Phase 0

Recorded: 2026-12-03. Source: owner's message after the Phase 0 report. These decisions **override** any conflicting proposal in the other audit documents.

| # | Decision | Effect on the new site |
|---|---|---|
| D1 | **Remove all unverified claims**: company experience (since 2011, 15 years), number of clients (150+, "milliers"), response-time guarantees (4 h, 2 h, 24 h), 7/7 availability, guaranteed energy savings. | None of these appear in copy, metadata, JSON-LD (`foundingDate`, `openingHours`) or FAQ answers. FAQ #4 and #6 and the "Pourquoi nous choisir" cards are rewritten without them. |
| D2 | **Remove RGE, Qualiclimafroid and "authorised brand partner" claims** unless official proof is provided. | No certifications section. Brand names, if shown at all, only as "Marques que nous installons", pending owner confirmation that they actually install them. |
| D3 | **Do not publish Marriott, Le Méridien, AXA, Lydec or The View** without documented authorisation. | Projects use generic titles (e.g. "Hôtel, Rabat", "Bureaux, Kénitra"). `client_name` stays empty. Image file names/keys contain no brand names. Photos showing client signage are flagged for review before publication. |
| D4 | **Additional services (Pompe à chaleur, Bilan énergétique, Réfrigération) kept only if the company confirms** they are offered. | Seeded as `draft` (unpublished) until confirmed. The 6 services required by the brief are published. |
| D5 | **City field optional** in customer reviews. | `testimonials.city` nullable. The form shows it as optional. |
| D6 | **Canonical domain = `https://www.ohproclim.com/`**; `ohproclim.com` redirects to it (301). | Note: today it is the **reverse** (GitHub Pages redirects `www` → apex). Handled at cut-over (Phase 14). |
| D7 | **Address, opening hours, ICE, RC are left pending.** Nothing invented. | Fields exist in `company_settings` but stay empty. The UI and JSON-LD omit empty fields; the legal page shows "en cours" placeholders **only in the admin preview**, never invented values. |
| D8 | **No paid service and no payment card without explicit approval.** | Superseded for the card by D9. No *paid* plan or add-on is ever activated without a further explicit approval. |
| D9 | **Option A approved (2026-12-03)**: a payment card may be added to the company's Cloudflare account to activate the **Zero Trust Free** plan and the **R2** free tier (expected cost €0). | Architecture as in MIGRATION_PLAN §3: Cloudflare Access (email one-time PIN) + R2 + `media.ohproclim.com`. The owner enters the card in the dashboard themselves; Claude never handles payment details. Safeguards: R2 stays on Standard storage (free tier); billing notifications enabled; R2 usage shown in the admin overview. |
| D10 | **Phone numbers confirmed (2026-12-03)**: `+212 649-811813` and `+212 660-027984` are correct. | Both published. WhatsApp keeps the number used by the current site (`212649811813`, phone 1) unless the owner says otherwise. |

Standing instructions (apply to every phase):

- Do not modify the live website, Firebase, DNS, email records or the `main` branch without explicit approval.
- Do not delete or overwrite existing data. Keep the migration reversible.
- Phase 1 starts **only** after explicit owner approval.
