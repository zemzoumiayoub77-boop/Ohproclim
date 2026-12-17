# Deployment

How to put the new site online on Cloudflare (free plan), step by step, with a way back at every step.

> **Status (2026-12-04): stage 1 partly done, nothing public.**
> - **Done (stage 1, B3):** Cloudflare account; D1 `ohproclim-db` (WEUR, id in `wrangler.jsonc`) with the 4 migrations; R2 buckets `ohproclim-media` and `ohproclim-private` (r2.dev off); content imported (10 projects, 13 photos = 26 files per bucket, 9 services, 6 FAQ, 1 review; `foreign_key_check` empty, `quick_check` ok); `check:legacy`: nothing new on the old site; Turnstile widget `ohproclim forms` (site key in `wrangler.jsonc`); secrets `IP_HASH_SALT` (by command) and `TURNSTILE_SECRET_KEY` (typed by the owner in the dashboard, type **Secret**; both checked as `secret_text` through the API). The first `secret put` created an empty Worker `ohproclim` with **no address** (workers.dev and previews off, checked through the API).
> - **Admin e-mail:** secret `ADMIN_EMAIL` set to the owner's own address **for testing**; to be replaced by the company address (B3.7, "Changing the admin e-mail") before the director uses the admin.
> - **Stage 2 done (2026-12-04, owner's approval):** zone `ohproclim.com` on Cloudflare **Free**; the 11 records copied identically (4 A + `www` CNAME **DNS only**, TTL 5 min; 5 MX + SPF TXT unchanged); Namecheap nameservers set to **Custom DNS** `carter.ns.cloudflare.com`, `kelly.ns.cloudflare.com`. Checked from outside: NS = Cloudflare, every record answers as before (TTL 300), the old site is still served by GitHub Pages. **Rollback:** Namecheap → Nameservers → *Namecheap BasicDNS*.
> - **Stage 3 in progress (approved 2026-12-04):** `media.ohproclim.com` connected to `ohproclim-media` (certificate active, photo served; `ohproclim-private` has no domain). Zero Trust **Free**, team `ohproclim.cloudflareaccess.com`; login method **One-time PIN** only; application `O&H admin` (24 h) on `v2.` and `www.ohproclim.com` paths `admin` and `api/admin`, policy *Allow* for the admin e-mail only; AUD tag in `wrangler.jsonc`; route `v2.ohproclim.com` added. `check:prod` ✓.
> - **Stage 3 deployed (2026-12-04, tag `deploy-2026-12-04-v2`, owner-approved GitHub run):** site live on `https://v2.ohproclim.com`. The run ended in error only on the backup schedule: Cloudflare refused `17 2 * * 0` (it takes `SUN` or 1–7); set to `17 2 * * SUN` through the API and in `wrangler.jsonc`. `check:live`: **43/43** after the owner switched on *Always Use HTTPS* and minimum TLS 1.2 (B4.4) in the dashboard.
> - Earlier: `npm run deploy` from the cloud session failed on the asset upload (proxy), hence GitHub Actions (§B11).
> - **Stage 4 done (2026-12-04, owner's approval, tag `deploy-2026-12-04-www`):** just before, `check:legacy` (nothing new) and `npm run backup` (61 rows, checked by test restore). Owner deleted the `www` CNAME and the 4 apex A records (GitHub Pages) and approved the GitHub deploy; the Worker now serves `www.ohproclim.com`, `ohproclim.com` (301 → www) and `v2.ohproclim.com`. Access application extended to `www` paths `admin` and `api/admin` (same AUD). `check:live`: **www 44/44**, v2 43/43; browser check of 12 pages on a phone viewport: no error, no overflow, no broken photo, phone menu OK. MX (5) and SPF unchanged. **Rollback:** B6.3 (re-create the 5 records of B4.1, DNS only, TTL 5 min, after removing the 2 custom domains).
> - **Admin e-mail switched to the company address (2026-12-04, owner's request):** Access policy *Directeur uniquement* and secret `ADMIN_EMAIL` both set to the company Gmail shown on the site; the owner's test address no longer opens the admin. Owner confirmed on a phone: admin login, test quote and test review all work.
> - **Setup token `ohproclim-etape1` deleted by the owner (2026-12-04)**; checked: Cloudflare answers *Invalid API Token*. Only `ohproclim-deploy-github` (GitHub environment `production`, until 2027-12-31) remains. Site unaffected.
> - **v2.ohproclim.com retired (2026-12-04, owner's request, tag `deploy-2026-12-04-v2-redirect`):** every address on `v2.` answers 301 to the same path on www (`canonicalHostRedirect`); the route stays only to serve that redirect. `check:live` www: 45/45. Then the owner removed the 2 `v2` hostnames from the Access application and `v2.ohproclim.com` from the Turnstile widget (dashboard); checked: `v2/admin` → 301 www, `www/admin` → Access login, check:live 45/45.
> - **Next (stage 5, B7):** owner's test quote and review with the real anti-robot check; old site (GitHub Pages on `main`) and Firebase kept untouched for 30 days; do not merge PR #1 into `main`. The live site (GitHub Pages + Firebase), the `main` branch and the e-mail records are untouched.
> - Every step that changes DNS is marked **🔶 DNS**.
> - Every step that needs the owner's approval first is marked **⛔ APPROVAL**.

- **Part A** (French) is for the director: what happens, what you must provide and approve.
- **Part B** is the technical procedure.

---

## Part A — Résumé pour le directeur

### Les 5 étapes

| Étape | Ce qui se passe | Change le DNS ? | Le public voit une différence ? | Retour en arrière |
|---|---|---|---|---|
| **1. Préparer Cloudflare** | Création du compte, de la base de données, du stockage des photos, de l'anti-robot. Chargement des 10 réalisations dans la nouvelle base | Non | Non | Rien à défaire (l'ancien site n'est pas touché) |
| **2. Confier le DNS à Cloudflare** 🔶 | Le domaine reste chez Namecheap. Seuls les « serveurs DNS » passent chez Cloudflare, avec **exactement les mêmes enregistrements** qu'aujourd'hui | Oui (serveurs DNS) | Non : l'ancien site reste en ligne | Remettre les serveurs DNS de Namecheap |
| **3. Site de test** 🔶 | Le nouveau site est mis en ligne à une adresse de test, `v2.ohproclim.com`, invisible des moteurs de recherche. Les photos passent par `media.ohproclim.com`. **Vous testez tout sur votre téléphone** | Ajout de 2 adresses nouvelles, rien de modifié | Non (adresse de test non publiée) | Supprimer les 2 adresses |
| **4. Bascule** 🔶 | `www.ohproclim.com` et `ohproclim.com` affichent le nouveau site | Oui (2 enregistrements remplacés) | **Oui** | Remettre les 2 anciens enregistrements : l'ancien site revient (en 5 minutes environ) |
| **5. Surveillance** | Vérifications pendant 30 jours ; l'ancien site et Firebase restent intacts pendant ce temps | Non | — | — |

Chaque étape marquée 🔶 attend **votre accord écrit** avant d'être faite.

### Ce dont j'ai besoin de vous avant l'étape 2

1. **Captures d'écran Namecheap** : *Domain List → ohproclim.com → Advanced DNS* (tous les enregistrements) **et** *Mail Settings* (règles de redirection d'e-mail). (REQUIRED_FROM_OWNER A1)
2. **Utilisez-vous une adresse e-mail en `@ohproclim.com` ?** Si oui, lesquelles. (A2, voir « E-mail » ci-dessous)
3. **L'adresse e-mail qui se connectera à l'administration** (une seule ; par défaut `ohproclim93@gmail.com`). Elle recevra un code à chaque connexion. (B7)
4. **Relecture** des textes arabes et anglais par un lecteur natif (E1), conseillée avant l'étape 4.

### E-mail : le point le plus important

Aujourd'hui, le courrier envoyé à une adresse `@ohproclim.com` est redirigé par le service **gratuit de Namecheap**. D'après la documentation de Namecheap, ce service ne fonctionne qu'avec les serveurs DNS de Namecheap. **Il est donc très probable qu'il s'arrête à l'étape 2.** Ce n'est pas confirmé noir sur blanc par Namecheap.

- **Si personne n'utilise d'adresse `@ohproclim.com`** (le site n'affiche que `ohproclim93@gmail.com`) : rien à faire, aucun impact.
- **Si une adresse est utilisée** : elle sera remplacée par le service **gratuit Cloudflare Email Routing**, qui fait la même chose (redirection vers Gmail). Je le configure juste après l'étape 2, avec les mêmes règles qu'aujourd'hui, **après votre accord**. Pendant les quelques minutes de transition, les serveurs d'envoi réessaient automatiquement : les messages sont normalement retardés, pas perdus.

L'adresse Gmail `ohproclim93@gmail.com` n'est **pas concernée** : elle ne dépend pas du domaine.

### Coût

**0 € attendu.** Une carte bancaire est enregistrée chez Cloudflare (décision D9 du 3 décembre). Elle est demandée pour l'accès à l'administration (Access) et pour le stockage des photos (R2) :
- **Access (gratuit)** n'est jamais facturé.
- **R2** serait facturé seulement au-delà de 10 Go de photos, 1 million d'écritures ou 10 millions de lectures par mois. Le site en est très loin (environ 2 Mo aujourd'hui).

Aucun autre service payant n'est utilisé.

### Ce que vous devrez tester à l'étape 3 (sur votre téléphone)

Liste complète en B5.4 : connexion à l'administration avec le code reçu par e-mail ; ajouter une réalisation avec photos, la publier, la voir sur le site ; laisser un avis ; envoyer une demande de devis ; bouton WhatsApp ; télécharger une sauvegarde.

---

## Part B — Technical procedure

### B1. Architecture (what is deployed where)

```
www.ohproclim.com ─┐
ohproclim.com ─────┼─► Cloudflare Worker "ohproclim" (Astro site + API + weekly backup)
v2.ohproclim.com ──┘        │  static files (CSS, JS, images) served by Workers Static Assets
                            ├─► D1 database  "ohproclim-db"
                            ├─► R2 bucket    "ohproclim-private"  (master photos, quote photos, backups; never public)
                            └─► R2 bucket    "ohproclim-media"    (published photos) ◄── media.ohproclim.com
/admin, /api/admin ─► Cloudflare Access (e-mail code) in front, plus the Worker's own token check
Forms ─► Cloudflare Turnstile (anti-robot)
```

- **Workers, not Pages.** The site is server-rendered (Astro + `@astrojs/cloudflare`). It is deployed as a **Worker with Static Assets**, which is Cloudflare's current path for this. Cloudflare Pages is not used.
- **Deployment runs `npm run deploy`,** which refuses to deploy unless the production checks, type checks, tests, build and browser-bundle check all pass. Since 2026-12-04 it runs in **GitHub Actions** (owner's choice, §B11), started by a `deploy-*` tag and **approved by the owner** in GitHub each time. The Cloudflare token is a secret of the protected GitHub environment `production`. Running `npm run deploy` from a developer computer still works the same way. (It cannot run from a Claude cloud session: its proxy breaks the asset upload.)
- **Release branch:** `main` is the only branch since 2026-12-17 (owner's choice): it holds the latest version, and the older work branches (v2/phase-*, v3, v4/visual-balance) were deleted after checking that all their commits are in `main`. Deploy only a commit of `main` whose CI is green, with a `deploy-*` tag. The old static site (GitHub Pages, Firebase front-end) is still in the history: commit `1bdbb6d` (2026-11-27). GitHub Pages no longer serves the domain (DNS points to the Worker since 2026-12-04); turn Pages off in GitHub › Settings › Pages.

### B2. Prerequisites

| | Item | Who |
|---|---|---|
| ☐ | Owner items in Part A (Namecheap screenshots, e-mail answer, admin e-mail) | Director |
| ☐ | A computer with Node 22.23+, Git, and this repository: `npm ci`, `npm run check`, `npm test`, `npm run test:e2e` all green | Developer |
| ☐ | Access to the Namecheap account (only the director, or with them, at stages 2 and 4) | Director |
| ☐ | The company Gmail address (Cloudflare account and Access codes) | Director |

### B3. Stage 1: Cloudflare account and resources (no DNS change)

**B3.1 Account.**
1. Create a Cloudflare account with the company e-mail.
2. **Turn on two-factor authentication** (My Profile → Authentication).
3. Add the payment method (decision D9) only when Cloudflare asks for it, which happens when enabling R2 and Zero Trust.
4. Billing: pick the **Free** plans only. Re-check the limits on the day (`docs/audit/CLOUDFLARE_FREE_PLAN_VERIFICATION.md`).

**B3.2 Command line.**

```bash
npx wrangler login          # opens the browser; choose the company account
npx wrangler whoami         # check it is the right account
```

**B3.3 Database (D1).**

```bash
npx wrangler d1 create ohproclim-db --location weur    # Western Europe, closest to Morocco (optional hint)
```

Copy the `database_id` it prints into `wrangler.jsonc` → `d1_databases[0].database_id`. Then:

```bash
npm run db:migrate:remote          # creates the tables (4 migrations)
```

**B3.4 Storage (R2).**
1. Enable R2 in the dashboard (R2 Object Storage → Purchase / Enable; the Free tier is included).
2. Create the two buckets:

```bash
npx wrangler r2 bucket create ohproclim-media
npx wrangler r2 bucket create ohproclim-private
```

Leave their public `r2.dev` address **disabled** (the default). `check:prod --secrets` checks it.

**B3.5 Content. ⛔ APPROVAL** (writes to the NEW database and buckets only; Firebase is only read from the Phase 0 export):

```bash
npm run check:legacy                                  # anything new on the old site since 2026-12-03?
npm run migrate:legacy -- --remote --confirm-remote   # 10 projects, 13 photos, services, FAQ, company details, 1 review
```

If `check:legacy` lists new reviews or projects, add them later through the new admin (stage 3), not to the script.

**B3.6 Turnstile (anti-robot).**
1. In the dashboard: Turnstile → Add widget.
   - Name: `ohproclim forms`.
   - Hostnames: `www.ohproclim.com`, `v2.ohproclim.com`. The free plan allows 10 per widget; `ohproclim.com` is not needed, because it redirects to www.
   - Mode: **Managed**.
2. Put the **site key** (public) into `wrangler.jsonc` → `vars.TURNSTILE_SITE_KEY`.
3. Set the **secret key**:

```bash
npx wrangler secret put TURNSTILE_SECRET_KEY        # paste the secret key
openssl rand -hex 32 | npx wrangler secret put IP_HASH_SALT
```

The first `secret put` offers to create the Worker if it does not exist yet: answer yes. It stays unreachable, because it has no address yet, and `workers_dev` and `preview_urls` are off.

Never commit or share the secret key. If it leaks, see `docs/SECURITY.md` §7.

**B3.7 Configuration values** (`wrangler.jsonc` → `vars`, committed; none of them is secret):

| Variable | Value | When |
|---|---|---|
| `PUBLIC_SITE_URL` | `https://www.ohproclim.com` (already set) | — |
| `MEDIA_BASE_URL` | `https://media.ohproclim.com` (already set) | — |
| `TURNSTILE_SITE_KEY` | site key from B3.6 | stage 1 |
| `ACCESS_TEAM_DOMAIN` | e.g. `ohproclim.cloudflareaccess.com` (B5.2) | stage 3 |
| `ACCESS_AUD` | Access application AUD tag (B5.2) | stage 3 |

| Secret (`wrangler secret put`, never in Git) | Value |
|---|---|
| `TURNSTILE_SECRET_KEY` | Turnstile secret key |
| `IP_HASH_SALT` | random, 64 hex characters (anti-spam counters; changing it only resets them) |
| `ADMIN_EMAIL` | the one login e-mail allowed into the admin (Part A, item 3). A secret only to keep it out of the **public** GitHub repository. `check:prod` refuses it in `vars` |

**Several administrators** (e.g. the director and a tester): put up to 3 e-mails in the secret, separated by commas (`direction@example.com, testeur@example.com`), **and** add each one to the Access policy (Include → Emails). Removing an e-mail from both closes its access.

**Changing the admin e-mail** (e.g. from a test address to the company's): `npx wrangler secret put ADMIN_EMAIL` (or dashboard → Workers & Pages → ohproclim → Settings → Variables and Secrets, type **Secret**), **and** the same e-mail in the Access policy (B5.2). Both must match, or the admin shows "Accès refusé". A secret change takes effect at once; no redeploy needed.

`DEV_ADMIN_EMAIL` must **never** exist in production. `check:prod` refuses to deploy if it does.

**GitHub** needs no secret and no setting change. CI already runs every check on each push (`.github/workflows/ci.yml`) and never deploys.

### B4. Stage 2: move the DNS hosting to Cloudflare. 🔶 DNS ⛔ APPROVAL

**Why:** Cloudflare Access, the Worker custom domains and the R2 custom domain (`media.`) require the zone to be on Cloudflare. A "partial" setup (keeping Namecheap DNS) is only available on paid Cloudflare plans. The **domain registration stays at Namecheap**; only the nameservers change.

**B4.1 Current records** (public view checked again on 2026-12-03, identical to `docs/audit/DNS_AND_HOSTING_SNAPSHOT.md`; compare with the owner's Namecheap screenshot, which may show more):

| # | Name | Type | Value | What it does | At stage 2 |
|---|---|---|---|---|---|
| 1–4 | `ohproclim.com` | A | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` | Old site (GitHub Pages) | **Copy as is**, proxy **off** (grey cloud) |
| 5 | `www` | CNAME | `zemzoumiayoub77-boop.github.io` | Old site (GitHub Pages, redirects to `ohproclim.com`) | **Copy as is**, proxy **off** |
| 6–10 | `ohproclim.com` | MX | `10 eforward1`, `10 eforward2`, `10 eforward3`, `15 eforward4`, `20 eforward5` (`.registrar-servers.com`) | Namecheap e-mail forwarding | **Copy as is** (see B4.3) |
| 11 | `ohproclim.com` | TXT | `v=spf1 include:spf.efwd.registrar-servers.com ~all` | SPF: which servers may send mail for the domain | **Copy as is** |
| — | anything else on the Namecheap screenshot (verification TXT, URL redirect…) | | | | **Copy as is**, or list it for a decision |

No DNSSEC is active (no DS record), so nothing has to be turned off at Namecheap first.

**Owner's Namecheap screenshots (2026-12-04): identical to the table above.**
- *Advanced DNS*: the 4 A records and the `www` CNAME only. *Mail Settings*: "Email Forwarding", which shows the SPF TXT (MX not listed on that page, but seen in public DNS).
- *Domain* tab: **Redirect Email: none defined** (no forwarder, no catch-all); Redirect Domain: none; DNSSEC off; nameservers "Namecheap BasicDNS".
- Registration valid until 2027-06-30, auto-renew on, WHOIS privacy on. The registration stays at Namecheap.
- **Consequence for B4.3:** no `@ohproclim.com` address receives mail today (forwarding is on but has no rule), so the move cannot lose e-mail. Records 6–11 are still copied as they are (owner's rule: keep the MX records).

**B4.2 Steps.**
1. Cloudflare dashboard → Add a domain → `ohproclim.com` → **Free** plan. Cloudflare scans and imports the records.
2. **Compare the imported records line by line** with the table above and the Namecheap screenshot.
   - Add what is missing. Delete nothing that exists at Namecheap.
   - Set records 1–5 to **DNS only (grey cloud)**, so traffic goes to GitHub exactly as today.
   - Lower the TTL of records 1–5 to **5 min** (300 s) to make stage 4 fast.
   - Take a screenshot of the final list.
3. Namecheap → Domain List → ohproclim.com → **Nameservers: Custom DNS** → enter the 2 nameservers Cloudflare shows. Write down the current setting ("Namecheap BasicDNS") for rollback.
4. Wait for Cloudflare to show **Active**: usually under an hour, up to 24–48 h.

**Verification:**
- `https://ohproclim.com` still shows the old site.
- Mail test, if an `@ohproclim.com` address is used (B4.3).
- `dig NS ohproclim.com` shows Cloudflare.

**Rollback:** Namecheap → Nameservers → **Namecheap BasicDNS**. The records are still there at Namecheap.

**B4.3 E-mail. ⛔ APPROVAL** (depends on the owner's answer A2):
- **No `@ohproclim.com` address in use:** keep records 6–11 as copied. Nothing else to do.
- **An address is in use:**
  1. Note its forwarding rules from the Namecheap *Mail Settings* screenshot.
  2. As soon as the zone is Active, go to Cloudflare → Email → **Email Routing** (free).
  3. Re-create the same rules (`adresse@ohproclim.com → ohproclim93@gmail.com`, for example) and confirm the destination address with the e-mail Cloudflare sends.
  4. Accept the MX/TXT changes Cloudflare proposes. **Records 6–11 are then replaced** by Cloudflare's own; Cloudflare shows them before applying.
  5. Send a test e-mail from another account and check it arrives.
  - **Rollback:** disable Email Routing, put records 6–11 back, and return the nameservers to Namecheap BasicDNS.
- **Not touched in any case:** a DMARC record (none today) and any outgoing mail setup. Nothing is added without a separate decision.

**B4.4 Zone settings** (they only affect proxied traffic, so nothing changes for the old site):
- SSL/TLS → Edge Certificates: **Always Use HTTPS: on**; Minimum TLS 1.2.
- **Web Analytics (RUM) automatic setup: off.** Cloudflare turns it on by default for proxied sites and injects `static.cloudflareinsights.com/beacon.min.js` into every page: blocked by our CSP (console errors), and the privacy page promises no audience measurement. Turned off by the owner on 2026-12-04; checked in a browser on `v2.` (no beacon, no console error).
- Leave everything else at the defaults. **Do not enable HSTS in the dashboard**: the site sends its own HSTS header for www only (`docs/SECURITY.md`).

### B5. Stage 3: test address and photo domain. 🔶 DNS (additions only) ⛔ APPROVAL

**B5.1 Photo domain.** R2 → `ohproclim-media` → Settings → Custom Domains → Connect **`media.ohproclim.com`**.
- This **adds** a record; it changes none.
- Leave the `r2.dev` address disabled.
- **Never connect a domain to `ohproclim-private`.**

**B5.2 Cloudflare Access (admin login).**
1. Zero Trust (left menu) → choose the team name `ohproclim` → **Free** plan. Payment details are requested but not charged (official).
2. Settings → Authentication → Login methods → add **One-time PIN** (code sent by e-mail).
3. Access → Applications → Add → **Self-hosted**:
   - Name: `O&H admin`. Session duration: **24 hours**.
   - Public hostnames (4 lines):
     - (`www.ohproclim.com` paths `admin` and `api/admin`: add them only at stage 4, **after** `www` points to the Worker, B6.2 step 4. While `www` is still GitHub Pages, Access sends the browser through `www` after login and lands on a GitHub 404; seen 2026-12-04.)
     - `v2.ohproclim.com` path `admin`
     - `v2.ohproclim.com` path `api/admin`
   - Policy: **Allow**, Include → **Emails** → the director's e-mail only (the same as the `ADMIN_EMAIL` secret).
4. Copy the application's **AUD tag** into `vars.ACCESS_AUD`, and the team domain (`ohproclim.cloudflareaccess.com`) into `vars.ACCESS_TEAM_DOMAIN`.

The Worker also checks the Access token itself (signature, audience, e-mail). A misconfigured Access application therefore still cannot open the admin to someone else (`docs/SECURITY.md` §1).

**B5.3 Deploy to the test address.** In `wrangler.jsonc`, add:

```jsonc
  "routes": [{ "pattern": "v2.ohproclim.com", "custom_domain": true }],
```

Then:

```bash
npm run check:prod      # configuration only; must say ✓
npm run deploy          # checks secrets + bucket privacy on Cloudflare, type checks, tests, build, bundle check, deploy
npm run check:live -- https://v2.ohproclim.com
```

- `deploy` **adds** the DNS record and the HTTPS certificate for `v2.ohproclim.com`. It cannot replace an existing record: Cloudflare refuses a custom domain on a hostname that already has one.
- `check:live` only reads. It checks:
  - the pages in 3 languages;
  - the security headers and HTTPS;
  - that the real Turnstile key is used;
  - that photos come from `media.`;
  - that **every admin page and admin API is refused** without login;
  - that the backup test route is absent;
  - that old addresses redirect;
  - that robots.txt blocks indexing of `v2.`

**B5.4 Acceptance by the director** (real phone, Android and/or iPhone, mobile data, then Wi-Fi):

| ☐ | Test |
|---|---|
| ☐ | `https://v2.ohproclim.com/fr/`, `/ar/`, `/en/`: pages, menu, photos, WhatsApp button |
| ☐ | `/admin`: the Cloudflare page asks for the e-mail; the code arrives; the dashboard opens. Another e-mail address is refused |
| ☐ | Add a test project with 2 phone photos → publish → visible on the site in 3 languages → unpublish → delete |
| ☐ | Leave a test review (real anti-robot check) → visible → delete it in the admin |
| ☐ | Send a test quote request with a photo → confirmation → WhatsApp button opens WhatsApp with the message → the request is in the admin → delete it |
| ☐ | Company details: the phone numbers and WhatsApp number are correct |
| ☐ | "Sauvegardes" → download a backup and keep it |
| ☐ | "Photos et stockage" shows "OK" |
| ☐ | Arabic and English texts proof-read (E1) |

Problems found here are fixed and redeployed. The public still sees the old site.

**Rollback:**
- Remove the `routes` entry and the custom domain (Workers & Pages → ohproclim → Settings → Domains & Routes).
- Disconnect `media.` from the bucket.
- The old site is not affected at any point.

### B6. Stage 4: switch www and ohproclim.com to the new site. 🔶 DNS ⛔ APPROVAL

Pick a quiet time (evening). It takes about 15 minutes, plus up to 5 minutes for DNS caches.

**B6.1 Just before.**

```bash
npm run check:legacy        # nothing new on the old site? (else add it in the new admin first)
npm run backup              # SQL backup of the new database
```

- Ask the director to **stop using the old admin** from now on.
- Check the last CI run of the deployed commit is green.

**B6.2 The change** (Cloudflare → DNS → Records; **only these 5 records change**):

| Record | Before | After |
|---|---|---|
| `www` CNAME | `zemzoumiayoub77-boop.github.io` | **deleted**, replaced by the Worker custom domain `www.ohproclim.com` (created by the deploy, proxied) |
| `ohproclim.com` A ×4 | `185.199.108–111.153` | **deleted**, replaced by the Worker custom domain `ohproclim.com` (redirects every address to `https://www.ohproclim.com`, same path) |
| MX ×5, TXT SPF (or Email Routing) | — | **unchanged** |
| `media`, `v2` | (stage 3) | unchanged |

**Order:**
1. Delete the `www` CNAME and the 4 apex A records. The site is unreachable until step 3, about 1–2 minutes.
2. In `wrangler.jsonc`:

   ```jsonc
     "routes": [
       { "pattern": "www.ohproclim.com", "custom_domain": true },
       { "pattern": "ohproclim.com", "custom_domain": true },
       { "pattern": "v2.ohproclim.com", "custom_domain": true }
     ],
   ```

3. `npm run deploy`.
4. Access → application `O&H admin` → add the public hostnames `www.ohproclim.com` path `admin` and `www.ohproclim.com` path `api/admin` (B5.2). Until then the Worker refuses `/admin` on www (fail closed); `v2.` keeps working.
5. `npm run check:live -- https://www.ohproclim.com`. This also checks `ohproclim.com → www`.
6. On a phone: home page, `/admin` login, a test quote (then delete it).

**B6.3 Rollback** (back to the old site within ~5 minutes):
1. Workers & Pages → ohproclim → Settings → Domains & Routes → remove `www.ohproclim.com` and `ohproclim.com`.
2. DNS → re-create exactly the records of B4.1 lines 1–5 (4 × A, 1 × CNAME), **DNS only**.
3. Remove the two lines from `routes` (and commit), so a later deploy does not re-create them.

The old site and Firebase were never changed, so they work again as before. GitHub Pages keeps its own HTTPS certificate.

### B7. Stage 5: after the switch

| When | What |
|---|---|
| Same day | `check:live` on www. In the dashboard: Workers → ohproclim → Logs, no errors |
| First Monday | The weekly backup ran: dashboard "Sauvegardes" shows Sunday's date. Also go through `docs/BACKUP_AND_RECOVERY.md` §B9 |
| First week | The director makes the first monthly backup download. Optional and free: Google Search Console, add `https://www.ohproclim.com` and submit `sitemap.xml` (DNS TXT verification = a new record, ⛔ approval) |
| Monthly | R2 usage (dashboard R2 → Overview) and Workers usage, compared with the free limits (B9) |
| After 30 days stable | Remove `v2.ohproclim.com` (route + custom domain, and from the Access application and the Turnstile widget). **Then**, and only with approval: retire the old site and Firebase (`docs/audit/MIGRATION_PLAN.md` §8). Until then GitHub Pages, the `main` branch and Firebase stay as they are |

### B8. Rollback summary

| Stage | How to undo | Time |
|---|---|---|
| 1 | Nothing public changed. Cloudflare resources can be deleted | — |
| 2 | Namecheap nameservers → Namecheap BasicDNS. Mail: B4.3 | up to a few hours (nameserver caches) |
| 3 | Remove custom domains `v2.` and `media.` | minutes |
| 4 | B6.3: remove Worker domains, re-create 4 A + 1 CNAME | ~5 min (TTL 300 s) |
| Data | `docs/BACKUP_AND_RECOVERY.md` (Time Travel 7 days, snapshots) | — |

### B9. Free plan limits (re-check on the day)

| Service | Free limit | Expected use |
|---|---|---|
| Workers requests | 100,000 / day (every page view and form counts) | far below for a local business site |
| Workers CPU | 10 ms per request / cron run | no photo processing in the Worker (done in the browser); backup measured at ~0.3 ms (`BACKUP_AND_RECOVERY.md` §B10) |
| D1 | 5 M rows read / day, 100 k written / day, 500 MB per database | small |
| R2 | 10 GB-month, 1 M Class A, 10 M Class B per month, free egress | ~2 MB today |
| Turnstile | 20 widgets, 10 hostnames per widget | 1 widget, 2 hostnames |
| Access | free up to 50 users | 1 |
| Cron Triggers | 5 per account | 1 |

Nothing here is unlimited. If a daily Workers or D1 limit is reached, requests fail until 00:00 UTC; nothing is billed on the free Workers plan. **R2 is the only service that bills automatically** beyond its free tier (decision D9).

### B10. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `deploy` stops with "Not ready for production" | Read the list: each line says what is missing (`scripts/check-production.mjs`) |
| `deploy`: "Hostname already has externally managed DNS records" | A record still exists for that hostname: B6.2 step 1 was skipped. Cloudflare never overwrites it by itself |
| `/admin` shows "Accès refusé" after the e-mail code | The login e-mail ≠ the `ADMIN_EMAIL` secret, or `ACCESS_AUD` / `ACCESS_TEAM_DOMAIN` wrong. Fix (B3.7), then `npm run deploy` if a `vars` value changed |
| Forms say the anti-robot check failed | Hostname missing in the Turnstile widget, or site/secret key mismatch |
| Photos missing on the site | Dashboard "Photos et stockage" → "Réparer"; check `media.ohproclim.com` is connected (B5.1) |
| Mail to `@ohproclim.com` no longer arrives | B4.3: Email Routing rule missing or destination not confirmed |

### B11. Deploying through GitHub Actions (`.github/workflows/deploy.yml`)

Owner's choice (2026-12-04). Nothing deploys on an ordinary push: only a **`deploy-*` tag** starts the workflow, and the job **waits for the owner's approval** in GitHub.

**One-time setup (owner):**
1. **Cloudflare token for GitHub**: Profile → API Tokens → Create Custom Token `ohproclim-deploy-github`.
   - Account: *Workers Scripts* Edit, *Workers R2 Storage* Read, *D1* Read, *Account Settings* Read.
   - **Since v3 (admin app + notifications):** *D1* **Edit** and *Workers R2 Storage* **Edit** are also needed, for the migration step below (backup of the database into the private bucket, then the migration). Without them the deployment stops before changing anything, with the message *"backup before migration failed, migration NOT applied … Nothing was deployed"*. To change it: Cloudflare → My Profile → API Tokens → `ohproclim-deploy-github` → Edit → set those two to Edit → Continue → Update token (the token value does not change; nothing to update in GitHub).
   - Zone `ohproclim.com`: *Zone* Read, *Workers Routes* Edit, *DNS* Edit.
   - End date: 1 year at most; renew it before it expires (the deploy then fails with 401 and nothing changes).
2. **GitHub** → repository → Settings → Environments → **New environment** `production`:
   - **Required reviewers**: tick, add the owner's account.
   - **Deployment branches and tags**: *Selected branches and tags* → Add rule → type **Tag**, pattern `deploy-*`.
   - **Environment secrets** → Add secret `CLOUDFLARE_API_TOKEN` = the token from step 1 (pasted only there).

**What `npm run deploy` does, in order (v3):** production config and secrets check → type checks → unit tests → build → browser-bundle check → `scripts/ensure-vapid.mjs` (creates the push key `VAPID_PRIVATE_KEY` once if it is missing; never printed) → `scripts/migrate-remote.mjs` (if the production database lacks a migration: exports it to `ohproclim-private/backups/d1/pre-migration-<date>.sql`, then applies the migrations; stops everything if the backup fails) → `wrangler deploy`. Every step must succeed for the next one to run.

**Each deployment:**
1. Commit the change (e.g. the `routes` of stage 4) on the release branch; wait for CI to be green.
2. `git tag deploy-YYYY-MM-DD-<what> && git push origin deploy-YYYY-MM-DD-<what>`.
3. Owner: GitHub → Actions → *Deploy* run → **Review deployments** → tick `production` → **Approve and deploy**. (Reject = nothing happens.)
4. When the run is green: `npm run check:live -- https://<address>`.

**Rollback of the code:** tag and deploy the previous good commit, or Cloudflare dashboard → Workers & Pages → ohproclim → Deployments → *Rollback* on the previous version (instant).

**Security:** the token exists only as an encrypted environment secret. GitHub gives it only to this job, and only after approval. It is never shown in logs, and forks and pull requests cannot read it. The workflow only runs `npm ci` and `npm run deploy` from the tagged commit.

