# Phase 7: quote requests and WhatsApp

Branch: `v2/phase-7`. Nothing is deployed and nothing was changed on the live site, Firebase or DNS.

## What the visitor gets

The **quote form** sits on the Contact page in `/fr/contact`, `/ar/contact` and `/en/contact`. The WhatsApp, phone, e-mail and social cards are next to it.

Fields:

| Field | Rule |
| --- | --- |
| Full name | 2–100 characters |
| Phone | See below |
| City | Up to 80 characters |
| Service | Only services published in the admin, plus "Autre / je ne sais pas" |
| Project description | 10–3000 characters, with a live counter |
| Photo | Optional |

**Phone numbers.** Moroccan formats are accepted: `06 12 34 56 78`, `+212 6…`, `00212…`, `212…` and `+212 (0)6…`. They are stored as `+2126…`. A foreign number is accepted when written with `+` or `00`.

**Photo.** JPEG, PNG, WebP or HEIC, up to 25 MB. It is shrunk in the browser to 1600 px WebP before upload. In the test, a 4032×3024 phone photo was sent as 95 KB. Photos smaller than 400 px are refused with a clear message.

**On submit:**
1. The form checks the fields in the browser. Each error is shown under its field, and focus moves to the first error.
2. The server checks again and saves the request in D1.
3. A confirmation appears, for example: "Votre demande n° 12 est bien enregistrée. Nous vous recontactons au +212 6 …".
4. An **"Envoyer sur WhatsApp"** button opens `wa.me/212649811813` with a message already written in the visitor's language: number, name, city, service and project (shortened to 600 characters). It uses a plain link, so there is no WhatsApp Business API and no cost.
5. "Faire une autre demande" resets the form.

**Entry points:**
- Every "Demander un devis" button (header, home page) now opens the form directly (`#quote-form`).
- Each service page has a "Demander un devis" button that preselects that service (`?service=…`).

**Floating WhatsApp button:** the existing one is kept on every page, using the verified number +212 6 49 81 18 13.

## What the director gets: Admin → Devis (`/admin/quotes`)

- **List:** every request, newest first, with filters Toutes / Nouvelles / Contactées / Terminées / Archivées and their counts.
- **Each card shows:**
  - name, number, date, phone, city, service and description;
  - the photo, if one was sent, with an "Agrandir" link.
- **Actions on each card:**
  - **Appeler** (`tel:`) and **Répondre sur WhatsApp**, which opens a chat with the customer and a ready greeting.
  - **Statut:** Nouvelle → Client contacté → Terminée / Archivée.
  - **Note interne**, private, up to 2000 characters.
  - **Supprimer**, with a confirmation. It also deletes the photo.

## Security and privacy

- **Photos** go to the **private** R2 bucket (`ohproclim-private`, key `quotes/YYYY/MM/<uuid>.webp`). They are never public. The admin views them through `/api/admin/quotes/:id/photo`, which is protected by Cloudflare Access and sent with `no-store`. The server checks the real file content (magic bytes and dimensions), not the file name.
- **Spam protection**, in this order:
  1. Same-origin check.
  2. Size limit.
  3. Hidden honeypot field.
  4. Validation.
  5. Rate limits: 3 per 10 min and 10 per day per connection, 300 per day for the whole site.
  6. Turnstile, checked on the server before anything is stored.
- **Duplicates:** the same request sent twice within 24 h from the same connection (double click, reload) is stored only once.
- **IP addresses** are never stored, only a salted hash, as for reviews.
- **Customer text** is always shown as plain text. A `<b>` typed by a visitor appears literally and is never interpreted as HTML.
- **Admin changes** (status, note, delete) require Cloudflare Access and a same-origin request.

## Free-plan impact

| Item | Use per request |
| --- | --- |
| D1 | About 4 writes (request + rate-limit counters) |
| R2 private bucket | 1 write per photo, about 100–300 KB |
| R2 free plan | 10 GB of storage and 1 million writes per month |

Even 1,000 requests with photos would use about 0.3 GB. This holds only within the free-plan limits; usage is not unlimited.

## Tests

- **Static checks:** `npm run check` reports 0 errors.
- **Unit tests:** `npm test` passes 106 tests, 13 of them new in `tests/quotes.test.ts`:
  - phone formats;
  - validation of every field;
  - the WhatsApp message;
  - storage, duplicates (including the 24 h window), status and note validation, deletion;
  - the API's order of checks (rate limit → Turnstile → private upload).
- **API checks with curl:**
  - refused without the right origin;
  - validation errors returned per field;
  - honeypot;
  - missing Turnstile;
  - photo too large and fake photo refused;
  - normal send returns 201, a duplicate returns 200;
  - the 4th request within 10 min returns 429;
  - admin: photo served with `no-store`, PATCH works, a bad status and a request without origin are refused, DELETE also removed the R2 object.
- **Browser tests (Playwright):** 26 checks pass, with no console errors.
  - the full French journey, including the photo compression;
  - preselection from a service page;
  - admin: list, photo, call and WhatsApp links, status, note, filter and delete;
  - the Arabic journey on an iPhone;
  - no horizontal overflow on the FR, AR and EN contact pages on mobile.

**Limit:** the real Turnstile service cannot be reached from this sandbox. As in Phase 6, the browser tests use a stand-in widget and the server uses Cloudflare's official test keys. It must be tested with the real keys before going live (Phase 14 checklist).

## Screenshots (`docs/phase-7/screenshots/`)

1. `01-contact-fr.png`: the new Contact page.
2. `02-erreurs.png`: error messages.
3. `03-rempli.png`: filled form with the photo.
4. `04-confirmation.png`: confirmation and WhatsApp button.
5. `05-admin.png`: Admin → Devis.
6. `06-admin-suivi.png`: status and note.
7. `07-ar-mobile-form.png` and `08-ar-mobile-confirmation.png`: Arabic on a phone.
8. `09-contact-en.png`: English.

## Other changes

- `image-process.ts` moved to `src/lib/client/`, so the admin and the public form share the same compression code.
- The three contact pages are now rendered on request instead of prebuilt. They need the Turnstile key, the `?service=` choice and the list of published services.

## For you to decide (not blocking)

- **Retention:** how long should quote requests be kept? I suggest deleting archived requests and their photos after 24 months. This should be stated in the privacy policy, together with the CNDP question already open.
- **Arabic and English wording** of the form: please have them proofread.
