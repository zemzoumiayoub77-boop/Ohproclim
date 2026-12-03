# PROJECT_AUDIT — O&H PRO CLIM (legacy site)

Audit date: 2026-12-03 · Repository: `zemzoumiayoub77-boop/Ohproclim`, branch `main`, commit `1bdbb6d` (5 commits, last pushed 2026-11-27).
**Nothing was changed** on the production site, Firebase, DNS or the `main` branch. All audit files live on branch `audit/phase-0`.

Companion documents: [CONTENT_INVENTORY.md](CONTENT_INVENTORY.md) · [IMAGE_INVENTORY.md](IMAGE_INVENTORY.md) · [MIGRATION_PLAN.md](MIGRATION_PLAN.md) · [DECISIONS.md](DECISIONS.md) · [CLOUDFLARE_FREE_PLAN_VERIFICATION.md](CLOUDFLARE_FREE_PLAN_VERIFICATION.md) · [DNS_AND_HOSTING_SNAPSHOT.md](DNS_AND_HOSTING_SNAPSHOT.md) · [REQUIRED_FROM_OWNER.md](REQUIRED_FROM_OWNER.md)

> **Update 2026-12-03 (second pass):** the owner's decisions are recorded in DECISIONS.md and take precedence over this file. Hosting and DNS are now verified (GitHub Pages, Namecheap BasicDNS, Namecheap email forwarding). Cloudflare limits were verified against official docs. Cloudflare Access and R2 require payment details (see the verification file, §3).

---

## 1. What exists today

| Aspect | Current state |
|---|---|
| Type | One-page static site, hand-written HTML/CSS/vanilla JS (no build step, no framework) |
| Files | `index.html` (119 KB, inline CSS ~750 lines + inline JS), `admin/index.html` (33 KB), `store.js`, `site.js`, `defaults.js`, `i18n.js` (43 KB), `lang.js`, `enhance.css/js`, `config.js`, `firestore.rules`, `sitemap.xml`, `robots.txt`, `CNAME`, 22 images (~2.3 MB) |
| Hosting | **GitHub Pages (verified 2026-12-03)**: apex `ohproclim.com` serves the site; `www` 301-redirects to the apex. The live files are byte-identical to `main` @ `1bdbb6d`. DNS: Namecheap BasicDNS; email = Namecheap Email Forwarding. See DNS_AND_HOSTING_SNAPSHOT.md |
| Domain | `ohproclim.com` registered at Namecheap (per brief). Code uses the **apex** `https://ohproclim.com/` as canonical; the brief names `https://www.ohproclim.com/`. |
| Database | Firebase Firestore, project `ohproclim`, **named database `default`** (not the usual `(default)`). Collections: `realisations` (13 docs), `avis` (≥2 visible docs), `settings` (empty, `settings/site` does not exist). |
| Images | Static files in the repo. Firebase Storage is not used. The admin can embed base64 JPEG in Firestore docs, but no document does. |
| Admin | `/admin/`: Firebase Auth email + password, admin = `ohproclim93@gmail.com` (hard-coded in rules). Features: projects CRUD + reorder, reviews hide/delete/add, edit texts/contacts, services, FAQ, zones, announcement banner, accent colour, JSON export/import of settings. |
| Languages | FR source; EN + AR by **client-side DOM text replacement** (`lang.js` + `i18n.js`, 315 strings). Arabic switches `dir="rtl"`. Language via `?lang=` / localStorage; **single URL for all languages**. |
| Contact | WhatsApp deep links (`wa.me/212649811813`) with per-section prefilled messages, floating WhatsApp button, `tel:` and `mailto:` links. **No quote form**: everything goes through WhatsApp. |
| Reviews | Public form (name, city, rating, text) writes directly to Firestore and is published immediately. Anti-spam: hidden honeypot field + **client-side** 60 s localStorage throttle. |

## 2. Strengths worth keeping

- Contact data, service descriptions, FAQ, AC-type explanations and 13 real project photos (see inventories).
- Large EN/AR translation memory in `i18n.js`.
- Text from users is HTML-escaped (`esc()`) before rendering, so no obvious stored-XSS in reviews.
- Per-section WhatsApp prefilled messages: a good conversion idea, which we will keep.
- Already has JSON-LD `HVACBusiness`, OG tags, sitemap and robots.

## 3. Problems found

### 3.1 Business / content (highest priority: legal and trust risk)

1. **Contradictory or unverifiable claims**: "Depuis 2011", "15 ans d'expérience", "150+ clients", "des milliers de clients", while the brief states this is a **new company**. Must be confirmed or removed.
2. **Certifications that appear invented or inapplicable**: *RGE* and *Qualiclimafroid* are **French** certifications; "Partenaire agréé Daikin/Mitsubishi/Samsung/LG/Carrier" requires brand agreements. The brief forbids invented certifications.
3. **Guarantees**: "réponse sous 4h garantie", "économies d'énergie garanties". These are legal commitments.
4. **Named clients** (Marriott, Le Méridien, AXA, Lydec, The View) used as references without documented permission.
5. Legal pages ("Mentions légales", "Confidentialité") are dead `#` links. No legal identifiers (ICE/RC). The new quote form will collect personal data, so a privacy notice under **Moroccan law 09-08 (CNDP)** is required.
6. "Ventilation" is advertised but has no content; "Réfrigération", "Pompe à chaleur" and "Bilan énergétique" exist but are not in the new brief's service list.

### 3.2 Technical

1. **SEO**: EN/AR are injected by JavaScript on a single URL, so search engines index only French. Sitemap lists `#anchors`, which are ignored. No per-service or per-project pages.
2. **Performance**: 119 KB HTML with ~750 lines of inline CSS; Google Fonts (3 families) render-blocking; custom cursor + particle animation + splash screen (hidden up to 2.5 s); Firebase SDK (~150 KB+) loaded from gstatic on every visit; full-size JPEGs (up to 264 KB) with no responsive sizes or WebP.
3. **Data integrity**: the repo `firestore.rules` file **does not match** the deployed rules (an unfiltered list of `avis` is denied in production, which the repo file would allow). The deployed rules are unknown → the director must export them from the console.
4. **Anti-spam is client-side only**: anyone can POST directly to Firestore with the public API key and bypass the honeypot and throttle. Only field lengths are enforced server-side. No CAPTCHA, no server rate limit, no duplicate detection. `createdAt` is client-supplied (can be forged).
5. **Admin auth**: password-only Firebase Auth (no 2FA). Admin email is hard-coded in rules. Acceptable, but replaced by Cloudflare Access OTP in the new stack.
6. **Old admin export** covers only settings; "photos et avis ne sont pas inclus". **There is no backup procedure for reviews and projects today.**
7. **Accessibility**: the custom cursor hides the native cursor on desktop, the splash screen delays content, and many emoji are used as icons with no text alternative. A focus style does exist.
8. Duplicated data: the project list exists in **three places** (`defaults.js`, inline `DEFAULT_REAL` in `index.html`, Firestore).
9. Firebase **Spark plan** dependency: the brief requires removing Firebase entirely.

### 3.3 Security notes

- `config.js` contains the Firebase **web API key**. This is by design public (not a secret); security relies on Firestore rules. When Firebase is retired, the key becomes irrelevant, but **do not delete the Firebase project** (brief: never delete old data). We recommend restricting the key to the `ohproclim.com` HTTP referrers in Google Cloud console in the meantime.
- No secrets, tokens or passwords were found in the repository or its history (5 commits checked by file listing; `config.js` is the only config file).

## 4. Backups created during this audit

Location: `backups/2026-12-03/` on branch `audit/phase-0`.

| File | Content |
|---|---|
| `legacy-site-main-1bdbb6d.tar.gz` | Full snapshot of the legacy site (all code + all 22 images) at commit `1bdbb6d` |
| `firestore/realisations_raw.json` + `realisations.json` | All 13 project documents (raw Firestore REST format + normalised) |
| `firestore/avis_visible_raw.json` + `avis.json` | The 2 **visible** reviews |
| `SHA256SUMS` | Integrity checksums |

Export method: **read-only** Firestore REST queries identical to those the public website makes (`runQuery`). No write, no rules change.

**Not exportable from here (needs the director, see MIGRATION_PLAN §2):**

- Hidden reviews (if any): rules block public reads of hidden docs.
- The deployed Firestore security rules.
- Firebase Auth user list (only for the record; the admin account is not migrated).
- Namecheap-only settings (URL redirects, email-forwarding rules). The **public** DNS records were captured on 2026-12-03 in DNS_AND_HOSTING_SNAPSHOT.md.
- ~~Live site check~~: done on 2026-12-03 (GitHub Pages, identical to `main`).

## 5. Cloudflare free-plan facts checked (for Phase 1)

> **Superseded** by [CLOUDFLARE_FREE_PLAN_VERIFICATION.md](CLOUDFLARE_FREE_PLAN_VERIFICATION.md) (verified directly against official docs, with page dates). Notable additions there: **10 ms CPU per request** on Workers Free, static-asset requests **free and unlimited**, Turnstile free up to 20 widgets, D1 Time Travel 7 days, and **official confirmation that Zero Trust Free requires payment details**.

Initial check, kept for history (via search, before direct doc access):

| Service | Free allowance found | Fit for O&H |
|---|---|---|
| Workers (Free) | 100,000 requests/day, reset 00:00 UTC; error 1027 when exceeded | ✅ Far above expected traffic. Static assets are served by Workers Static Assets |
| Hosting choice | Cloudflare now recommends **Workers + Static Assets** over Pages for new projects; the current Astro Cloudflare adapter **no longer targets Pages** | → Use **Workers Static Assets** (the "appropriate Workers deployment" option in the brief) |
| D1 | 500 MB per database, 5 GB total, 10 databases, **5 M rows read/day, 100 k rows written/day** | ✅ Ample |
| R2 | 10 GB-month storage, 1 M Class A ops/month, 10 M Class B ops/month, **free egress** (Standard class only) | ✅ ~thousands of WebP photos |
| Images transformations | **5,000 unique transformations/month** free, works on R2 images; over the limit new transforms fail (error 9422), **no charge on Free plan** | ✅ Optional; we'll pre-compress in the browser anyway |
| Zero Trust / Access | Free up to **50 users** | ✅ 1 admin |
| Turnstile | Free; exact limits **not confirmed** by search | Verify in Phase 1 |
| Workers Rate Limiting binding | Exists (`simple` type, 10 s / 60 s periods); **free-plan availability not explicitly confirmed** | Verify; fallback = D1-based limiter |

⚠️ **Payment card**: community reports say Cloudflare asks for a **payment method to activate R2 and the Zero Trust Free plan**, even though nothing is charged within free limits. This is not a subscription, but you should know before Phase 14. If the company cannot add a card, see the fallback in MIGRATION_PLAN §7.

None of these services is unlimited: the plan respects each quota and documents what happens when one is exceeded.

## 6. Decisions needed from you (blocking Phase 1–2)

> **Status 2026-12-03:** items 1, 2, 5 and 6 are decided (see DECISIONS.md D1–D3, D6, D7); item 4 is partly decided (city optional; the "Ayoub" review is still open). The remaining open items are tracked in [REQUIRED_FROM_OWNER.md](REQUIRED_FROM_OWNER.md). Original list:

1. **Claims**: which of founding year 2011, 15 years, 150 clients, 4 h response, 7/7, certifications and brand partnerships are **true and provable**? Anything not confirmed will be removed.
2. **Client names** (Marriott, Le Méridien, AXA, Lydec, The View): allowed to publish? If not, we use generic titles.
3. **Services**: keep Pompe à chaleur, Bilan énergétique and Réfrigération in addition to the 6 required services? Provide Ventilation content.
4. **Reviews**: is "Ayoub / Bon service" a test (delete) or real? Keep the **city** field in the new review form?
5. **Canonical domain**: `www.ohproclim.com` (recommended, apex redirects) or apex?
6. **Address, hours, legal IDs** (ICE/RC) for the footer, privacy policy and LocalBusiness schema.
7. Can the company add a **payment card** to the Cloudflare account (no charge expected)?
8. Provide: logo source file, 2–3 landscape hero photos, and confirmation that both phone numbers and the WhatsApp line are current.
