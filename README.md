# O&H PRO CLIM: website v2

Rebuild of https://www.ohproclim.com on a zero-subscription stack:
**Astro + TypeScript + Tailwind CSS + React islands**, hosted on **Cloudflare Workers (Static Assets)** with **D1** (database) and **R2** (images).

> Status: **live** on Cloudflare (www.ohproclim.com) since 2026-12-04. `main` is the only branch and holds the latest version; deploy with a `deploy-*` tag on `main` (see `docs/DEPLOYMENT.md`). The old static site is preserved in [`legacy/`](legacy/) and in the history (commit `1bdbb6d`). Admin guides: `docs/ADMIN_INVOICES.md`, `docs/ADMIN_EMPLOYEES.md`.

## Requirements

- Node.js ≥ 22.23.4 (`node -v`)
- npm ≥ 10
- No Cloudflare account is needed for local development: D1 and R2 are emulated locally by Wrangler.

## Quick start (local)

```bash
npm install
cp .dev.vars.example .dev.vars     # local test secrets only
npm run db:migrate:local           # create the local D1 database
npm run migrate:legacy -- --local  # load the old site's projects/photos/review, services and FAQ locally
npm run preview                    # http://localhost:8787/fr/
```

Check: http://localhost:8787/api/health returns `{"ok":true,"database":"ready",...}`.
`npm run dev` (port 4321) also works for quick edits to static pages.

**Administration (local):** http://localhost:8787/admin. Locally the login is
simulated with `DEV_ADMIN_EMAIL` from `.dev.vars` (only on `localhost`, only while
Cloudflare Access is not configured). In production `/admin` is protected by
Cloudflare Access; see `docs/phase-5/PHASE_5_REPORT.md` → "Activating Cloudflare Access".

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Astro dev server with local Cloudflare bindings (D1/R2 emulated) |
| `npm run build` | Resizes the site's own photos (`scripts/build-images.mjs`, runs first automatically), then builds into `dist/` (Worker + static files) |
| `npm run preview` | Build, then run the real Worker locally with `wrangler dev` (port 8787) |
| `npm run check` | TypeScript / Astro type check |
| `npm test` | Unit tests (Vitest): schema, admin projects, reviews (validation, Turnstile, rate limits, duplicates), Access token checks, image validation, i18n |
| `npm run test:e2e` | Browser tests on a fresh, throw-away copy of the site (build, database, 13 suites, ~4 min); `-- --no-build sweep spam` for some suites. See `docs/TESTING.md` |
| `npm run db:migrate:local` | Apply `migrations/*.sql` to the local D1 |
| `npm run db:migrate:remote` | Apply migrations to the **production** D1 (Phase 14 only) |
| `npm run migrate:legacy` | Convert the legacy photos to WebP and build `.migration/seed.sql` (projects, photos, review, services with their texts, FAQ); `-- --local` also loads them into the local D1/R2. Photos go to the private bucket (master copies) and, as all legacy projects are published, to the public one. Services and FAQ are seeded once only: after that the admin owns them and re-running never overwrites or re-creates them. `-- --remote --confirm-remote` is for Phase 14, with owner approval |
| `npm run cf-typegen` | Regenerate `worker-configuration.d.ts` after editing `wrangler.jsonc` |
| `npm run check:images` | Fails if `src/assets/images.json` no longer matches the photo settings in `scripts/build-images.mjs` (re-run the script and commit the file) |
| `npm run check:bundle` | After a build: no secret or server code in the browser files (`-- --pages http://localhost:8787` also scans live pages) |
| `npm run check:prod` | Production readiness check (Access, Turnstile key, D1 id, no dev bypass, no workers.dev); fails until Phase 14 settings are filled |
| `npm run check:live -- <https://address>` | Read-only check of the DEPLOYED site: pages, headers, HTTPS, real Turnstile key, photos, admin refused to visitors, redirects. See `docs/DEPLOYMENT.md` |
| `npm run check:legacy` | Read-only: lists what changed on the old Firebase site since the Phase 0 export (run just before the switch) |
| `npm run backup` | Full D1 backup (SQL) to `backups/d1/` (git-ignored), checked by a test restore; `-- --local` for the local database |
| `npm run backup:photos` | Copy every project photo to `backups/r2/` (git-ignored, incremental); `-- --local` for local storage |
| `npm run restore:db -- <file.json> --local\|--remote --confirm-remote` | Restore a backup from the dashboard (or a weekly one) into an **empty** database |
| `npm run restore:photos -- --local\|--remote --confirm-remote` | Put the saved photos back into the private bucket, then "Réparer" in the dashboard. All backup and restore steps: `docs/BACKUP_AND_RECOVERY.md` |
| `node scripts/security-smoke.mjs locked\|open <url>` | Live security check against a running server (Access refused for every admin route, CSRF, headers) |
| `npm run deploy` | Runs `check:prod`, type checks and tests, then builds and deploys (**only by following `docs/DEPLOYMENT.md`, after the owner's approval**). Normally run by GitHub Actions on a `deploy-*` tag, approved by the owner (DEPLOYMENT §B11) |

## Project layout

```
astro.config.mjs        Astro + Cloudflare adapter + i18n (fr default, ar, en)
wrangler.jsonc          Cloudflare bindings: DB (D1), MEDIA + PRIVATE (R2), vars
migrations/             D1 SQL migrations (source of truth for the schema)
src/
  content/              Page copy, services and FAQ in FR / AR / EN
  components/           Header, footer, cards, page sections
  layouts/              Page shells (lang + dir aware, canonical + hreflang)
  views/                One file per page, shared by the three languages
  lib/server/           Server-only code (bindings, D1 queries, Access verification)
  lib/admin/            Project form validation shared by the admin UI and the API
  components/admin/     Admin screens (React islands) and in-browser photo compression
  middleware.ts         Security headers everywhere; protects /admin and /api/admin (Access JWT, same-origin check, admin rate limit, admin log)
  pages/                Routes: thin /fr /ar /en wrappers around views/; /api/* endpoints
  styles/global.css     Tailwind entry + design tokens
  assets/images.json    Sizes of the build-time photos (generated, committed); files go to public/_img/ (not committed)
  lib/seo.ts            Sitemap, robots.txt, old-site redirects, structured data (JSON-LD)
  lib/server/backup.ts  Database snapshots (weekly automatic + dashboard download)
  worker.ts             Worker entry: Astro's request handler + the weekly backup (Cron Trigger)
tests/                  Vitest tests
e2e/                    Browser tests (Playwright), run by scripts/e2e.mjs
docs/SECURITY.md        Security model, checks, incident steps
docs/BACKUP_AND_RECOVERY.md  What is backed up, monthly routine for the director, restore procedures
docs/TESTING.md         How to run the tests and what each one proves
docs/DEPLOYMENT.md      Putting the site online: Cloudflare setup, DNS switch, rollback (Phase 14)
docs/SEO_PERFORMANCE.md Search engines, sharing image, photos and speed: how it works, what to do after launch
docs/audit/             Phase 0 audit, decisions, Cloudflare verification
docs/phase-N/           Phase reports and screenshots
scripts/                Build-time photos, legacy migration, production check, backups and restores, live security check
legacy/                 The old site, untouched (reference only)
backups/                Phase 0 backups (legacy archive + Firestore export); backups/d1/ and backups/r2/ = database and photo backups (git-ignored)
```

## Secrets

Never commit secrets. Locally they live in `.dev.vars` (git-ignored). In production they are set with `wrangler secret put <NAME>`:

| Name | Purpose |
|---|---|
| `TURNSTILE_SECRET_KEY` | Server-side verification of the anti-spam widget |
| `IP_HASH_SALT` | Salt for hashing client IPs (rate limiting); raw IPs are never stored |
| `ADMIN_EMAIL` | The one e-mail allowed into the admin area. Not secret as such, but kept out of this **public** repository |

Public, non-secret settings are in `wrangler.jsonc` → `vars` (including
`ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` for the admin area; while they or the
`ADMIN_EMAIL` secret are missing, the admin area refuses every request).
