# Phase 5: project management

Branch: `v2/phase-5` (built on `v2/phase-3`). Nothing was deployed, and no
Cloudflare, DNS or production settings were changed.

## What the administrator can do

All of this is at **`/admin`** (in French), on a phone or a computer.

| Action | How |
|---|---|
| Add a project | "Ajouter un projet": French title and city are required. AR/EN title and description, the service, the year and month, and the client name are optional. |
| Edit a project | "Modifier": the same form. A warning appears if the page is left with unsaved changes. |
| Upload photos | "Choisir des photos" (several at once) or drag and drop. Each photo shows a progress bar. |
| Choose the main photo, reorder photos | Star button (main photo) and arrows. The main photo is shown first on the site and on the project cards. |
| Publish / unpublish | One button. **The project appears on (or disappears from) the public site immediately, in all three languages, with no new deployment**, because the project pages read D1 on each request. |
| Delete a photo or a project | Delete button, then a confirmation window. Deleting a project removes its photos from R2 too. |

Safety rules built in:
- A project can't be published without at least one photo, and the last photo of a published project can't be deleted.
- If AR/EN texts are empty, the site shows the French text.
- The client name is shown on the site only if it is filled in. The form says to fill it in only with the client's written agreement (decision D3).
- The page address (slug) is generated from the title and city, for example `climatisation-gainable-d-une-villa-casablanca`. It can be changed, with a warning that changing it breaks links already shared.

Screenshots: `docs/phase-5/screenshots/` (01–06 and 10–11: admin on a computer; 12–14: admin on a phone; 07–09: public pages after publishing).

## Photos: compression, formats, limits, names

| Requirement | Implementation |
|---|---|
| Resize and compress | Done **in the admin's browser** before upload, so it uses no Worker CPU time (the free plan allows 10 ms per request). Two files per photo: a full-size version with a long side of at most 1600 px, and a card version of at most 800 px. |
| Prefer WebP | WebP at quality 0.82 (lowered automatically if the file is too big). Older Safari can't encode WebP, so it sends JPEG instead. The server accepts only these two formats. |
| Restrict formats | The original can be JPEG, PNG, WebP or HEIC (iPhone). The server checks the real file signature ("magic bytes") and reads the true dimensions from the bytes. It never trusts the file name or the declared type. GIF, SVG, PNG and anything else are refused. |
| Limit sizes | Original: at most 25 MB. After compression the server accepts at most 2 MB (full) and 1 MB (card), with the long side ≤ 1600 / 800 px and ≥ 400 px. At most 30 photos per project. The database also caps a photo at 5 MiB. |
| Privacy | Redrawing the photo drops all metadata, including GPS position and phone model. Verified: an iPhone-style photo with GPS came out with no EXIF. The camera orientation is applied, so photos are not sideways. |
| Descriptive file names | `projects/<slug>/<slug>-<NN>-<random>.webp` and `…-800.webp`. The random part means a replaced photo never reuses a URL a browser has cached, so files can be cached for a year (`immutable`). |
| Optimized URLs | `https://media.ohproclim.com/<key>` (R2 custom domain, Phase 14). Pages use the 800 px version with a `srcset` pointing to the 1600 px one. |
| Keys in D1 | `project_images.r2_key`, plus MIME type, width, height, size and order. `projects.cover_image_id` holds the main photo. |

Uploads go through the Worker's R2 binding. **No R2 access key exists in the browser or the code.**

## Security

- **Identity on every request.** `src/middleware.ts` protects `/admin/*` and `/api/admin/*`. It verifies the Cloudflare Access JWT (`src/lib/server/access.ts`):
  - RS256 signature against the team's public keys
  - issuer (`https://<team>.cloudflareaccess.com`)
  - audience (`ACCESS_AUD`)
  - expiry
  - email equal to `ADMIN_EMAIL`

  This check runs even behind Access, so a route Access doesn't cover (such as the `*.workers.dev` URL) is still refused.
- **Fails closed.** While `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` or `ADMIN_EMAIL` is empty, every admin request is refused (403 page or 401 JSON).
- **Local development only.** On `localhost`, and only while Access isn't configured, `DEV_ADMIN_EMAIL` from `.dev.vars` simulates the login. A yellow banner says so. The same request with any other host name is refused (tested).
- **CSRF.** State-changing admin requests must carry `Origin` equal to the site, must not be marked cross-site by `Sec-Fetch-Site`, and must be JSON or a file upload. A plain HTML form post from another site is refused.
- **No trust in the client.** Every field is validated again on the server. Unknown fields such as `status` or `role` are ignored, and publication goes only through the status endpoint. IDs in URLs must be numbers.
- **Prepared statements only** for all SQL, with bound parameters.
- **Admin responses** carry `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `X-Frame-Options: DENY` and `nosniff`.
- **Logout:** "Se déconnecter" calls Cloudflare Access's `/cdn-cgi/access/logout`.

## Free-plan impact

- **Workers:** an admin session is a few dozen requests, out of 100,000 per day. The upload request only checks headers and stores files, so the compression CPU cost is on the admin's device.
- **R2:**
  - Each photo is about 100–150 KB full plus 30–60 KB card. The test photos were 94, 131 and 148 KB at full size.
  - 1,000 photos are about 0.2 GB, out of 10 GB of free storage.
  - An upload costs 2 Class A operations and a deletion is free; the free allowance is 1 million Class A operations per month.
  - Public image views through `media.ohproclim.com` don't use Worker requests.
- **D1:** admin writes are a handful of rows per action.
- **Cloudflare Access:** the Zero Trust Free plan covers up to 50 users; here there is 1. Check this limit again when activating (Phase 14).

## Other changes

- `astro.config.mjs`: i18n routing set to `manual`. The built-in mode answered 404 for every page outside `/fr`, `/ar` and `/en`, including `/admin`. Every public URL was re-checked: `/` still redirects by browser language, and unknown pages still return 404.
- Public project pages show the main photo first in the gallery, and the client name when it's filled in (new `client` label in FR/AR/EN).
- `src/lib/media.ts` accepts the `.jpg` fallback (still only `projects/<slug>/<name>`).
- `wrangler.jsonc`: new `ADMIN_EMAIL` var (empty). `.dev.vars.example`: `DEV_ADMIN_EMAIL`.

## Tests and verification

- `npm run check`: 0 errors. `npm test`: 81 tests pass, 30 of them new:
  - Access token checks: valid token, forged, expired, wrong audience, wrong issuer, other email, missing configuration, dev bypass refused off localhost
  - CSRF
  - form validation
  - image signature and dimension reading
  - project management against real SQLite with the real migrations: unique slugs, publishing rules, cover and order, deletions returning every R2 key, photo limit
- Browser test (Playwright, with `wrangler dev` and the local D1 and R2), 23 checks, all passing:
  - Create a project with validation errors, then with correct data.
  - Reject a text file and a too-small photo with clear messages.
  - Upload three photos:
    - a 4032×3024 iPhone-style JPEG rotated by EXIF, with GPS → stored as a 1200×1600 WebP with no EXIF
    - a 2000×1500 PNG → stored as 1600×1200
    - a WebP
  - Progress bar shown during upload.
  - Change the main photo and the order; edit and save.
  - Draft not public (404), then published → visible at once on `/fr`, `/ar`, `/en`, the project list and the home page.
  - Delete a photo (confirmation; the file is gone from R2), unpublish (404 again), delete the project (all R2 files gone).
  - No console errors.
  - The test project was removed afterwards.
- API checks with curl:
  - cross-site Origin, missing Origin and form posts → 403
  - invalid fields → 400 with a message for each field
  - GIF → 415
  - full-size (not resized) photo → 400
  - SQL-like ID → 404

## Activating Cloudflare Access (Phase 14, needs your Cloudflare account; not done yet)

1. Cloudflare dashboard → **Zero Trust** → choose the **Free** plan. Cloudflare may ask for a payment card for the free plan; I will not add one without your approval.
2. **Settings → Authentication → Login methods**: keep **One-time PIN**, which sends a code by email.
3. **Access → Applications → Add → Self-hosted**:
   - name "O&H admin"
   - destinations `www.ohproclim.com/admin` and `www.ohproclim.com/api/admin`
   - session duration 24 h
4. **Policy**: Allow → Include → **Emails** → the one admin email.
5. Copy the application's **AUD tag** and the team domain (`<team>.cloudflareaccess.com`) into `wrangler.jsonc` → `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN` and `ADMIN_EMAIL`.
6. Test before announcing it:
   - `/admin` asks for the email code, and the code works.
   - A different email is refused.
   - The `workers.dev` URL `/admin` returns "Accès réservé".

Rollback: delete the Access application. The admin area then refuses everyone, because it fails closed.

## Open questions for you

1. **Which email will be the administrator's?** `ohproclim93@gmail.com` (the company's), or another one?
2. Phase 8 will add the rest of the dashboard: overview, services, reviews, quotes, FAQ and company information. For now `/admin` opens the projects directly.
