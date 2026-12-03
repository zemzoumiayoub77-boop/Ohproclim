# Phase 12: backups and recovery

Branch: `v2/phase-12`. Nothing is deployed and nothing was changed on the live site, Firebase or DNS.
The full procedures are in **`docs/BACKUP_AND_RECOVERY.md`**: Part A in French for the director, Part B for the developer.

## Honest status

- Everything here was **tested on the local development copy**, including a complete recovery drill.
- The production Cloudflare account does not exist yet, so two things remain unchecked:
  - The weekly automatic backup has **not yet run in production**.
  - The `--remote` commands have **not yet been run** against Cloudflare.
  Both are on a checklist for Phase 14 (§B9 of the doc).
- Every automatic copy lives **in the same Cloudflare account** as the site. The director's monthly download is the only copy outside Cloudflare, and it is **manual** (the dashboard reminds them).

## Summary

| | What | Automatic? |
| --- | --- | --- |
| Time Travel | Whole database, any minute of the last 7 days | Yes (Cloudflare, free) |
| Weekly snapshot | All data tables → private bucket, every Sunday 02:17 UTC, 12 kept (~3 months) | Yes (1 free Cron Trigger out of 5). Tested locally |
| Monthly download | "Sauvegardes" card → "Télécharger une sauvegarde" (JSON file) | **No**: manual, reminded after 31 days |
| Developer SQL backup | `npm run backup` (Phase 9), checked by a test restore | No |
| Photo backup | `npm run backup:photos`: all project photos to a computer, incremental, checksummed | No |
| Database restore | `npm run restore:db`: into a **new empty** database only, verified row counts | — |
| Photo restore | `npm run restore:photos`, then "Réparer" | — |

## What was done

### 1. Weekly automatic snapshot

- **How it works:**
  - `src/worker.ts` adds a `scheduled` handler next to the site.
  - `wrangler.jsonc` declares the Cron `17 2 * * 0`.
- **What it does:**
  1. Reads the 8 data tables with fixed SQL.
  2. Stores one JSON file in the **private** bucket (`backups/d1/auto-…json`, `private, no-store`).
  3. Keeps the 12 most recent.
  It never touches any other file.
- **Not backed up:** temporary anti-spam counters.
- **New tables:** a test fails if a new table is added to the schema but not to the backup.

### 2. "Sauvegardes" card on the dashboard

![Card](screenshots/01-carte-sauvegardes.png)

- **Statuses:**
  - green when the weekly backup ran in the last 8 days, otherwise an amber warning;
  - last download date, with a monthly reminder.
- **Downloads:**
  - one button for a fresh copy;
  - a list of the stored automatic copies, each downloadable.
- **Notice after a download:** the file contains customer contact details and must be kept private.
- **Protection of downloads:**
  - same checks as every admin action: Access, same-origin, rate limit;
  - only stored backup names are accepted;
  - each download is written in the admin log ("Sauvegarde téléchargée").

![Stored backups](screenshots/02-sauvegardes-automatiques.png)
![Mobile](screenshots/03-mobile-sauvegardes.png)

### 3. Restore and photo scripts

- **`scripts/restore-db.mjs`:**
  - refuses a non-empty target;
  - refuses missing tables or migrations;
  - refuses truncated or foreign files and invalid column names;
  - refuses `--remote` without `--confirm-remote`;
  - after the import, it checks every table's row count.
  - The SQL is written in an order that respects the project ↔ cover-photo links and keeps the original "last modified" dates.
- **`scripts/backup-photos.mjs`:**
  - copies master photos and card copies;
  - is incremental (SHA-256 manifest);
  - keeps photos later deleted on the site;
  - customer quote photos only with `--with-quotes`;
  - rejects unexpected file names.
- **`scripts/restore-photos.mjs`:** checks each checksum before uploading back to the private bucket.
- **"Photos et stockage":** counts backups in the private bucket's size and never treats them as unused.

### 4. Recovery drill (local)

1. Downloaded a backup from the admin.
2. Created an empty database and applied the migrations.
3. Restored it.
4. Restored the photos.
5. Clicked "Réparer".
6. Started the site on the restored copy.

**Result:**
- All 8 tables were identical row for row.
- 26 photo files were restored (2.3 MB); a tampered file was refused.
- Pages and photos were **byte-identical** to the original.

The `npm run backup` SQL restore was also re-checked: "No migrations to apply" afterwards.

### 5. Free plan impact

| Resource | Use |
| --- | --- |
| Cron Triggers | 1 of 5 |
| R2 storage | ~1 MB |
| R2 writes | ~10 per month |
| D1 | ~160 rows read per week |
| Worker CPU | ~0.3 ms today (limit: 10 ms per invocation) |

- Measured locally: about 5 ms at ~4,000 rows. The doc says what to do if the data ever grows that large; the dashboard warning would show it.
- No paid service was added.

## Checks

| Check | Result |
| --- | --- |
| `npm run check` | 0 errors |
| `npm test` | **188 passed** (13 new backup tests) |
| `npm run build`, `check:bundle`, `check:images` | OK; no secret in 31 browser files and 15 pages |
| E2E backup (new) | 18 checks passed |
| Security smoke, locked / open | 727 / 44 passed (new routes included; locked download → 401) |
| Earlier E2E: projects, reviews, quotes, admin, media, CSP, SEO | all passed (SEO crawl: 1,553 checks, 0 problems) |

**Notes on the checks:**
- The 2 console messages in the CSP test are external requests (Turnstile) blocked by the sandbox network. They are not CSP violations.
- `/cdn-cgi/handler/scheduled` answers on the **local** dev server only: it is Wrangler's test route. Phase 14 checks it does nothing on the real domain.

## Cleanup

These were removed from the local development data:
- the test quote request;
- the test automatic backup.

## For the director

Once a month, open the admin, click **"Télécharger une sauvegarde"**, and keep the file on a USB key or a private drive.
