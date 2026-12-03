# PHASE 1 REPORT: Final technology stack

Date: 2026-12-03 · Branch: `v2/phase-1` (based on `audit/phase-0`) · Approved by the owner on 2026-12-03.
**Not deployed. No change to `main`, the live site, Firebase, DNS or email.**

## 1. Stack (pinned versions)

| Layer | Choice | Version | Why |
|---|---|---|---|
| Framework | Astro | 7.4.14 | Static-first, per-page server rendering, built-in i18n routing |
| Language | TypeScript (strictest preset) | 6.x | `@astrojs/check` does not support TS 7 yet |
| CSS | Tailwind CSS (Vite plugin) | 4.3.5 | Utility CSS, no runtime |
| Interactivity | React islands (`@astrojs/react`) | React 19.3.1 | Only for admin, forms, gallery |
| Icons | lucide-react | 1.87.0 | Tree-shaken SVG icons |
| Motion | Framer Motion | *not installed yet* | Added in Phase 2 only where an animation needs it (brief) |
| Hosting | Cloudflare **Workers + Static Assets** via `@astrojs/cloudflare` | 14.4.10 | Cloudflare recommends Workers over Pages for new projects; the adapter no longer targets Pages |
| CLI | Wrangler | 4.170.0 | Local emulation of D1/R2, migrations, deploy |
| Database | Cloudflare D1 | (binding `DB`) | SQLite, free tier |
| Images | Cloudflare R2 | bindings `MEDIA` (public) and `PRIVATE` | Free tier, free egress |
| Admin auth | Cloudflare Access (Zero Trust Free, email OTP) | Phase 8 | Approved, Option A (D9) |
| Access JWT verification | jose | 6.2.19 | Verifies `Cf-Access-Jwt-Assertion` against the team JWKS (Phase 8) |
| Anti-spam | Cloudflare Turnstile | Phase 6–7 | Free, up to 20 widgets |
| Tests | Vitest | 5.1.2 | Schema tests now; API tests later |

## 2. Rendering strategy

- `output: 'static'`: every page is **prerendered** by default and served as a static asset. These requests are **free and unlimited** on Cloudflare and stay available even if the Worker's 100,000 requests/day were reached.
- Pages and endpoints that must read live data (projects, reviews, admin, APIs) opt in with `export const prerender = false`. This gives "publish without redeploying" (brief, Phase 5).
- `session: false`: no server sessions, so no auto-created KV namespace. Admin identity is verified from the Cloudflare Access JWT on **every** admin request.
- `imageService: 'compile'`: static images are optimised at build time. Confirmed that **no `IMAGES` binding and no KV binding** end up in the deploy config.
- Workers Free allows **10 ms CPU per request**, so admin photo compression (resize + WebP) will run **in the browser** before upload (Phase 5/10).

## 3. Cloudflare bindings (`wrangler.jsonc`)

| Binding | Type | Name | Notes |
|---|---|---|---|
| `DB` | D1 | `ohproclim-db` | `database_id` is a placeholder until `wrangler d1 create` in Phase 14 |
| `MEDIA` | R2 | `ohproclim-media` | **Public** website images, served at `media.ohproclim.com` |
| `PRIVATE` | R2 | `ohproclim-private` | **Private**: quote-request attachments (customer data) are never public |
| `ASSETS` | Static assets | (added by the adapter) | `dist/client` |
| vars | — | `PUBLIC_SITE_URL`, `MEDIA_BASE_URL`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `TURNSTILE_SITE_KEY` | Turnstile uses Cloudflare's official **test** key until Phase 14 |
| secrets | — | `TURNSTILE_SECRET_KEY`, `IP_HASH_SALT` | `.dev.vars` locally (git-ignored), `wrangler secret put` in production |

Design change vs. the migration plan: the plan had one R2 bucket. I added a **second, private** bucket because quote attachments are personal data (law 09-08) and must not be reachable through the public media domain. It costs nothing extra: both share the same free allowance.

## 4. Database (D1): `migrations/0001_initial_schema.sql`

Tables required by the brief: `services`, `projects`, `project_images`, `testimonials`, `quote_requests`, `faqs`, `company_settings`, plus `rate_limits` (public-endpoint rate limiting, because the Workers Rate Limiting binding's Free-plan availability is unconfirmed).

Key properties:

- **Explicit language columns** `*_fr / *_ar / *_en` for every editable text.
- Primary keys, **foreign keys** (D1 enforces them), indexes for every list query, `created_at` / `updated_at` on every table (`updated_at` maintained by triggers).
- **Publication status** with CHECK constraints. Projects, services and FAQs default to `draft`, so nothing is published by accident. **Reviews default to `published`** (business requirement: immediate publication) and can be set to `hidden`.
- Reviews: rating 1–5, name 2–60 characters, text 10–800 characters, **city optional (D5)**, `content_hash` UNIQUE to block duplicate submissions, salted `ip_hash` (never the raw IP).
- Projects: `project_date` accepts `YYYY` (legacy projects only know the year), `YYYY-MM` or `YYYY-MM-DD`. `client_name` is nullable (D3). `legacy_ref` traces the Firestore id. `published_at` is set automatically.
- Images: only `image/webp|jpeg|avif`, ≤ 5 MiB, keys must start with `projects/`. Rows cascade when a project is deleted (the app deletes the R2 objects first). **A cover image must belong to the same project** (trigger).
- Quote attachments must use the `quotes/` prefix (private bucket).
- `company_settings` values must be valid JSON. Absent = "pending", never invented (D7).

## 5. Verification performed

| Check | Result |
|---|---|
| `npm install` | ✅ 391 packages |
| `wrangler d1 migrations apply DB --local` | ✅ 29 commands, 8 tables + 10 triggers |
| `npm test` (schema tests: constraints, FKs, cascades, triggers, defaults) | ✅ **19/19 passed** |
| `npm run check` (Astro + TS strictest for `src/`, plus `tsc` for `tests/` with Node types) | ✅ 0 errors, 0 warnings |
| `npm run build` (with and without `.dev.vars`) | ✅ |
| Built Worker under `wrangler dev`: `/` 200, `/api/health` 200 `{"ok":true,"database":"ready"}` (no-store), unknown route 404, `/_astro/*` `max-age=31536000, immutable` | ✅ |
| `astro dev`: `/` 200, `/api/health` reads local D1 | ✅ |
| Secrets: none in `dist/client`, none in git (`.dev.vars` ignored), generated types hold no values | ✅ |
| Deploy config: no KV, no Images binding | ✅ |

Known harmless warning: during local builds, Wrangler's simulator cannot reach Cloudflare to fetch `Request.cf` metadata (network restricted in this environment) and falls back to a placeholder. No impact.

## 6. CI

`.github/workflows/ci.yml` runs type-check, tests, build and a local migration on every push to non-`main` branches and on pull requests. **It never deploys.** GitHub Actions is free for public repositories.

## 7. Repository changes on this branch

- The legacy site files were **moved** (not deleted) to `legacy/` with `git mv`. `main` and GitHub Pages are untouched, so the live site keeps working.
- New: `package.json`, `astro.config.mjs`, `tsconfig.json`, `wrangler.jsonc`, `worker-configuration.d.ts` (generated), `migrations/`, `src/`, `tests/`, `vitest.config.ts`, `.github/workflows/ci.yml`, `.gitignore`, `.dev.vars.example`, `README.md`.

## 8. Not in Phase 1 (next phases)

Design system (Phase 2), FR/AR/EN routing and pages (3–4), seed content and the legacy-data import script (5, after owner content answers), Access JWT middleware and admin (8), Turnstile and rate limiting (6–7), R2 upload pipeline (10), SEO (11), backups (12), Cloudflare account setup and DNS (14).

## 9. Still needed from the owner

See [`docs/audit/REQUIRED_FROM_OWNER.md`](../audit/REQUIRED_FROM_OWNER.md). Not blocking Phase 2: logo source file, which extra services are offered, the "Ayoub" review, landscape photos.
