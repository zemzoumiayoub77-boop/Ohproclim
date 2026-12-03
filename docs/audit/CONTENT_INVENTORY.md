# CONTENT_INVENTORY — O&H PRO CLIM (legacy site)

Audit date: 2026-12-03 · Source: `main` @ `1bdbb6d` + live Firestore export (read-only)

Legend for the **Status** column:

- ✅ **Keep**: factual business data; carry over as is.
- ⚠️ **Verify**: a claim the director must confirm (or provide proof for) before it goes on the new site. The master prompt forbids invented statistics, certifications, awards and references.
- ❌ **Drop**: we recommend removing it (unverifiable, or legally risky).

---

## 1. Company identity & contact

| Item | Value | Where found | Status |
|---|---|---|---|
| Company name | O&H Pro Clim | everywhere | ✅ |
| Tagline | Climatisation · Réfrigération · Ventilation | header | ✅ |
| Slogan | « Votre confort thermique, notre métier » | hero, JSON-LD | ✅ |
| Phone 1 (also WhatsApp) | +212 649-811813 | defaults.js, index.html | ✅ (confirm still active) |
| Phone 2 | +212 660-027984 | defaults.js, index.html | ✅ (confirm still active) |
| WhatsApp number | 212649811813 | defaults.js `whatsapp` | ✅ (confirm it is the WhatsApp line) |
| Email | ohproclim93@gmail.com | defaults.js, Firestore rules (admin) | ✅ |
| Instagram | https://www.instagram.com/oh.pro.clim | defaults.js | ✅ |
| Facebook | https://www.facebook.com/share/1Ji1ip8Cxb/ | defaults.js | ✅ (share link; a permanent page URL is better) |
| City / address | JSON-LD only: Casablanca, Casablanca-Settat, MA. No street address anywhere | index.html JSON-LD | ⚠️ need the real address (or confirm "service area business" with no public address) |
| Opening hours | JSON-LD: 7/7, 00:00–23:59 | index.html JSON-LD | ⚠️ confirm real hours |
| Domain | `CNAME` file = `ohproclim.com` (apex); requested official = `https://www.ohproclim.com/` | CNAME | ⚠️ decide canonical host (we recommend `www`, apex redirects) |
| Logo | `logo.jpeg` 1280×959 JPEG | root | ✅ (vector/PNG version wanted, see IMAGE_INVENTORY) |
| Legal identifiers (ICE, RC, IF, Patente) | **none on the site** | — | ⚠️ needed for legal notice / privacy policy |

## 2. Claims and statistics. **All need verification**

The brief says O&H PRO CLIM is a **new** company, but the old site claims a long history. These **contradict** each other.

| Claim | Where | Status |
|---|---|---|
| "Depuis 2011" / foundingDate 2011 | hero eyebrow, about, footer, JSON-LD, OG | ⚠️ contradicts "new company" |
| "150+ clients satisfaits" | hero stats | ⚠️ |
| "15 ans d'expérience" | hero stats | ⚠️ (could be the founders' personal experience; must be worded honestly) |
| "des milliers de clients marocains" | about text | ❌ contradicts 150 and "new company" |
| "Urgence sous 4h", "Réponse sous 4h **garantie**" | hero, services, FAQ, meta description | ⚠️ a *guarantee* is a commitment; keep only if the company honours it nationwide |
| "Disponible 7j/7" | many places | ⚠️ |
| "Réponse en moins de 2h" (process step 1), "Devis sous 24h" | processus, CTA | ⚠️ |
| "Techniciens certifiés" | hero chips, about, why-us | ⚠️ which certification? |
| "Garantie main-d'œuvre" on all work | about, why, FAQ | ⚠️ duration? |
| "Économies d'énergie garanties" (PAC) | services | ❌ cannot be guaranteed; reword |
| "Couverture nationale / tout le Maroc" | many | ⚠️ |
| Certification **RGE** | #certifications | ❌ **French** label (France Rénov'), not applicable in Morocco unless they really hold it |
| Certification **Qualiclimafroid** | #certifications | ❌ **French** body; same issue |
| "Attestation de capacité fluides frigorigènes" | #certifications | ⚠️ French regulatory term; Moroccan equivalent? |
| "Partenaire agréé Daikin, Mitsubishi, Samsung, LG, Carrier" | #certifications | ⚠️ needs written authorisation from the brands |
| Brand logos (Airwell, Carrier, Daikin, Hitachi, LG, Mitsubishi Electric, Samsung), "Nos marques partenaires" | #marques | ⚠️ "partner" implies an agreement; safer wording: "Marques que nous installons" |

## 3. Services (6), from `defaults.js`

| # | FR title | Description (FR) | Bullets | WhatsApp prefill |
|---|---|---|---|---|
| 1 | ❄️ Installation & Pose | Pose complète de tous types de systèmes : split murale, split gainable, split cassette, multi split. Étude technique offerte. | Mono & multi-split · Gainable & cassette · Mise en service incluse · Conseil personnalisé | "Bonjour, je veux un devis installation." |
| 2 | 🔧 Maintenance & Entretien | Contrats d'entretien annuels pour garantir performance et longévité. Rapport détaillé fourni. | Nettoyage filtres & échangeurs · Vérification circuit frigorifique · Contrôle électrique complet · Contrats annuels disponibles | "Bonjour, je veux un contrat maintenance." |
| 3 | 🚨 Dépannage Urgent | Intervention 7 jours sur 7. Réponse garantie sous 4 heures… | Disponible 7j/7 · Réponse sous 4h garantie ⚠️ · Diagnostic précis & rapide · Devis avant intervention | "URGENT Panne climatisation…" |
| 4 | 🌡️ Pompe à Chaleur | Installation PAC air/air et air/eau… | PAC air/air & air/eau · Réversible chaud/froid · Économies d'énergie garanties ❌ · Étude de faisabilité gratuite | "Bonjour, je veux une pompe à chaleur." |
| 5 | 🏢 Solutions Pro & Industriel | Climatisation pour entreprises, hôtels, commerces, usines. Systèmes VRV/VRF inclus. | Systèmes VRV & VRF · Centrales de traitement d'air · Grandes surfaces & entrepôts · Suivi et maintenance dédiés | "Bonjour, projet professionnel de climatisation." |
| 6 | 📊 Bilan Énergétique | Audit complet de vos installations… | Audit · Recommandations · Calcul des économies · Rapport détaillé | "Bonjour, je veux un bilan énergétique." |

**Mapping to the services required by the new brief:**

| Required (brief) | Legacy source |
|---|---|
| Installation climatisation | #1 |
| Maintenance | #2 |
| Réparation / dépannage | #3 |
| CVC résidentiel | parts of #1, #4 + "Types" section (mono/multi-split, gainable, console, PAC) |
| CVC commercial | #5 + types cassette, armoire, VRV/VRF |
| Ventilation | **no dedicated legacy content**; only mentioned in taglines. New copy needed from the director |
| *(not in brief)* Pompe à chaleur, Bilan énergétique | #4, #6: keep as sub-topics or extra services? **Decision needed** |
| *(not in brief)* Réfrigération | in the tagline only. **Decision needed** |

## 4. "Types de climatisation" (8 cards, `index.html` #types)

Mono Split (Résidentiel) · Multi Split (Maisons) · Gainable (Haut de gamme) · Cassette (Commercial) · Console (Polyvalent) · Réversible/PAC (Tout usage) · Armoire (Industriel) · VRV/VRF (Grand bâtiment). Each has a one-sentence FR description, translated in EN/AR in `i18n.js`. ✅ Educational content worth keeping on the service-detail pages.

## 5. "Pourquoi nous choisir" / À propos (4 + 4 cards)

Intervention rapide · Équipe certifiée ⚠️ · Prix transparents ✅ · Travail garanti ⚠️ / Réactivité garantie ⚠️ · Techniciens certifiés ⚠️ · Devis gratuit & transparent ✅ · Garantie sur toutes prestations ⚠️.

## 6. Work process (4 steps) ✅ (timings ⚠️)

1. Message WhatsApp ("réponse en moins de 2h" ⚠️) · 2. Devis gratuit ("sous 24h" ⚠️) · 3. Planification · 4. Intervention & Garantie.

## 7. FAQ (6), from `defaults.js` ✅ (some answers contain ⚠️ claims)

1. Quel type de climatisation choisir pour mon logement ?
2. Combien coûte une installation de climatisation ?
3. À quelle fréquence entretenir ma climatisation ?
4. Proposez-vous des interventions d'urgence ? (contains "garantie sous 4 heures" ⚠️)
5. Dans quelles villes intervenez-vous ?
6. Offrez-vous une garantie sur vos prestations ? (⚠️ duration)

Full FR text is in `defaults.js`; EN + AR translations exist in `i18n.js`.

## 8. Service areas (zones)

Casablanca, Rabat, Marrakech, Fès, Tanger, Agadir, Meknès, Oujda, Kénitra, Tétouan, Salé, "Et plus…". ⚠️ Confirm the cities they really serve. Projects show Rabat, Marrakech, Kénitra, Bouznika, Casablanca.

## 9. Projects / Réalisations (13). Firestore `realisations` (= repo defaults)

| order | Title | City | Service | Year | Image | Status |
|---|---|---|---|---|---|---|
| 0 | Hôtel Le Méridien | Marrakech | Système VRV | 2022 | hotel_meridien_marrakech.jpeg | ⚠️ named client |
| 1 | AXA Assurance | Kénitra | Climatisation bureaux | 2023 | axa_kenitra.jpeg | ⚠️ named client |
| 2 | Hôtel The View | Bouznika | Gainable & cassette | 2022 | hotel_the_view_bouznika.jpeg | ⚠️ named client |
| 3 | Hôtel Marriott | Rabat | Climatisation hôtelière | 2023 | hotel_marriott_rabat.jpeg | ⚠️ named client |
| 4 | Lydec | Rabat | Solution industrielle | 2021 | lydec_rabat.jpeg | ⚠️ named client |
| 5 | Magasin commercial | Kénitra | Climatisation commerce | 2023 | magasin_kenitra.jpeg | ✅ |
| 6 | Restaurant | Marrakech | Climatisation CHR | 2022 | restaurant_marrakech.jpeg | ✅ |
| 7 | Hôtel Marriott | Rabat | Climatisation hôtelière | 2023 | hotel_marriott_rabat_2.jpeg | ⚠️ |
| 8 | Restaurant | Casablanca | Climatisation CHR | 2023 | restaurant_casablanca.jpeg | ✅ |
| 9 | Hôtel | Marrakech | Système centralisé | 2021 | hotel_marrakech.jpeg | ✅ |
| 10 | Hôtel Marriott | Rabat | Climatisation hôtelière | 2023 | hotel_marriott_rabat_3.jpeg | ⚠️ |
| 11 | Magasin commercial | Kénitra | Climatisation commerce | 2023 | magasin_kenitra_2.jpeg | ✅ |
| 12 | Restaurant | Casablanca | Climatisation CHR | 2022 | restaurant_casablanca_2.jpeg | ✅ |

Notes:

- Years 2021–2023 predate a "new company". Were these jobs done by the founders under another employer or as subcontractors? Wording must be honest, e.g. "Projet réalisé par notre équipe".
- Marriott, Le Méridien, AXA, Lydec and The View are **trademarks of real companies**. The new site's "client name" field is optional. We will **only publish client names the director confirms are allowed**; otherwise use generic titles ("Hôtel 5★, Rabat").
- Several entries are photo *series* of the same job (Marriott ×3, Magasin ×2, Restaurant Casablanca ×2). In the new model these become **one project with several images**, giving ~9 projects.
- No project has a description or a translation. The new model requires FR/AR/EN titles and descriptions to be written.

## 10. Customer reviews. Firestore `avis` (visible ones)

| id | Name | City | Rating | Text | Created |
|---|---|---|---|---|---|
| VsdfulT3SujrzFkQgRIr | Ayoub | Casablanca | 5 | "Bon service" | 2026-11-27 00:30 UTC |
| 5k55XtLj4RtOWGOLNE6d | Ghita | Rabat | 5 | "Très satisfaite ! Installation clim rapide, équipe pro et soignée. Prix correct. Je recommande à 100%." | 2026-11-27 22:47 UTC |

- ⚠️ The "Ayoub / Bon service" review was created 2 minutes before the bulk project import, during setup. **Probably a test review**; the director should confirm before migrating it.
- ⚠️ **Hidden reviews could not be exported** (the live Firestore rules only allow the public `hidden == false` query). The director must export them from the Firebase console (see MIGRATION_PLAN §2) or confirm there are none.
- The legacy review has a `ville` field; the new spec has name + rating + text + date. **Decision: keep city as an optional field?** (recommended, it adds local credibility).
- There were **no hard-coded testimonials** in the HTML.

## 11. Site settings (Firestore `settings/site`)

**Document does not exist** (404). The admin "Textes & contact / Services / FAQ / Réglages" were never saved, so the live site shows `defaults.js` values. No announcement banner or custom colour is in use.

## 12. SEO / metadata worth preserving

- `<title>` FR/EN/AR (`OHP_TITLES` in i18n.js), meta descriptions FR/EN/AR (`OHP_DESCS`)
- Keywords: climatisation Maroc, installation climatisation, dépannage climatisation, pompe à chaleur, VRV VRF, réfrigération, ventilation, Casablanca, Rabat, Marrakech
- JSON-LD `HVACBusiness` (contains ⚠️ claims: foundingDate 2011, 24/7 hours)
- OG locale `fr_MA`; OG image = Marriott photo ⚠️
- `sitemap.xml` lists only `#anchors` of one page, which search engines ignore. To be replaced.

## 13. Translations

`i18n.js`: 315 FR→[EN, AR] string pairs; 0 missing EN, 3 empty AR (intentional fragments). Translation is done **client-side by text replacement**, so search engines only see French. Useful as a **translation memory** for the new FR/AR/EN content, **but the Arabic and English must be proof-read** by a native speaker before reuse.

## 14. Legal pages

"Mentions légales" and "Confidentialité" links in the footer point to `#`: **they don't exist**. The new privacy policy must be written (Moroccan law 09-08 / CNDP applies to collecting names and phone numbers through the quote form).
