# Phase 14: deployment instructions

Branch: `v2/phase-14`.
- **Nothing was deployed**: no Cloudflare account was used, and no DNS record, e-mail record, live site, Firebase data or `main` branch was changed.
- The only outside requests were **reads**: public DNS lookups and the old site's public Firebase data.

## Delivered

| | |
| --- | --- |
| **`docs/DEPLOYMENT.md`** | The full procedure in 5 stages. Every DNS change is marked 🔶 and every step needing approval ⛔. Each stage has its rollback. Includes a French summary for the director |
| `scripts/check-live.mjs` (`npm run check:live -- <address>`) | Read-only check of the deployed site (test address, then www) |
| `scripts/check-legacy-changes.mjs` (`npm run check:legacy`) | Read-only: what changed on the old Firebase site since the Phase 0 export |
| `tests/deploy.test.ts` | 4 tests for these two scripts (194 tests in total) |
| `docs/SECURITY.md` §8, README, MIGRATION_PLAN §6 | Point to the new guide |

**What `check:live` checks:**
- the pages in 3 languages;
- the security headers and HTTP → HTTPS;
- that the real Turnstile key is used;
- that photos come from `media.ohproclim.com`;
- that **22 admin pages and API calls (GET and POST) are refused** to a visitor without a login;
- that the local backup test route is absent;
- the old-site redirects;
- the robots rules, and `ohproclim.com` → www.

## The plan in short

| Stage | DNS | Public sees | Rollback |
| --- | --- | --- | --- |
| 1. Cloudflare account, D1, R2, Turnstile, secrets, content import | no | nothing | nothing to undo |
| 2. Nameservers to Cloudflare, **same records**, proxy off | 🔶 nameservers | nothing | Namecheap BasicDNS |
| 3. Test address `v2.ohproclim.com` + `media.ohproclim.com`, Access, director tests on a phone | 🔶 2 **new** records | nothing | remove the 2 records |
| 4. Switch: `www` CNAME and 4 apex A records replaced by the Worker | 🔶 5 records | new site | re-create the 5 records (~5 min) |
| 5. 30 days of checks; old site and Firebase kept | no | — | — |

## Facts checked for this phase (2026-12-03)

**Public DNS (read only).** The records are identical to the Phase 0 snapshot:
- 4 A records → GitHub Pages;
- the `www` CNAME → `zemzoumiayoub77-boop.github.io`;
- 5 MX records and the SPF TXT for Namecheap e-mail forwarding.

Also:
- **No DNSSEC**, so nothing has to be turned off at Namecheap first.
- `media.` and `v2.` do not exist yet.

**Old site (read only).** `npm run check:legacy`: 13 projects and 2 visible reviews, **identical** to the Phase 0 export. Nothing to add yet; run it again just before the switch.

**Workers custom domains.** According to Cloudflare's documentation, a custom domain **cannot be created on a hostname that already has a record**: the deploy stops with an error. A deploy therefore cannot silently replace the old site's records. The switch (stage 4) needs the old records deleted by hand first, which is documented.

**Namecheap free e-mail forwarding.** According to Namecheap's documentation, it is offered for domains on Namecheap's own DNS. It will **very probably stop** when the nameservers move to Cloudflare. Namecheap does not state this explicitly for this case, so it is treated as a risk:
- If no `@ohproclim.com` address is used, there is no impact.
- Otherwise, it is replaced by **Cloudflare Email Routing** (free), with the owner's approval (DEPLOYMENT §B4.3).

**Free limits re-read** from the Phase 0 copy of Cloudflare's documentation:
- Turnstile: 20 widgets, 10 hostnames per widget.
- Zero Trust: payment details requested but not charged on the Free plan.
- Everything else as in `CLOUDFLARE_FREE_PLAN_VERIFICATION.md`.

Re-check on the day of setup.

**Test of `check:live` against the local server.** It correctly reports what a local server lacks:
- no HSTS and no HTTPS;
- the Turnstile test key;
- no `media.` domain;
- the admin open (development sign-in);
- the backup test route present.

The other checks pass.

## Waiting for the owner before stage 2

- **A1.** Namecheap screenshots: *Advanced DNS* and *Mail Settings*.
- **A2.** Is any `@ohproclim.com` e-mail address used?
- **B7.** The admin login e-mail.
- **E1** (before stage 4). Proof-reading of the Arabic and English texts.
- **Approval** of each stage marked ⛔ in `docs/DEPLOYMENT.md`.

Sources:
- Cloudflare, [Workers Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- Namecheap, [How to set up Free Email Forwarding](https://www.namecheap.com/support/knowledgebase/article.aspx/308/2214/how-to-set-up-free-email-forwarding-for-a-domain/)
