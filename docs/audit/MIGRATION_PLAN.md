# MIGRATION_PLAN — Firebase/GitHub Pages ➜ Astro + Cloudflare (free tier)

Audit date: 2026-12-03 · Status: **draft, awaiting approval**. Nothing in this plan has been executed except the read-only backups (§1).

Guiding rules: no deletion of Firebase data · no DNS or production change before tested approval · no paid service · no invented content.

> **Update 2026-12-03:** this plan now follows [DECISIONS.md](DECISIONS.md) (D1–D8). Key changes: generic project titles (no client names), canonical `www`, pending legal fields left empty, and **no Cloudflare Access/R2 until the payment-card decision (B1)**. The architecture below is **Option A**; **Option B** (no card) is in §7 and in CLOUDFLARE_FREE_PLAN_VERIFICATION.md §3. Image compression runs **in the admin's browser**, because Workers Free allows 10 ms CPU per request.

---

## 1. Already done (Phase 0)

- [x] Legacy code + images archived → `backups/2026-12-03/legacy-site-main-1bdbb6d.tar.gz`
- [x] Firestore `realisations` (13) and visible `avis` (2) exported read-only → `backups/2026-12-03/firestore/`
- [x] Content, image and technical inventories written

## 2. Manual exports the director must do (I can't access these from here)

| # | What | How | Why |
|---|---|---|---|
| 2.1 | **Full Firestore export incl. hidden reviews** | Firebase console → Firestore → database `default` → collection `avis` → check for docs with `hidden = true` (or use the old admin `/admin/` → *Avis clients*, which lists hidden ones too). Screenshot or copy them. | Hidden reviews aren't publicly readable |
| 2.2 | Deployed Firestore rules | Console → Firestore → *Rules* → copy text into `backups/2026-12-03/firestore/deployed.rules` | Repo file differs from production |
| 2.3 | **Namecheap DNS zone** | Namecheap → Domain List → `ohproclim.com` → *Advanced DNS* → screenshot **all** records (A, AAAA, CNAME, **MX, TXT (SPF/DKIM/DMARC/verification)**, URL redirects) and *Mail Settings* section | Must be reproduced exactly; email must not break |
| 2.4 | GitHub Pages settings | GitHub → repo → Settings → Pages → screenshot (source branch, custom domain, HTTPS) | Rollback reference |
| 2.5 | Restrict Firebase web API key (optional) | Google Cloud console → APIs & Services → Credentials → key → HTTP referrers `ohproclim.com/*`, `www.ohproclim.com/*` | Reduce abuse until retirement |

## 3. Target architecture

```
Browser ──► www.ohproclim.com  (Cloudflare proxy, free SSL)
              │
              ▼
     Cloudflare Worker "ohproclim" (Workers Free + Static Assets)
       ├─ static, pre-rendered pages /fr /ar /en (Astro, prerender)
       ├─ on-demand pages: project list/detail, reviews (read D1 → no redeploy needed)
       ├─ /api/public/*  reviews + quote requests (Turnstile + rate limit + validation)
       └─ /admin, /api/admin/*  ← protected by Cloudflare Access (OTP email)
              + Access JWT verified in code on every admin API call
         bindings: D1 "ohproclim-db" · R2 "ohproclim-media"
media.ohproclim.com ──► R2 public bucket (WebP images)
```

- Stack: Astro + TypeScript + Tailwind; React islands only for interactive pieces (admin, forms, gallery lightbox); Lucide icons; self-hosted fonts (no Google Fonts call).
- Deployment: Workers Static Assets via the official `@astrojs/cloudflare` adapter (Cloudflare recommends Workers over Pages for new projects). GitHub → Cloudflare Workers Builds (git integration), or `wrangler deploy` from GitHub Actions.
- Why pages render from D1 on request: the brief requires a new project to appear **without redeploying**. Static marketing pages stay pre-rendered for speed; only data-driven pages read D1, with short edge caching.

## 4. Data mapping (Firestore ➜ D1)

| Legacy | New D1 table / column | Transformation |
|---|---|---|
| `realisations.titre` | `projects.title_fr` | **replaced by a generic title** per D3 (e.g. "Hôtel Marriott" → "Hôtel, Rabat"; "AXA Assurance" → "Bureaux, Kénitra"; "Lydec" → "Site industriel, Rabat"). The original title is kept only in the backup JSON, not in the new DB. EN/AR translated, then proof-read |
| `realisations.ville` | `projects.city` | copy |
| `realisations.service` | `projects.service_id` (FK → services) | map: "Climatisation hôtelière/commerce/bureaux/CHR" → Commercial HVAC; "Système VRV / centralisé / Solution industrielle" → Commercial HVAC; "Gainable & cassette" → Installation. Original text kept in `projects.legacy_service` |
| `realisations.annee` | `projects.project_date` | `YYYY-01-01` + flag "year only" |
| `realisations.order` | `projects.sort_order` | copy |
| `realisations.image` | `project_images` rows + R2 objects | photo series merged into one project (Marriott ×3, Magasin Kénitra ×2, Restaurant Casablanca ×2) → **13 docs ➜ ~9 projects** (pending approval) |
| — | `projects.client_name` | left **empty** (D3); filled only with documented authorisation |
| — | `projects.description_{fr,ar,en}` | new text needed (none exists) |
| — | `projects.status` | `published` for approved ones, else `draft` |
| `avis.nom/note/texte/createdAt` | `testimonials.name/rating/text/created_at` | copy; `createdAt` ms → ISO |
| `avis.ville` | `testimonials.city` (optional) | copy, if decision = keep |
| `avis.hidden` | `testimonials.status` (`published`/`hidden`) | map |
| `defaults.js services` | `services` (+ `_fr/_ar/_en` columns) | FR copy + translations from `i18n.js`, claims fixed |
| `defaults.js faq` | `faqs` | same |
| `defaults.js content` (phones, email, WhatsApp, socials, zones) | `company_settings` (key/value) | copy |
| Firebase Auth admin | Cloudflare Access policy (email `ohproclim93@gmail.com` or the email you choose) | — |

Migration is done by a **re-runnable script** (`scripts/migrate-legacy.ts`) that reads the backup JSON, uploads converted WebP images to R2 (EXIF/GPS stripped) and writes an idempotent SQL seed file applied with `wrangler d1 execute`. It is tested first on the local D1 emulator.

## 5. Phase order & checkpoints

| Phase | Output | Checkpoint |
|---|---|---|
| 1 | Astro skeleton, Wrangler config, D1 schema & migrations, local dev | You approve the stack + answers to audit §6 |
| 2 | Design system (navy/white/grey/blue), components | Screenshots for approval |
| 3–4 | FR/AR/EN routing + public pages | Preview URL `*.workers.dev` (not the real domain) |
| 5–8 | Projects, reviews, quotes + WhatsApp, admin | Tested on preview with Access enabled |
| 9–10 | D1 + R2 hardening, upload pipeline | — |
| 11 | SEO (hreflang, sitemap, schema), Core Web Vitals | Lighthouse report |
| 12 | Backup scripts + recovery guide | Restore test performed |
| 13 | Full test pass | Test report |
| 14 | DNS plan **presented for approval**, then switch | **Your explicit go** |

The old site stays online on GitHub Pages and Firebase stays untouched during phases 1–13.

## 6. DNS cut-over (Phase 14, for approval later, not executed)

> **Superseded by `docs/DEPLOYMENT.md`** (Phase 14): same principles, with a test address (`v2.ohproclim.com`) before the switch, the exact record-by-record changes, and a rollback for each stage. The text below is kept for reference.

Recommended path: **add `ohproclim.com` to Cloudflare as a Free zone and change the nameservers at Namecheap** (registrar stays Namecheap). This is needed for Access, Workers custom domains and `media.` on R2.

1. Cloudflare imports the existing zone → **compare against the Namecheap screenshot (§2.3) and DNS_AND_HOSTING_SNAPSHOT.md**, re-add any missing record, especially the **5 `eforward*.registrar-servers.com` MX records and the SPF TXT** (DNS only, grey cloud). ⚠️ Email currently uses **Namecheap Email Forwarding**; confirm it keeps working with external nameservers, or switch to the free Cloudflare Email Routing (only with approval, and only if an `@ohproclim.com` address is actually used, see REQUIRED_FROM_OWNER A2).
2. Lower TTLs beforehand where possible.
3. Change nameservers at Namecheap → wait for Cloudflare "Active".
4. Attach `www.ohproclim.com` (+ apex redirect) to the Worker as Custom Domains; `media.ohproclim.com` to the R2 bucket.
5. Verify HTTPS, email send/receive, Access login, forms.

**Rollback**: switch nameservers back to *Namecheap BasicDNS* (records preserved there) → the GitHub Pages site serves again. Propagation can take up to 24–48 h, so the cut-over should happen at a low-traffic time. Keep the GitHub Pages deployment and the `CNAME` file until the new site has been stable for ≥ 30 days.

## 7. Risks & fallbacks

| Risk | Mitigation |
|---|---|
| Zero Trust **requires** payment details (official); R2 needs an "R2 subscription" (card) | **No card is added without approval (D8).** Option A: add the card (expected €0; R2 bills only beyond 10 GB / 1 M writes / 10 M reads per month). Option B, **no card**: images in **D1 BLOBs** (≤ 1.5 MB WebP, under D1's 2 MB row limit) served via the Worker with long edge caching; admin protected by **passkey (WebAuthn)** login built into the Worker, plus a one-time setup code. Switching B → A later is a scripted copy |
| Workers Free 100 k req/day exceeded | Static assets and edge-cached pages reduce Worker invocations; site keeps serving cached pages. Far above expected traffic |
| Review spam (instant publication) | Turnstile + honeypot + per-IP rate limit + duplicate hash + length limits + admin hide/delete |
| Translation quality (AR/EN) | Reuse `i18n.js` but require native proof-reading before launch |
| Data loss | Documented D1 export (`wrangler d1 export`) + R2 sync script; D1 Time Travel (**7 days on Free**, verified) as an extra safety net. No claim of automatic backups unless a free scheduled mechanism is verified (Cron Trigger → export candidate, to be evaluated in Phase 12) |
| Email outage at DNS switch | MX/TXT verified before nameserver change; rollback path above |

## 8. Firebase retirement (after ≥ 30 days stable, and only with approval)

- Do **not** delete the Firebase project or data. Optionally switch Firestore rules to read-only (`allow write: if false`) once the new site is live, so no new reviews land in the old database.
- Keep the backup JSONs and the archive in the repo (branch `audit/phase-0` or `backups/` on `main`).
