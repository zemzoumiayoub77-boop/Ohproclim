# Phase 9: database and admin security

Branch: `v2/phase-9`. Nothing is deployed and nothing was changed on the live site, Firebase or DNS.
The full security guide (how it works, how to check it, backups, incidents) is in **`docs/SECURITY.md`**.

## Checklist from the brief

| Requirement | Status | How it is guaranteed |
| --- | --- | --- |
| Cloudflare Access on every admin operation | ✅ | **Guard:** the middleware verifies the signed Access token on every `/admin` page and `/api/admin` call; missing settings mean refused. **Test:** a unit test checks that every route is server-rendered and matched by the guard, so a new route cannot slip through. **Live check:** all **24 admin pages and APIs × 5 methods** were refused with no token and with 5 kinds of forged token (header or cookie). That is 602 checks, and nothing leaked. |
| Input validation | ✅ | Every API validates on the server (see the table in `docs/SECURITY.md` §2); the database repeats the main rules with CHECK constraints. Live check: oversized bodies → 413, non-numeric or SQL-like ids → 404. |
| Prepared statements | ✅ | Every query binds its values. **New:** an automatic code scan (`tests/security.test.ts`) fails the tests if SQL text is ever built from a variable. It was checked by planting an unsafe query, which it caught. The one place that inserted a constant into SQL text was rewritten. |
| CSRF protection | ✅ | Every admin change must come from the site's own pages, as JSON or an upload. Live check: changes from another site, without `Origin`, as an HTML form or as plain text are all refused (403), and nothing is saved. |
| Rate limits | ✅ | Public forms already had limits (Phase 6/7). **New:** a limit on admin changes: 300 per 10 minutes and 2,000 per day. That is far above normal work, but it stops a runaway script or a stolen session. |

## What is new

**1. "Dernières modifications" on the dashboard**
- Every successful change made in the admin is recorded: what, when (Morocco time) and by which e-mail.
- Refused or failed requests are not recorded.
- Entries are kept 12 months, then deleted automatically.
- If the director sees an action they did not make, `docs/SECURITY.md` ("If something goes wrong") says what to do.

![Dernières modifications](screenshots/01-dernieres-modifications.png)

**2. Security headers on every page**
- **Content-Security-Policy:**
  - Code runs only from the site itself, plus the Turnstile anti-robot check on public pages; the admin allows no third-party code at all.
  - Images come only from the site and `media.ohproclim.com`.
  - Data is sent only to the site, and no other site can frame the pages.
- **Other headers:** HTTPS enforced (HSTS, www only, so webmail is not affected), `nosniff`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy` (no camera, microphone or location).
- **Limit:** inline scripts and styles stay allowed because Astro and Tailwind generate small inline blocks. Every outside source is still blocked.

**3. No second address**
- `workers_dev` and `preview_urls` are off.
- In production the Worker answers only on www.ohproclim.com, where Access protects `/admin`.

**4. Deployment safety check (`npm run check:prod`)**
- `npm run deploy` now runs this check first, then the type checks and the tests, and only then deploys.
- Deployment is refused if:
  - Access is not configured;
  - Turnstile still uses its test key;
  - the D1 id is the placeholder;
  - the local development bypass is present;
  - the `*.workers.dev` address is on;
  - no custom domain is set;
  - the Worker secrets are missing.
- **Today it correctly refuses**, listing what Phase 14 must fill in.

**5. Backups that restore**
- **Bug found:** a plain `wrangler d1 export` of our database **could not be restored**. Two tables reference each other (projects ↔ cover photo), and the export inserts projects before the photos table exists.
- **Fix:** `npm run backup` writes the file in a safe order and keeps the numbering counters correct, so quote "n°" values are never reused.
- **Checked every time:** each backup is restored into an empty temporary database and the row counts are compared.
- **Locally:** 7 tables, 46 rows, restored identically.
- **Time Travel:** D1 adds automatic point-in-time restore for the last **7 days** on the free plan; the commands are in `docs/SECURITY.md` ("Backups and restore").

## Tests

- **Static checks:** `npm run check` reports 0 errors, 0 warnings and 0 hints.
- **Unit tests:** `npm test` passes **145 tests**, 21 of them new:
  - code audit: all routes server-rendered and guarded, every admin change goes through the error handler and has a log label, only 3 public APIs and they check the origin, no SQL built from variables;
  - admin log: labels, 12-month purge, database constraints;
  - admin rate limit (300 allowed, then blocked, reset after 10 minutes);
  - security headers (public, admin, local http);
  - deployment check: the current configuration is refused, a complete one passes, each dangerous setting is caught, secrets are checked;
  - backup file ordering and counters.
- **Live security check** (`scripts/security-smoke.mjs`):
  - Access locked: **602 checks passed**;
  - admin signed in (CSRF, sizes, ids, headers on public and admin pages): **44 checks passed**.
- **Earlier browser tests re-run with the new headers:**
  - Projects (Phase 5): 21 checks;
  - Reviews (Phase 6): 12 checks;
  - Quotes (Phase 7): 26 checks;
  - Admin (Phase 8): 39 checks.
  - All pass, with no console errors.
  - **Problem found and fixed:** the first run showed the new policy blocking a font that Astro embeds directly in the stylesheet. Embedded fonts are now allowed.
  - **Test fix:** the Phase 8 test clicked one button before the page had finished loading; it now waits.
- **Mobile:** the new dashboard card has no horizontal overflow on a phone (`screenshots/02-mobile-dernieres-modifications.png`).
- **Local data:** test data was removed afterwards. The local database is back to 10 projects, 9 services, 6 FAQ entries, 1 review and no quote requests. The log holds only the 3 example entries shown in the screenshot.

## Free-plan impact

- An admin change now costs about **5 extra D1 row writes** (admin limit counter and log entry).
- Even 200 changes a day is about 1,000 writes, against the free limit of 100,000 writes per day.
- Public pages are unchanged: the headers cost nothing.
- Time Travel is included in the free plan (7 days).

## Not changed (for your information)

- **Quote retention:** quote requests are not deleted automatically yet. The 24-month retention proposal is still waiting for your decision (CNDP question), and nothing will be deleted without it.
- **Long-term backups:** these stay manual (`npm run backup`). An automatic scheduled export is possible within the free plan, but it will be offered in Phase 12 only once tested.
