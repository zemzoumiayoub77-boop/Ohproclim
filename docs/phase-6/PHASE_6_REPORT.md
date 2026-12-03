# Phase 6: customer reviews

Branch: `v2/phase-6` (built on `v2/phase-5`). Nothing was deployed, and no
Cloudflare, DNS or production settings were changed.

## For visitors

- The form is on the reviews page (`/fr/avis`, `/ar/reviews`, `/en/reviews`) and has a "Laisser un avis" button at the top. The home page reviews section also links to it.
- Fields: **name**, **city** (optional, decision D5), **rating** from 1 to 5 stars and **review text** (10–800 characters). The **submission date** is recorded automatically and shown on the review card.
- **Published immediately**, with no approval step. After sending, the page reloads with "Merci ! Votre avis est publié." and the new review highlighted.
- All texts and error messages are in the visitor's language (FR/AR/EN, right to left in Arabic).
- A note under the form says that name, city, rating and text will be published, with a link to the privacy policy. The privacy policy already covered reviews, IP hashing and Turnstile.

## Protections (all required by the brief)

| Protection | Implementation |
|---|---|
| Cloudflare Turnstile | The widget loads only when the form comes near the screen, so it doesn't slow down the page. The server verifies every token with Cloudflare's Siteverify API, including our host name. Tokens are single use and the widget refreshes after each attempt. Any error means refusal. |
| Honeypot | An invisible `website` field. If it is filled, the server answers "OK" but stores nothing, so robots learn nothing. |
| Rate limiting | Per visitor (salted hash of the IP): **2 reviews per 10 minutes and 5 per day**. Site-wide: **200 per day**. Stored in the D1 table `rate_limits`; old counters are cleared automatically. |
| Maximum length | Name 60, city 60, text 800 characters. Checked in the browser, on the server and by the database. |
| Input validation | Same rules in the browser and on the server (`src/lib/reviews/review-input.ts`). Control characters and invisible direction-override characters are removed, the rating must be an integer from 1 to 5, and **links and e-mail addresses are refused** (the usual spam payload). |
| Safe text rendering | Customer text is always displayed as text, never as HTML. Astro and React escape it. A test scans the whole code and fails if any raw-HTML feature appears (`set:html`, `innerHTML`, …). Verified: a review containing `<b>Merci</b>` shows those characters literally. |
| Duplicate protection | Same name + same text, ignoring case and spaces, is refused with "Cet avis a déjà été publié" (unique fingerprint in D1). The button is also locked while sending, which prevents double-clicks. |
| CSRF | The endpoint accepts only same-origin JSON. A request from another website or a plain form post is refused. |
| Privacy | The IP address is never stored, only a salted SHA-256 fingerprint (`IP_HASH_SALT` secret). If that secret or the Turnstile secret is missing, the form refuses submissions instead of working without protection. |

## For the administrator: `/admin/reviews`

- **Shows every review**, including hidden ones, with filters Tous / Visibles / Masqués. Each review shows its rating, name, city, date, language and source (site web or ancien site).
- **Masquer / Réafficher**: takes a review off the site, or back on, without losing it.
- **Supprimer**: deletes for good, after a confirmation window that suggests "Masquer" instead.
- **Protection**: same as projects (Cloudflare Access JWT check plus same-origin check).

## Free-plan impact

- **Per review:** about 4–5 D1 writes (review row and rate-limit counters) and 1 Worker request, plus 1 Siteverify call made from the Worker. The free plan allows 100,000 D1 writes and 100,000 requests per day.
- **Site-wide ceiling:** the 200-per-day cap keeps an attack far below the free limits.
- **Turnstile:** free (unlimited on the free plan, per Cloudflare's documentation; to be re-checked at activation in Phase 14).

## Bug found and fixed during testing

The honeypot field was first hidden with the common "move it 9,999 px to the left" technique. On the **Arabic** (right-to-left) page, that made the page 11,279 px wide: visitors could scroll sideways into an empty area, and phones could zoom out. It now uses a hiding method that doesn't move the field. I then checked **all 30 public pages × 2 widths (phone and desktop)**: none is wider than the screen.

## Tests and verification

- `npm run check`: 0 errors. `npm test`: **93 tests pass, 12 of them new**:
  - validation, including links refused while normal punctuation such as "bien.Ma" passes
  - Turnstile verification with Cloudflare's documented responses: success, failure, wrong host name, server error, network error, missing token
  - rate limits per window and per visitor
  - IP hashing
  - duplicate blocking (case and spaces ignored)
  - hide, show and delete
  - raw-HTML scan
- API checks with curl:
  - no Origin or form post → 403
  - honeypot → silent 200, nothing stored
  - invalid fields → 400 with each error
  - no Turnstile token → 403
  - valid → 201, published
  - duplicate → 409
  - 3rd attempt in 10 minutes → 429
  - IPs stored only as 64-character hashes
- Browser test (Playwright with `wrangler dev`, local D1), 12 checks, all passing:
  - error messages
  - link refused
  - review published and shown at once
  - duplicate refused
  - rate-limit message in Arabic
  - Arabic review published
  - hide, show and delete from `/admin/reviews`
  - no console errors

  The test reviews were removed afterwards; only Ghita's review from the old site remains.

**Limitation of this environment:** this sandbox cannot reach `challenges.cloudflare.com`.
- In the browser test, the Turnstile widget was a local stand-in. The screenshots show "Turnstile (simulation locale)"; the real site shows Cloudflare's widget.
- On the server, Cloudflare's official **test keys** were emulated offline. This applies only on `localhost`, only with those public test keys, and is covered by tests.
- The real verification code is unit-tested against Cloudflare's documented response format. It must be checked once against the real service before going live (Phase 14 checklist).

Screenshots: `docs/phase-6/screenshots/`.

## Before going live (Phase 14)

1. Cloudflare dashboard → **Turnstile** → add a widget for `www.ohproclim.com`, mode "Managed" (free).
2. Put the **site key** in `wrangler.jsonc` → `TURNSTILE_SITE_KEY`. Set the **secret** with `wrangler secret put TURNSTILE_SECRET_KEY`.
3. `wrangler secret put IP_HASH_SALT` (a long random value).
4. Test one real review, then delete it from `/admin/reviews`.

## Open question

Should reviews show in every language, as now, or only on the page of the language they were written in? Showing them everywhere gives more reviews per page. The language is stored, so this is easy to change.
