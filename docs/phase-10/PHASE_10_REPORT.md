# Phase 10: private photo storage (R2) and no secrets in the browser

Branch: `v2/phase-10`. Nothing is deployed and nothing was changed on the live site, Firebase or DNS.
The details are in `docs/SECURITY.md`, section "Photos (Cloudflare R2)".

## The problem fixed

Before this phase, every project photo went straight into the **public** bucket (`media.ohproclim.com`), **including photos of draft projects**.

Someone who obtained or guessed the address of a draft photo could see it before the director decided to publish it. Examples: a client's home, or a site not yet authorised for publication.

## How it works now

| | Private bucket `ohproclim-private` | Public bucket `ohproclim-media` |
| --- | --- | --- |
| Draft project photo | ✅ master copy | ❌ not there |
| Published project photo | ✅ master copy | ✅ copy |
| Quote request photo | ✅ | ❌ never |

- **Publish:** the photos are copied to the public bucket *before* the project appears on the site. If a master copy is missing, publishing is refused with a clear message instead of showing a broken photo.
- **Unpublish:** the public copies are removed; the private copies stay, ready for the next publication.
- **Delete** (a photo or a whole project): every copy is removed.
- **Add a photo to a published project:** it goes online at once, as before.
- **Admin screens:** photos are shown through a new Access-protected route (`/api/admin/media/…`) that reads the private copy. Drafts look exactly as before for the director, but are not public.
- **Cache:** public photos are now cached for **1 day** instead of 1 year. A removed photo can stay in a cache for at most 24 hours, and only for someone who already has its exact address.
- **For the director:** nothing changes in daily use.

## New on the dashboard: "Photos et stockage"

- **What it shows:**
  - the number of photos and the **space used out of the 10 GB free**, with a warning above 80 % (Cloudflare bills R2 beyond the free tier);
  - whether every photo is where it should be.
- **When something is wrong:** it lists the problems in plain French, and **"Réparer"** fixes them after a confirmation:
  - public copies of drafts are removed;
  - missing online copies are restored;
  - missing master copies are recreated;
  - unused private files are deleted, such as the photo of a quote request deleted by hand.
- **Safety limits:**
  - files uploaded less than an hour ago are never touched, so an upload in progress is safe;
  - nothing outside the `projects/` folder of the public bucket is touched.
- **A photo found nowhere** cannot be fixed automatically. The card names its project, with a link, so the photo can be uploaded again.
- **Log:** each repair appears in "Dernières modifications".
- **Free-plan safeguard:** this is the "R2 usage shown in the admin overview" promised in decision D9.

| All in order | To fix | After "Réparer" |
| --- | --- | --- |
| ![](screenshots/01-stockage-ok.png) | ![](screenshots/03-stockage-a-corriger.png) | ![](screenshots/05-stockage-repare.png) |

**Existing local data:**
- The 13 legacy photos (26 files) predated this phase and existed only in the public bucket.
- The first repair created their private master copies.
- It also deleted 1 quote photo whose request had been removed during earlier tests.
- **Production:** the migration script now uploads legacy photos to both buckets, so no repair is needed after Phase 14.

## No secrets in the browser

- **No R2 credentials anywhere:**
  - all uploads go through the Worker, which uses Cloudflare's built-in bucket access, so there is no R2 key or token in the code or in the browser;
  - the quote form and the admin send photos to the Worker, never directly to R2.
- **New `npm run check:bundle`**, run in **CI** after every build and by `npm run deploy`:
  - **What it scans:** every file sent to browsers.
  - **It fails on:**
    - a secret (Turnstile secret key, real or test), a secret's name (`TURNSTILE_SECRET_KEY`, `IP_HASH_SALT`…) or an admin setting;
    - R2/S3 credentials or an API token name;
    - a private key;
    - a reference to the private bucket;
    - server-only code (database queries, Access token checks).
  - **Locally:** it also searches for the actual values in `.dev.vars`.
  - **With `--pages <url>`:** it also scans the server-rendered public pages, which are not in the build folder.
  - **Proof it works:** a planted test secret and a planted R2 address were both caught.
- **New code rule (test):** browser components may only import *types* from server code, never server code itself.
- **New online check in `npm run check:prod -- --secrets`** (run by `npm run deploy`):
  - the private bucket has **no public address** (no r2.dev URL, no custom domain);
  - the media bucket is public **only** through `media.ohproclim.com`.

## Bug found and fixed during testing

The browser test found that the dashboard's "Réparer" button was refused by the Phase 9 CSRF protection. The button sent a change request with no JSON body, which the protection correctly rejects.

The shared admin request helper now always sends JSON for changes, so this cannot happen again with future buttons.

## Tests

- **Static checks:** `npm run check` reports 0 errors, 0 warnings and 0 hints.
- **Unit tests:** `npm test` passes **160 tests**, 15 of them new:
  - draft photos only in private;
  - publish copies first, unpublish removes, adding to a published project goes online at once;
  - publishing refused (project stays a draft) when a master copy is missing;
  - delete removes everything;
  - storage check: every problem type, recent uploads and other folders untouched, a missing photo reported with its project;
  - bundle scanner: clean bundle, planted secrets, `.dev.vars` values;
  - R2 exposure check;
  - the import rule above.
- **New browser test for Phase 10:** **40 checks** pass, with no console errors:
  - draft photos return 404 publicly but load in the admin (editor and list);
  - publish makes them public and the public page shows them;
  - a photo added while published goes online at once;
  - unpublish removes all public copies and keeps the private ones;
  - a hand-made leak (draft photo copied to the public bucket) is detected, repaired from the dashboard and logged;
  - deleting the project removes every copy;
  - the admin photo route refuses quote photos and path tricks;
  - no horizontal overflow on a phone.
- **Live security checks:**
  - Access locked: **677 checks** (27 admin routes, the 3 new ones included);
  - admin signed in: **44 checks**;
  - bundle and public page scan: 29 files and 15 pages, all clean.
- **Earlier browser tests re-run:**
  - Projects (Phase 5): 21 checks;
  - Reviews (Phase 6): 12 checks;
  - Quotes (Phase 7): 26 checks;
  - Admin (Phase 8): 39 checks.
  - All pass.
  - **Test change:** the projects test now checks draft photos through the admin route, because the public address correctly returns 404 for drafts.
- **Local data:** test data was removed afterwards. The local database is back to 10 projects, 13 photos, 9 services, 6 FAQ entries, 1 review and no quote requests. The storage check reports everything in order.

## Free-plan impact (R2: 10 GB storage, 1 M writes and lists, 10 M reads per month)

- **Storage:** published photos are stored twice (private and public). Today that is 4.4 MB in total, about 0.04 % of the 10 GB.
- **Publishing a project:** 1 read and 1 write per file (2 files per photo). A 10-photo project uses 20 writes.
- **Each dashboard view:** 3 list operations for the storage check. Even 100 views a day is about 9,000 a month, against 1 million.
- **Public visitors:** no change.

## Screenshots (`docs/phase-10/screenshots/`)

1. `01-stockage-ok.png`: storage card, everything in order.
2. `02-brouillon-apercu-prive.png`: draft project photos shown in the admin from the private bucket.
3. `03-stockage-a-corriger.png`: the check finding a leaked draft photo.
4. `04-confirmation-reparation.png`: confirmation before repair.
5. `05-stockage-repare.png`: after repair.
6. `06-mobile-stockage.png`: the card on a phone.
