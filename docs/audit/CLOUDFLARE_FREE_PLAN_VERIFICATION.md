# CLOUDFLARE_FREE_PLAN_VERIFICATION

Verified: **2026-12-03**, directly from the official Cloudflare documentation (Markdown versions of each page fetched in this session). The "Page updated" column is the page's own `dateModified`. Snapshots of the pages are kept in [`cloudflare-docs-snapshot-2026-12-03/`](cloudflare-docs-snapshot-2026-12-03/).

Limits change. **Re-check this table on the day of setup (Phase 14).** Nothing here is unlimited, except where Cloudflare explicitly says so (static asset requests, R2 egress).

## 1. Verified limits

| Product | Free-plan limit (quoted from docs) | What happens when exceeded | Source (page updated) |
|---|---|---|---|
| **Workers**: requests | 100,000 / day, reset 00:00 UTC | Error **1027** (or "fail open" bypass if configured) | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) (2026-11-25) |
| Workers: **CPU time** | **10 ms per HTTP request** (and per Cron Trigger) | Request fails | same |
| Workers: subrequests | 50 per request (1,000 to internal services) | — | same |
| Workers: size | 64 MiB uncompressed | — | same |
| Workers: Cron Triggers | 5 per account | — | same |
| Workers: request body | 100 MB max (Free zone plan) | 413 | same |
| **Static assets** | "Requests to static assets are **free and unlimited**." Requests that run the Worker (SSR, API) count toward the 100k/day | With `run_worker_first`, over-limit requests get **429** instead of the asset | [Static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) (2026-11-12) |
| Static assets: files | 20,000 files per version, 25 MiB per file | — | Workers limits |
| **Hosting choice** | "If you are starting a new project, use Workers instead of Pages." | — | [Workers best practices](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/) (2026-11-28) |
| Astro | Official guide deploys Astro to **Workers** with `@astrojs/cloudflare` (`wrangler deploy`); prerender static pages with `export const prerender = true` | — | [Astro on Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/astro/) (2026-11-30) |
| **D1** | 10 databases; **500 MB per database**; 5 GB per account; **5 M rows read/day; 100 k rows written/day**; 50 queries per Worker invocation; max row/BLOB **2 MB** | Daily read/write limit reached → queries **return errors until 00:00 UTC**. Storage full → no new inserts | [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) (2026-11-30), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) (2026-10-30) |
| D1 **Time Travel** | Point-in-time restore to any minute of the **last 7 days** (Free) | — | [Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) (2026-11-20) |
| **R2** (Standard class only) | **10 GB-month** storage, **1 M Class A** (writes/lists), **10 M Class B** (reads) per month; **egress free** | **Billed** beyond the free tier ($0.015/GB-month, $4.50/M Class A, $0.36/M Class B). Requires an "R2 subscription" | [R2 pricing](https://developers.cloudflare.com/r2/pricing/) (2026-10-30), [R2 limits](https://developers.cloudflare.com/r2/platform/limits/) (2026-12-01) |
| **Images** (transformations of R2 images) | **5,000 unique transformations / month** | New transforms fail (error 9422); "You will **not be charged** for exceeding the limits in the Free plan." | [Images pricing](https://developers.cloudflare.com/images/pricing/) (2026-10-19) |
| **Turnstile** | Free; **up to 20 widgets** | — | [Turnstile plans](https://developers.cloudflare.com/turnstile/plans/) (2026-12-01) |
| **Rate Limiting binding** | Documented (`simple` type, period 10 s or 60 s). The page **does not state** whether it is included on Workers Free | — | [Rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) (2026-11-12) |
| **Access / Zero Trust** | Free plan available; One-time PIN login supported. Seat count: Cloudflare's pricing page says **free up to 50 users** (search-confirmed; not stated in the docs pages fetched) | — | [Zero Trust setup](https://developers.cloudflare.com/cloudflare-one/setup/) (2026-10-12), [One-time PIN](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/) (2026-08-31), [Validate Access JWT](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) (2026-11-17) |

## 2. Consequences for the design

1. **10 ms CPU per request** means images **cannot be resized/compressed in the Worker**. Compression to WebP happens **in the admin's browser** before upload (canvas/OffscreenCanvas). The Worker only validates type, size and magic bytes, then stores the file.
2. ~~Marketing pages are prerendered static assets.~~ **Updated in Phase 11:** since Phase 8 every page is rendered by the Worker (the director edits services, FAQ and company details in the admin), so **each page view counts toward the 100,000 Worker requests/day**. Images, scripts, styles and fonts are static assets (free, unlimited, not counted). No `run_worker_first` on `/*`. Limit reached → pages show Cloudflare error 1027 until 00:00 UTC. Details and numbers: `docs/SEO_PERFORMANCE.md`, section "Free-plan limits".
3. D1 daily limits are huge for this site (≈ 1,000 visits/day × ~50 rows ≈ 50k reads). If ever exceeded, D1-backed pages would error until 00:00 UTC. Mitigation if ever needed: edge-cache public pages for a few minutes (not done in Phase 11; see `docs/SEO_PERFORMANCE.md`).
4. Rate-limit binding availability on Free is **unconfirmed**. The plan uses a **D1-based limiter** (hashed IP + time window table) that works on any plan, and treats the binding as optional.
5. Backups: Time Travel gives 7 days of point-in-time recovery for free. It is **not** a long-term backup. Phase 12 added a weekly snapshot through **1 Cron Trigger** (of 5) into the private R2 bucket. It was **tested locally only** and must be verified in production (`docs/BACKUP_AND_RECOVERY.md` §B9). It also stays inside the same Cloudflare account, so the director's monthly manual download remains the copy outside Cloudflare. The CPU cost is bounded by the 10 ms limit (§B10 of that document).

## 3. ⚠️ Payment card requirement (conflicts with decision D8)

| Service | Official wording | Card needed? |
|---|---|---|
| Zero Trust (Access) | "Complete your onboarding by selecting a subscription plan and entering your payment details. If you chose the **Zero Trust Free plan**, this step is still needed but you will not be charged." ([setup](https://developers.cloudflare.com/cloudflare-one/setup/)) | **Yes** (official) |
| R2 | "You need a Cloudflare account with an R2 subscription." Community reports: enabling the R2 subscription asks for a payment method | **Yes** (very likely; confirm in dashboard) |
| Workers, Static assets, D1, Turnstile, Images transformations | No payment step documented for the Free plan | No |

Risk if a card is added: **Access Free** never charges. **R2 bills automatically** beyond 10 GB / 1 M writes / 10 M reads per month. For this site (a few hundred WebP photos ≈ < 0.5 GB, a few thousand writes/month) the real-world risk is very low, but it is not zero. Mitigation: Cloudflare billing notifications + R2 usage checks in the admin overview.

### Options: **decided 2026-12-03, Option A approved (DECISIONS.md D9)**

- **Option A: approve adding a card** (expected cost €0). Architecture as planned: Cloudflare Access (email OTP) + R2 + `media.ohproclim.com`.
- **Option B: no card.** Fully free stack without Access or R2:
  - **Images in D1** as BLOBs (WebP ≤ 1.5 MB, under D1's 2 MB row limit; 500 MB DB ≈ 1,500+ photos at ~300 KB), served by the Worker with long cache headers. Costs Worker requests, but images are edge-cached.
  - **Admin login without Access**: built-in **passkey (WebAuthn)** login implemented in the Worker, plus a one-time setup code. No third party, no email cost. Strong (phishing-resistant), but more custom code, and **recovery depends on keeping a backup passkey or setup code**.
  - Migration A ⇄ B stays possible later: images can be moved from D1 to R2 with a script.
- Recommended: **Option A**, because it is less custom security code and is what the brief specifies. Option B is fully viable if you prefer no card.

## 4. Not yet verified (to check at setup)

- Exact R2 enablement flow (card prompt) in the dashboard on the company's account.
- Whether the Workers Rate Limiting binding is active on Workers Free (test with `wrangler dev` / deploy in Phase 9).
- Workers Builds (Git integration) free build minutes. Alternative: GitHub Actions with `wrangler deploy` (free for public repos).
