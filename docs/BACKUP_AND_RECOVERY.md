# Backups and recovery

This document covers how the company's data is protected, and how to get it back. The data is projects, photos, reviews, quote requests, services, FAQ, company details and the admin log.

- **Part A** is for the director (in French): what to do each month.
- **Part B** is for the person who maintains the site (developer).

> **Status (Phase 12, 2026-12-03).** Everything below was **tested on the local development copy** (Wrangler/Miniflare), including a full recovery drill (§B7). The production Cloudflare account does not exist yet (Phase 14), so:
> - the weekly automatic backup has **not yet run in production**;
> - the `--remote` commands have **not yet been run** against Cloudflare.
>
> Both are on the Phase 14 checklist (§B9). Until that check is done, do not consider the automatic backup proven.

---

## Part A — Pour le directeur (français)

### Ce qui est automatique

1. **Chaque dimanche, dans la nuit**, le site enregistre une copie complète de la base de données. Elle est rangée dans l'espace de stockage privé du site, chez Cloudflare.
   - Les **12 dernières** copies sont gardées, soit environ 3 mois.
   - Cette copie contient les réalisations, les services, les avis, les demandes de devis, la FAQ et les informations de l'entreprise.
2. **Cloudflare garde aussi l'historique des 7 derniers jours** de la base (« Time Travel »). Le développeur peut revenir à n'importe quelle minute de cette semaine.
3. **Les photos** ont une copie originale privée, séparée des photos publiques du site.

**Important :** toutes ces copies sont chez Cloudflare, sur le même compte que le site. Si le compte était perdu ou bloqué, elles seraient perdues aussi. C'est pourquoi une copie **sur votre ordinateur** est nécessaire.

### Ce que vous devez faire : une fois par mois (2 minutes)

1. Ouvrez le tableau de bord d'administration (`/admin`).
2. Dans la carte **« Sauvegardes »**, cliquez sur **« Télécharger une sauvegarde »**.
3. Un fichier `ohproclim-sauvegarde-AAAA-MM-JJ-HHMM.json` est téléchargé.
4. Rangez-le **en lieu sûr, hors de Cloudflare** : une clé USB, ou un dossier privé sur Google Drive ou OneDrive.
   - Gardez au moins les 3 derniers.
   - Ce fichier contient les noms et téléphones de vos clients : **ne le partagez pas**, et ne l'envoyez pas par e-mail ou WhatsApp.

La carte vous rappelle de le faire si votre dernière copie date de plus d'un mois.

### Les voyants de la carte « Sauvegardes »

| Ce que vous voyez | Ce que cela veut dire |
|---|---|
| ✅ « Dernière : *date* » | La sauvegarde automatique fonctionne. |
| ⚠️ « Elle date de plus d'une semaine » | La sauvegarde automatique ne s'est pas faite. Téléchargez une copie tout de suite, puis prévenez la personne qui gère le site. |
| ⚠️ « Aucune copie téléchargée » / rappel mensuel | Téléchargez une copie (voir ci-dessus). |

### Les photos

Les photos ne sont pas dans ce fichier : elles sont trop lourdes. La personne qui gère le site en fait une copie sur ordinateur avec une commande (§B3). Demandez-lui de le faire **tous les 3 mois**, et après chaque grosse série de nouvelles réalisations.

### En cas de problème

Ne supprimez rien et ne réessayez pas au hasard. Prévenez la personne qui gère le site et donnez-lui :
- votre dernier fichier de sauvegarde ;
- ce qui s'est passé, et quand (date et heure approximatives).

Une erreur faite il y a **moins de 7 jours** (suppression par erreur, par exemple) peut être annulée à la minute près.

---

## Part B — Developer guide

### B1. What protects what

| Layer | What it covers | Where it lives | Automatic? | Kept | Tested |
|---|---|---|---|---|---|
| **D1 Time Travel** | The whole database, at any minute | Cloudflare D1 | Yes (Cloudflare feature, always on) | 7 days (Free plan) | Documented by Cloudflare; not testable locally |
| **Weekly snapshot** | All 8 data tables (JSON) | PRIVATE R2 bucket, `backups/d1/auto-YYYY-MM-DD-HHMM.json` | Yes: Cron Trigger every Sunday 02:17 UTC | 12 newest (~3 months) | Locally. **Verify in production (§B9)** |
| **Director's monthly download** | Same JSON, made on demand | Director's computer / USB / private cloud drive | **No**: manual, reminded by the dashboard | As long as the director keeps it | Locally (E2E) |
| **SQL backup** (`npm run backup`) | Full schema + rows (`.sql`), self-checked by a test restore | Developer's computer, `backups/d1/` | **No**: manual | As long as kept | Locally |
| **Photo master copies** | Original WebP/JPEG of every project photo | PRIVATE R2 bucket (`projects/…`) | Yes: written at upload (Phase 10) | Until the photo is deleted in the admin | Locally |
| **Photo backup** (`npm run backup:photos`) | Every project photo + card copy | Developer's computer, `backups/r2/` | **No**: manual, incremental | Deleted photos are **kept** | Locally |
| **Legacy archive** | Old site code, images, Firestore export | `backups/2026-12-03/` (Phase 0) | — | Permanent | Phase 0 |

The **old Firebase data is not touched** by anything in this document.

What is **not** backed up:
- `rate_limits`: temporary anti-spam counters, rebuilt automatically.
- Secrets, which are set again with `wrangler secret put`.
- Cloudflare dashboard settings: Access policy, Turnstile widget, DNS. They are described in Phase 14 docs.

### B2. The weekly automatic snapshot

- **Code:**
  - `src/worker.ts`: a `scheduled` handler next to Astro's `fetch`. `wrangler.jsonc` points `main` at it.
  - `src/lib/server/backup.ts`.
- **Schedule:** `"triggers": { "crons": ["17 2 * * SUN"] }`. Cloudflare refuses `0` for Sunday (its schedules take `SUN` or 1–7). This is Sunday 02:17 UTC, i.e. 03:17 in Morocco (UTC+1; 02:17 during Ramadan, UTC+0).
- **What it does:**
  1. Reads every row of the 8 tables (fixed SQL, no input).
  2. Writes `backups/d1/auto-<stamp>.json` to the **PRIVATE** bucket with `Cache-Control: private, no-store`.
  3. Deletes the snapshots beyond the 12 newest.
  It only ever lists and deletes keys under `backups/d1/auto-`.
- **Privacy:** the PRIVATE bucket has no public URL. Snapshots are downloadable only by the admin, through `POST /api/admin/backups/download`, behind Cloudflare Access + JWT check + same-origin check + rate limit. Only names matching `auto-YYYY-MM-DD-HHMM.json` are accepted. Each download is written in the admin log ("Sauvegarde téléchargée").
- **Failure:** if a run fails, the error goes to the Worker logs. The job is not retried by this code: the next run is a week later. The dashboard turns amber when the newest snapshot is older than 8 days; that amber warning is the alarm.
- **Storage check:** "Photos et stockage" counts snapshots in the private bucket's size, and never treats them as unused files.

**Testing it locally.** Start `npx wrangler dev`, then:

```bash
curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=17+2+*+*+SUN"
```

This route exists **only in the local Wrangler dev server**. It is not part of the deployed Worker. The Phase 14 check confirms that on the real domain it does not run the job (§B9).

### B3. Developer commands

| Command | What it does |
|---|---|
| `npm run backup` | Full SQL backup of the **production** D1 to `backups/d1/ohproclim-prod-<date>.sql`, checked by restoring it into a temporary local database. `-- --local` for the local database. |
| `npm run backup:photos` | Copies every project photo (master + 800 px card copy) from production R2 to `backups/r2/`. It is incremental: it only downloads files that are new or changed (SHA-256 manifest `backups/r2/manifest.json`). `-- --local` for local storage. `-- --with-quotes` also copies the photos customers attached to quote requests. |
| `npm run restore:db -- <file.json> --local` | Restores a JSON snapshot into the **local** database (must be empty). |
| `npm run restore:db -- <file.json> --remote --confirm-remote` | Same, into the **remote** database currently named in `wrangler.jsonc` (must be empty; see §B5). |
| `npm run restore:photos -- --local` / `-- --remote --confirm-remote` | Puts the photos of `backups/r2/` back into the PRIVATE bucket. Each file's SHA-256 is checked first. `--only <key>` restores a single photo. Then run **"Réparer"** in the dashboard, which recreates the public copies of published projects. |
| `npm run db:migrate:local` / `db:migrate:remote` | Applies the SQL migrations in `migrations/`. |

`backups/d1/` and `backups/r2/` are ignored by Git. They contain customer data and must never be committed.

Remote commands need `npx wrangler login` on the company's Cloudflare account.

### B4. Restore with Time Travel (mistake in the last 7 days)

This is the fastest option for "I deleted something by mistake this week".

```bash
npx wrangler d1 time-travel info ohproclim-db           # current bookmark: WRITE IT DOWN first
npx wrangler d1 time-travel restore ohproclim-db --timestamp=2026-12-24T09:00:00Z
```

- The **whole** database goes back to that minute. Quotes, reviews or edits made since then are lost.
- You can undo the restore with the bookmark noted above, within the 7 days.
- Before restoring, download a snapshot from the dashboard. If needed, you can later copy back individual rows (for example new quotes) from that JSON file.
- Photos are not affected. If a restored project refers to a photo deleted since, "Photos et stockage" reports it as missing; delete it in the project and upload it again (or use `restore:photos --only <key>` if it is in `backups/r2/`).

### B5. Restore from a snapshot (older than 7 days, or database lost)

A restore **never overwrites the live database**. It goes into a **new, empty** database, and the site is then switched to it. The old database stays untouched, so you can switch back.

```bash
# 0. Keep a copy of the current state, even if broken (as long as it is still readable)
npm run backup

# 1. New empty database
npx wrangler d1 create ohproclim-db-restore-20261224

# 2. In wrangler.jsonc, d1_databases[0]: note the current database_name and database_id,
#    then replace them with the new ones (binding stays "DB")

# 3. Create the tables
npm run db:migrate:remote

# 4. Restore (checks: tables exist, migrations match, target empty; verifies row counts after)
npm run restore:db -- ~/Sauvegardes/ohproclim-sauvegarde-2026-12-21-0217.json --remote --confirm-remote

# 5. Photos, only if they are missing too (see B6)

# 6. Deploy: the site now uses the restored database
npm run deploy
```

Then open the admin. Check the projects, reviews and quotes. Run "Photos et stockage" → "Réparer" if it shows "À corriger".

- **Rollback:** put the old `database_name` / `database_id` back in `wrangler.jsonc` and run `npm run deploy`.
- **When satisfied:** commit the new `database_id`. Keep the old database for at least a month before deciding whether to delete it. It counts towards the free plan's limits: 10 databases and 5 GB per account (see `docs/audit/CLOUDFLARE_FREE_PLAN_VERIFICATION.md`).

Restoring a `.sql` file from `npm run backup` instead:

```bash
npx wrangler d1 execute DB --remote --file backups/d1/ohproclim-prod-YYYYMMDD-HHMM.sql
```

Use the same steps 1, 2 and 6 as above (new database, switch `wrangler.jsonc`, deploy). The file goes into the brand-new database **without** running migrations first, because the file creates the tables itself. Afterwards, run `npm run db:migrate:remote`: it will report the migrations as already applied, since the file also restores `d1_migrations` (tested locally: "No migrations to apply"). If it does not, stop and compare.

**What restore-db refuses** (all tested):
- a target that is not empty;
- a target missing tables or migrations that the backup needs;
- a file that is not a backup, or is truncated (row counts don't match);
- an unknown table or an invalid column name;
- `--remote` without `--confirm-remote`.

If the import itself fails halfway, the message says so. Create a new empty database and start again from step 1; never retry into a half-filled one.

### B6. Photo recovery

Photo files are **not** in the JSON/SQL backups. Only the list of photos is: `project_images.r2_key`.

| Situation | Fix |
|---|---|
| Public copies missing or wrong (`media.ohproclim.com`) | Dashboard → "Photos et stockage" → **"Réparer"**. It recreates them from the private master copies. |
| Master copies lost (bucket emptied or deleted) | Recreate the bucket if needed (`npx wrangler r2 bucket create ohproclim-private`). Then run `npm run restore:photos -- --remote --confirm-remote`, then "Réparer". |
| One photo missing | `npm run restore:photos -- --remote --confirm-remote --only projects/<slug>/<file>.webp`, then "Réparer". If it was never backed up, delete it in the project and upload it again. |
| Photos of the 13 migrated legacy projects | Also in the Phase 0 archive (`backups/2026-12-03/`). They can be re-imported with `scripts/migrate-legacy.ts` (see `docs/audit/MIGRATION_PLAN.md`). |

**How often to run `backup:photos`:**
- every 3 months;
- after adding several projects;
- always before any bucket operation.

It is incremental: only new photos are downloaded. Copy `backups/r2/` to an external drive afterwards.

### B7. Recovery drill (done locally, Phase 12)

The full recovery drill below was done on the local copy. Repeat it on production after Phase 14, and then once a year.

1. Downloaded a snapshot from the admin dashboard (API, as the director would).
2. Created an empty database (`--persist-to` a new folder) and applied the 4 migrations.
3. `restore:db` → "Restauration vérifiée". Running it a second time was **refused** (target not empty). A truncated file was refused. `--remote` without confirmation was refused.
4. Compared all 8 tables with the original: **identical, row for row**, including timestamps and the cover-photo links.
5. `backup:photos --local`: 26 files, 2.3 MB, 41 s. A second run downloaded nothing (incremental).
6. `restore:photos` into the new storage: a deliberately modified file was **refused** (checksum). The other 26 were restored.
7. Started the site on the restored copy. "Photos et stockage" showed 26 missing public copies → **"Réparer"** → OK.
8. Home, projects, a project page, a service, FAQ, reviews, sitemap and every photo were **byte-identical** to the original site.

The same checks run in `tests/backup.test.ts` on every commit (CI): snapshot completeness, restore round trip, refusals, retention and safety rules.

### B8. Schema changes (migrations) and backups

- Migrations live in `migrations/` (`0001_…` to `0004_…`). They are applied in order by `wrangler d1 migrations apply`, which records them in `d1_migrations`.
- **Before applying a migration to production:**
  1. `npm run backup` (SQL) and a dashboard download (JSON);
  2. note the Time Travel bookmark (`wrangler d1 time-travel info ohproclim-db`).
  If the migration goes wrong, Time Travel restores the database to just before it.
- **Adding a table:** add it to `BACKUP_TABLES` in `src/lib/server/backup.ts` **and** to `RESTORE_TABLES` in `scripts/restore-db.mjs`. A test fails until both lists match the schema, so a new table cannot be forgotten.
- **Old snapshots after a migration:** each snapshot records the migrations it was made with. To restore an old snapshot:
  1. apply **the same migrations** to the new database (an older set is fine: `restore-db` refuses only when the target is *missing* one);
  2. restore;
  3. then apply the newer migrations.
- Migrations are written to be additive (new columns with defaults, new tables). A migration that drops or renames a column must say so in its header, together with how older snapshots are restored.

### B9. Production verification checklist (Phase 14, after the first deploy)

These have **not** been possible in this sandbox (no Cloudflare account, no network to Cloudflare). Tick them on the day of deployment:

- [ ] **Workers & Pages → ohproclim → Settings → Triggers** shows the Cron `17 2 * * SUN`.
- [ ] `https://www.ohproclim.com/cdn-cgi/handler/scheduled` does **not** run the job. Expected: an error or 404; then check that no new `auto-` file appears in the bucket.
- [ ] On the first Monday after deploy, the dashboard shows "Dernière : dimanche …". Also check **R2 → ohproclim-private → backups/d1/**.
- [ ] Worker logs for that run show `[backup] stored backups/d1/auto-…`.
- [ ] Download a snapshot from the dashboard. Restore it with `restore:db --local` into an empty local database and compare the counts.
- [ ] `npm run backup` and `npm run backup:photos` work against production (after `wrangler login`).
- [ ] `wrangler d1 time-travel info ohproclim-db` answers.
- [ ] Make the first director download, and store it off Cloudflare.

### B10. Free plan impact (checked against `docs/audit/CLOUDFLARE_FREE_PLAN_VERIFICATION.md`)

| Resource | Free limit | Used by backups |
|---|---|---|
| Cron Triggers | 5 per account | 1 |
| Worker requests | 100,000 / day | 1 per week (cron) + 1 per download |
| Worker CPU | 10 ms per invocation (cron included) | Today about **0.3 ms**: 162 rows, ~56 KB. Measured locally: ~5 ms at about 4,000 rows (~1 MB). See the note below. |
| D1 rows read | 5 M / day | Every row once per snapshot: ~160 today |
| R2 storage | 10 GB-month | 12 × ~60 KB ≈ 1 MB today |
| R2 Class A (write/list) | 1 M / month | ~10 per month |
| R2 Class B (read) | 10 M / month | 1 per stored-snapshot download |

**CPU note.** The snapshot is built in the Worker, so its size is bounded by the 10 ms CPU limit. The admin log keeps 365 days, and quotes grow slowly, so the database should stay far below 4,000 rows for years. If it ever grows that large:
- the weekly run and the dashboard download may fail with a CPU-limit error;
- the dashboard warning (snapshot older than 8 days) shows it;
- `npm run backup`, which runs on the developer's computer and is not limited by Worker CPU, still works.

At that point, delete old quote requests in the admin, or split the snapshot per table. **No paid plan is needed or assumed.**

### B11. Privacy and retention

- Snapshots and SQL backups contain **customer personal data**: names, phone numbers, cities and descriptions from quote requests. Photos from `--with-quotes` are customer data too.
- Automatic snapshots are kept ~3 months and then deleted automatically. Ask the director to keep downloaded copies for a similar period, and to delete older ones.
- A deleted quote request stays in older backups until they expire. Say so if a customer asks for deletion. Within 3 months it is gone from the automatic copies; the director deletes it from downloaded copies by deleting old files.
- Never commit, e-mail or message a backup file.


## v3 additions

- The weekly snapshot and the restore script include the new tables `admin_notifications`, `push_subscriptions` and `notification_settings` (`notification_settings` is restored with `INSERT OR REPLACE`, since migration 0005 already seeds it).
- **Before any production migration**, `npm run deploy` exports the whole database to the private bucket: `ohproclim-private/backups/d1/pre-migration-<date>.sql` (`scripts/migrate-remote.mjs`). If that export fails, nothing is migrated or deployed. These files are not listed in the admin's backup card (which lists the weekly snapshots); download one with `npx wrangler r2 object get ohproclim-private/backups/d1/pre-migration-<date>.sql --remote --file backup.sql`. Restore a `.sql` export like the `npm run backup` files ("Restoring a `.sql` file" above). This is done at deployment time only: it is **not** an automatic backup.
- D1 Time Travel (point-in-time restore, last 7 days on the Free plan) remains available as before.
