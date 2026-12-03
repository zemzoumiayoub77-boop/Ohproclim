# O&H PRO CLIM: website v2

Rebuild of https://www.ohproclim.com on a zero-subscription stack:
**Astro + TypeScript + Tailwind CSS + React islands**, hosted on **Cloudflare Workers (Static Assets)** with **D1** (database) and **R2** (images).

> Status: **Phase 1, technical foundation**. Not deployed. The live site is still the legacy GitHub Pages site on `main` (also preserved in [`legacy/`](legacy/)).

## Requirements

- Node.js ≥ 22.23.4 (`node -v`)
- npm ≥ 10
- No Cloudflare account is needed for local development: D1 and R2 are emulated locally by Wrangler.

## Quick start (local)

```bash
npm install
cp .dev.vars.example .dev.vars     # local test secrets only
npm run db:migrate:local           # create the local D1 database
npm run dev                        # http://localhost:4321
```

Check: http://localhost:4321/api/health returns `{"ok":true,"database":"ready",...}`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Astro dev server with local Cloudflare bindings (D1/R2 emulated) |
| `npm run build` | Production build into `dist/` (static pages + Worker) |
| `npm run preview` | Build, then run the real Worker locally with `wrangler dev` (port 8787) |
| `npm run check` | TypeScript / Astro type check |
| `npm test` | D1 schema tests (Vitest, in-memory SQLite) |
| `npm run db:migrate:local` | Apply `migrations/*.sql` to the local D1 |
| `npm run db:migrate:remote` | Apply migrations to the **production** D1 (Phase 14 only) |
| `npm run cf-typegen` | Regenerate `worker-configuration.d.ts` after editing `wrangler.jsonc` |
| `npm run deploy` | Build + deploy (**do not run before Phase 14 approval**) |

## Project layout

```
astro.config.mjs        Astro + Cloudflare adapter + i18n (fr default, ar, en)
wrangler.jsonc          Cloudflare bindings: DB (D1), MEDIA + PRIVATE (R2), vars
migrations/             D1 SQL migrations (source of truth for the schema)
src/
  layouts/              Page shells (lang + dir aware)
  lib/server/           Server-only code (bindings, DB, security)
  pages/                Routes; /api/* are server endpoints
  styles/global.css     Tailwind entry + design tokens
tests/                  Vitest tests
docs/audit/             Phase 0 audit, decisions, Cloudflare verification
docs/phase-1/           Phase 1 report
legacy/                 The old site, untouched (reference only)
backups/                Phase 0 backups (legacy archive + Firestore export)
```

## Secrets

Never commit secrets. Locally they live in `.dev.vars` (git-ignored). In production they are set with `wrangler secret put <NAME>`:

| Name | Purpose |
|---|---|
| `TURNSTILE_SECRET_KEY` | Server-side verification of the anti-spam widget |
| `IP_HASH_SALT` | Salt for hashing client IPs (rate limiting); raw IPs are never stored |

Public, non-secret settings are in `wrangler.jsonc` → `vars`.
