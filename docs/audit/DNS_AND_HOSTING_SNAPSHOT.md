# DNS_AND_HOSTING_SNAPSHOT

Captured **2026-12-03** (read-only, public DNS via `cloudflare-dns.com` DoH + HTTPS HEAD requests). **No record was changed.**

This is the **public view only**. It cannot see Namecheap-only settings (URL redirects, the mail-forwarding rules themselves, hidden records). The owner must still screenshot Namecheap's *Advanced DNS* and *Mail Settings* (see REQUIRED_FROM_OWNER.md, item A1).

## 1. Hosting (verified)

| Host | Response | Served by |
|---|---|---|
| `https://ohproclim.com/` | **200**, `last-modified: Fri, 27 Nov 2026 00:24:13 GMT` | **GitHub Pages** (`server: GitHub.com`, `x-github-request-id`) |
| `https://www.ohproclim.com/` | **301 → `https://ohproclim.com/`** | GitHub Pages |

The live files were compared with `main` @ `1bdbb6d`: `index.html`, `admin/index.html`, `store.js`, `config.js`, `defaults.js`, `i18n.js` and `firestore.rules` are **byte-identical**. The backup archive is therefore an exact copy of production.

Note: decision D6 wants the reverse redirect (apex → www). This is done at cut-over.

## 2. DNS records (public)

| Name | Type | Value | Purpose |
|---|---|---|---|
| `ohproclim.com` | NS | `dns1.registrar-servers.com`, `dns2.registrar-servers.com` | **Namecheap BasicDNS** is authoritative |
| `ohproclim.com` | A | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` | GitHub Pages |
| `ohproclim.com` | AAAA | *(none)* | — |
| `www.ohproclim.com` | CNAME | `zemzoumiayoub77-boop.github.io.` | GitHub Pages (the AAAA/A/CAA seen for `www` come from github.io) |
| `ohproclim.com` | **MX** | `10 eforward1.registrar-servers.com.`, `10 eforward2…`, `10 eforward3…`, `15 eforward4…`, `20 eforward5.registrar-servers.com.` | **Namecheap Email Forwarding** (mail to `@ohproclim.com` is forwarded somewhere) |
| `ohproclim.com` | TXT | `"v=spf1 include:spf.efwd.registrar-servers.com ~all"` | SPF for Namecheap forwarding |
| `_dmarc.ohproclim.com` | TXT | *(none)* | — |
| `media.ohproclim.com` | any | *(none)* | free for the new image subdomain |
| `ohproclim.com` | CAA | *(none)* | any CA allowed |

## 3. Email impact ⚠️

- The domain uses **Namecheap Email Forwarding**. The forwarding *rules* (e.g. `contact@ohproclim.com → …@gmail.com`) live in Namecheap's *Mail Settings* and are **not visible in DNS**.
- If nameservers move to Cloudflare (MIGRATION_PLAN §6), Namecheap's forwarding service **stops working** unless the 5 MX records + SPF TXT are re-created in Cloudflare. Even then, the owner must check that Namecheap keeps forwarding while the zone is hosted elsewhere. **Alternative (free): Cloudflare Email Routing**, which would replace Namecheap forwarding; it changes the MX/SPF records. Not done without approval.
- Lowest-risk path: first ask **whether anyone actually uses an `@ohproclim.com` address**. The site itself only shows `ohproclim93@gmail.com`.

## 4. Rollback reference

To restore the current state at any time: Namecheap nameservers = *Namecheap BasicDNS*, with exactly the records in §2, and GitHub Pages custom domain = `ohproclim.com` (repo `CNAME` file).
