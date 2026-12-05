# Security guide

How the site is protected, how to check it, and what to do if something goes wrong.
Everything below runs on Cloudflare's free plan; no paid service is needed.

## 1. Who can change the site

Only **one administrator e-mail** can open `/admin` and use `/api/admin/*`. Two locks protect them, one behind the other:

1. **Cloudflare Access** (Zero Trust, free) sits in front of `/admin`. It sends a one-time code to the authorised e-mail, with no password to steal. It is set up in Phase 14.
2. **The Worker checks again on every request** (`src/middleware.ts` → `src/lib/server/access.ts`):
   - It verifies the signed Access token: RSA signature from the team's public keys, issuer, audience, expiry and e-mail.
   - Missing settings mean **access refused** (fail closed).
   - This also protects the site if Access were ever misconfigured.

For every **change** (POST, PUT, PATCH, DELETE), the middleware also:

| Check | Why | Refused with |
|---|---|---|
| The request comes from the site's own pages (`Origin` and `Sec-Fetch-Site`), as JSON or a file upload | Stops another website from making the director's browser change the site (CSRF) | 403 |
| At most **300 changes per 10 minutes** and **2,000 per day** for the admin | Stops a runaway script or a stolen session from rewriting everything at once. Normal work, even a project with 30 photos, stays far below this | 429 |
| The change is written to the **admin log** once it succeeds | The director sees what changed and when: "Dernières modifications" on the dashboard, kept 12 months | — |

**Other rules:**
- Admin responses are never cached, never indexed by search engines, and cannot be shown inside another site.
- In Phase 14, the site is served **only on its own domain**: `workers_dev` and `preview_urls` are off in `wrangler.jsonc`, so there is no second `*.workers.dev` address to attack.

**Local development only:** `DEV_ADMIN_EMAIL` in `.dev.vars` opens `/admin` on `http://localhost` without Access. It is ignored on any other host and whenever Access is configured. `npm run check:prod` refuses to deploy if it is present.

## 2. Data entered on the site

**Validation:** every input is checked **on the server** (type, length, format, allowed values), with the same rules repeated in the browser for clear messages:

| Area | Validation |
|---|---|
| Projects | `src/lib/admin/project-input.ts` |
| Services, FAQ | `src/lib/admin/content-input.ts` |
| Company information | `src/lib/admin/company-input.ts` (phones, e-mail, ICE 15 digits, https Instagram/Facebook only) |
| Reviews | `src/lib/reviews/review-input.ts` (no links) |
| Quote requests | `src/lib/quotes/quote-input.ts` |
| Statuses and moves | Fixed lists only; item numbers must be digits |

**Database rules:** the database repeats the main rules (CHECK constraints on lengths, statuses and formats), so bad data cannot be stored even by mistake.

**Size limits:** request bodies are limited: 8 KB for a review, 32 KB to 128 KB of JSON in the admin, and a 2 MB photo for a quote request. Photos are checked by their real content, not their name.

**SQL injection:** every query is a **prepared statement** with bound values. The test `tests/security.test.ts` scans all the code and fails if SQL text is ever built from a variable.

**No hidden code in text:** all text is shown on the site as plain text, never as HTML, so a `<script>` typed in a form is displayed, not run.

**Public forms (reviews, quote requests):**
- same-origin check;
- an invisible "honeypot" field that catches robots;
- **Cloudflare Turnstile**, the free anti-robot check;
- limits per visitor (reviews 2 / 10 min and 5 / day, quotes 3 / 10 min and 10 / day) and for the whole site (200 reviews / day, 300 quotes / day);
- duplicate protection.

Visitor IP addresses are never stored: only a salted fingerprint is kept, for the limits.

## 3. Photos (Cloudflare R2)

| Bucket | Public? | Holds |
|---|---|---|
| `ohproclim-private` | **Never** (no r2.dev URL, no domain) | The master copy of **every** project photo, drafts included, and the photos sent with quote requests (`quotes/`) |
| `ohproclim-media` | Yes, only through `media.ohproclim.com` | Copies of the photos of **published** projects only |

**What happens to a project's photos:**
- **Upload:** the photo goes to the private bucket. If the project is already published, it also goes to the public bucket at once.
- **Publish:** the photos are copied to the public bucket **before** the project appears on the site. If a master copy is missing, publishing is refused, so the site never shows a broken photo.
- **Unpublish:** the project disappears from the site first, then its public copies are removed.
- **Delete** (photo or project): every copy is removed.

**Who can see what:**
- **Admin:** photos are shown through `/api/admin/media/…`, protected by Access and never cached. Drafts can be previewed without being public.
- **Quote photos:** they have their own Access-protected route, tied to their request.

**Cache:**
- Public photos are cached for **1 day**.
- A photo removed from the public bucket can still be served from a cache for up to 24 hours, and only to someone who already has its exact address.

**Secrets:**
- All uploads go through the Worker's R2 bindings, so **no R2 key or token exists in the browser or in the code**.
- `npm run check:bundle` (run in CI and by `npm run deploy`) scans every file sent to browsers and fails on any secret, secret name, server code or private bucket reference.
- With `--pages <url>`, it also scans the server-rendered public pages.

**Storage check and repair** ("Photos et stockage" card on the dashboard):
- **What it shows:** the space used against the 10 GB free allowance, with a warning above 80 % (R2 bills beyond the free tier).
- **What it checks:** each photo must be where it should be.
- **What "Réparer" fixes, after a confirmation:**
  - public copies of drafts are removed;
  - missing public copies of published photos are restored;
  - missing master copies are recreated;
  - unused private files are deleted.
- **What it never touches:**
  - files uploaded less than an hour ago, so an upload in progress is safe;
  - anything outside `projects/` in the public bucket.
- **What it cannot fix:** a photo found nowhere. The card names its project, so the photo can be uploaded again.

**Deploy check:** `npm run check:prod -- --secrets` also verifies on Cloudflare that the private bucket has no public address, and that the media bucket is public only through `media.ohproclim.com`.

## 4. Browser protections (all pages)

| Header | Effect |
|---|---|
| `Content-Security-Policy` | Code runs only from the site itself; public pages also allow Turnstile. Images come only from the site and `media.ohproclim.com`. Data is sent only to the site. No plugins, and no framing by other sites. |
| `Strict-Transport-Security` | Browsers always use HTTPS for www.ohproclim.com (1 year). Subdomains such as webmail are not forced. |
| `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` | No framing, no file-type guessing, fewer details sent to other sites, no camera, microphone or location access |

## 5. Checking the protections

| Command | What it proves |
|---|---|
| `npm test` | Code audit: every route is checked by the guard, every admin change is logged, SQL is never built from variables, public forms check the origin. Also covers the admin log, the admin limit, the headers and the deploy check. |
| `node scripts/security-smoke.mjs locked <url>` | Against a server started **with** Access settings: every admin page and API, with every method, is refused. This covers no token and forged tokens (unsigned, HMAC, unknown RSA key, other e-mail, garbage), sent in the header or the cookie. Nothing leaks. |
| `node scripts/security-smoke.mjs open <url>` | Against a local server with the admin signed in: changes from another site, without `Origin`, as HTML forms or as plain text are refused. Oversized bodies, non-numeric and SQL-like ids are refused. The headers are present on every page type. |
| `npm run check:bundle` | No secret, secret name, server code or private bucket reference in the files sent to browsers. Run in CI and by `npm run deploy`. |
| `npm run check:prod` | The configuration is ready for production. It is run automatically by `npm run deploy`, which stops if anything is missing. |

The exact commands to start the test servers are at the top of `scripts/security-smoke.mjs`.

## 6. Backups and restore

Everything is in **`docs/BACKUP_AND_RECOVERY.md`**. In short:

- **D1 Time Travel:** any minute of the last 7 days. Automatic, a Cloudflare feature.
- **Weekly snapshot:** every Sunday, stored in the PRIVATE bucket, 12 kept. Automatic (Cron Trigger), tested locally; to be verified in production in Phase 14.
- **Monthly download by the director:** from the "Sauvegardes" card. Manual, with a dashboard reminder. This is the copy **outside Cloudflare**.
- **Developer backups:**
  - `npm run backup`: SQL, self-checked by a test restore.
  - `npm run backup:photos`: photo files.
- **Restores:**
  - `npm run restore:db` and `npm run restore:photos`;
  - always into a **new, empty** database, never over live data.

Backup files contain customer data. They are ignored by Git; keep them private.

## 7. If something goes wrong

| Situation | What to do |
|---|---|
| Unknown action in "Dernières modifications" | In the Cloudflare Zero Trust dashboard, find the admin user and **revoke their sessions**. Check the Access policy still lists only the director's e-mail. Undo the change in the admin, or restore with Time Travel (`docs/BACKUP_AND_RECOVERY.md` §B4). |
| Lost access to the admin e-mail | Change the `ADMIN_EMAIL` secret (`npx wrangler secret put ADMIN_EMAIL`) **and** the e-mail in the Access policy (DEPLOYMENT §B3.7). |
| Secret exposed (Turnstile key, IP salt) | Create a new one, run `npx wrangler secret put <NAME>`, and delete the old one in the Turnstile dashboard. A new IP salt only resets the visitor limits. |
| Wave of spam reviews or quotes | Hide or delete them in the admin. Limits and Turnstile already slow robots; Turnstile can be set to "Managed" or "Interactive" in the dashboard. |
| "Trop de modifications en peu de temps" | Wait 10 minutes. This is the safety limit described in §1. |
| "Photos et stockage" shows "À corriger" | Click "Réparer". If a photo is reported as missing, delete it in the project and upload it again. |
| D1 daily limit reached (free plan: 5 M rows read, 100 k rows written per day) | The site shows the built-in content until 00:00 UTC; forms are unavailable until then. See `docs/audit/CLOUDFLARE_FREE_PLAN_VERIFICATION.md`. |

## 8. Cloudflare Access settings

The step-by-step setup is in `docs/DEPLOYMENT.md` §B5.2. In short:

- **Application:** self-hosted, covering `/admin` **and** `/api/admin` on `www.ohproclim.com` (and on the test address `v2.ohproclim.com` while it exists).
- **Policy:** Allow, Include, Emails, the director's e-mail only.
- **Login method:** one-time PIN (e-mail code).
- **Session duration:** 24 hours.
- The audience (AUD) tag goes into `ACCESS_AUD`, and the team domain into `ACCESS_TEAM_DOMAIN`.
- Then run `npm run check:prod`, and after deploying `npm run check:live -- <address>`.


## v3: admin app (PWA) and push notifications

Details: `docs/PWA_ARCHITECTURE.md` §2. Summary:

- The service worker (`/pwa/admin-sw.js`, scope `/admin`) caches only the offline page and two icons; it never caches admin pages, API answers, customer data or Access tokens, and passes every admin page request to the network unchanged (Cloudflare Access still applies). CSP `worker-src 'self'` on admin pages only.
- Push subscription and notification APIs are admin routes (Access + Worker token check, same-origin JSON, rate limit, admin journal).
- Subscriptions are validated server-side: known browser push services only (no arbitrary URL can be called by the Worker), valid P-256 keys; at most 5 active devices.
- Push payloads contain fixed texts and an `/admin` address only, never customer data, and are end-to-end encrypted (RFC 8291).
- The VAPID private key exists only as the Worker secret `VAPID_PRIVATE_KEY`; `check-production` refuses it in `wrangler.jsonc` and refuses the test-only `PUSH_TEST_ORIGIN`.
- Logs never contain push endpoints or customer data.
