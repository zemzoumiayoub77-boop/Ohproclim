# Factures (admin › Factures)

Guide for the director. Everything stays in the site's own database (Cloudflare
D1, free plan): no paid service, no extra account.

## Create an invoice
1. **Admin › Factures › Nouvelle facture**, or from a quote request:
   **Demandes de devis › Créer une facture**, or from a devis: **Transformer en facture** (name, phone, city and service are copied).
2. Fill in the client (name required; ICE only for a company, 15 digits).
3. **Fournitures et matériel**: one line per item (quantity, unit, unit price HT).
   **Main-d’œuvre**: one line per job (e.g. 1,5 jour × 800 DH).
   Each part has its own subtotal; Total HT, TVA and Total TTC update live.
4. **TVA (%)**: 20 by default (change it in the settings, or 0 for an invoice
   without VAT). The server recomputes every amount when saving.
5. **Créer la facture**. The number is given then: `F-2026-001`, `F-2026-002`…
   (one series per year of the invoice date, never a gap). It never changes.

### Starting number (Factures › Numérotation des factures)

The card **Numérotation des factures <year>** shows the last invoice of the
year and the next number. **Numéro de la prochaine facture** sets it, e.g.
`20` when invoices 1 to 19 of the year were written by hand (director's
request, 2026-12-23): the next invoice is `F-2026-020`, then `021`… The
number can only go up (never at or below a number already used). It applies
to the current year only: a new year starts again at `001` unless another
number is chosen here in January. Devis keep their own series. Stored in
`company_settings` under `invoice_numbering` (`{year, next}`); API
`/api/admin/invoices/numbering` (GET, PUT).

## Print, PDF, WhatsApp
**Imprimer · PDF · WhatsApp** opens the invoice (or devis) on an A4 page, with
four buttons:
- **Imprimer**: the browser's print window (printer, or "Enregistrer au format PDF").
- **Télécharger le PDF**: the PDF file `Facture-F-2026-001.pdf` / `Devis-D-2026-001.pdf`.
- **Envoyer sur WhatsApp**:
  - **on a phone** (Android, iPhone): the share menu opens with the PDF
    attached; choose WhatsApp, then the client;
  - **on a computer**: the PDF is downloaded and WhatsApp (Web or the app)
    opens on the client's number with a ready message; attach the downloaded
    PDF with the 📎 paperclip. Browsers on computers cannot give a file to
    WhatsApp directly; this is a WhatsApp/browser limit.
  The message: "Bonjour {client}, veuillez trouver ci-joint votre devis N° …
  d'un montant de … TTC." A number like 06… is turned into +212 6… .

The PDF is made **on the phone or computer itself** (free library
html2canvas-pro, MIT licence): nothing is sent to an outside service, no
cost, no limit. It is a picture of the page (text not selectable); for a
text PDF use **Imprimer › Enregistrer au format PDF**. WhatsApp is only
opened: nothing is sent without the director pressing "Envoyer" in WhatsApp.

The page shows the amount in words ("Arrêtée la présente facture à la somme
de …") and a box for the stamp and signature.

## Cachet de l’entreprise (stamp)

**Factures › Réglages › Cachet de l’entreprise** › *Choisir une photo du
cachet*: a clear photo of the stamp on white paper (JPEG/PNG, phone photo is
fine). On the phone or computer itself, the picture is reduced (800 px at
most), the white paper made transparent (*Enlever le fond blanc*, untick it
for a scan that is already clean) and the empty margins cropped; check the
preview, then **Enregistrer le cachet**. It is then printed in « Cachet et
signature » on every **facture** (a devis has no such box, only « Bon pour accord »), on screen, on paper and in the PDF.
**Changer le cachet** / **Supprimer le cachet** at any time (the box is then
empty again, for a stamp by hand).

- Kept in the **private** bucket (`invoices/stamp-….png`), never public, only
  shown on admin pages (behind Cloudflare Access); never in the code.
- Not in the weekly database backup: keep the original photo.
- Free (same R2 bucket as the photos, a few hundred KB).


Name, phones, e-mail, address, ICE, RC and IF come from **admin › Entreprise**
(ICE 003934820000080, RC 725725, IF 72061254, given by the owner on
2026-12-12; also shown in the website footer). Anything empty there is not
printed (nothing is invented). **No footer line** is printed at the bottom of
devis or factures (no patente / CNSS line; owner's choice, 2026-12-17): the
« Pied de facture » setting was removed (a text saved before is kept in the
database, unused). Check with your accountant which mentions your invoices
must carry.

The **RIB is not printed** on invoices or devis, nor shown on the website
(owner's choice, 2026-12-12).

## Paid, cancelled, delete
- Status: **À payer**, **Payée** or **Annulée** (the list shows the total still to be paid).
- Only the **last** invoice of a year can be deleted (a mistake just made: its
  number is reused). Any other invoice is marked **Annulée** instead, so the
  numbering has no gap; a cancelled invoice prints "FACTURE ANNULÉE".

## Backups
Invoices are in the weekly automatic backup and in the backup downloaded from
the dashboard (table `invoices`), like the rest of the data.

## Articles (liste des fournitures)

Sur chaque ligne de fournitures, **« Choisir un article dans la liste… »**
remplit la désignation et l’unité (ex. « Cuivre 5/8 3/8 », unité « m »). La
désignation reste modifiable, et on peut toujours écrire un article qui
n’est pas dans la liste.

La liste se modifie dans **Factures › Réglages des factures › Articles** :
un article par ligne, l’unité après une barre (`Gaine rectangulaire | m²`).
Aucun prix n’y est enregistré : le prix se tape sur chaque facture. La liste
de départ (climatiseurs split, gainables et cassettes par puissance, cuivre,
gaines, accessoires, gaz) est une proposition à adapter.

## Clients

**A website visitor becomes a client** (fiche in admin › Clients: name,
phone, city) as soon as their request is answered: a devis or an invoice
made for it, or the request put by hand in **Client contacté** or
**Terminée**. Same phone number (06…, +212 6…) or same name → the existing
card is used, never a duplicate.


- Chaque facture enregistrée ajoute son client dans **Clients** (même
  téléphone ou même nom = même client ; les champs vides de la fiche sont
  complétés, ceux remplis à la main ne sont jamais écrasés).
- Depuis une fiche : **Nouvelle facture** (client déjà rempli), **Voir ses
  factures**, **Modifier**, **Supprimer**.
- Dans une nouvelle facture : **Client déjà enregistré** remplit les champs.
- Supprimer un client supprime seulement sa fiche : ses factures restent
  inchangées (chaque facture garde sa copie des coordonnées du client).
- Les clients des factures déjà faites sont ajoutés par la migration 0007.

## Devis (admin › Devis)

A devis comes **before** the invoice. Same editor as the invoices (supplies,
labour, TVA, client list), plus **Valable jusqu’au** (30 days by default).
- Created from a website request (**Demandes de devis › Créer un devis**:
  client copied, the request becomes « Contacté ») or directly (**Devis ›
  Nouveau devis**, or **Nouveau devis** on a client card).
- Numbers `D-2026-001`, `D-2026-002`… (own series, separate from the invoices).
- Statuses: **En attente**, **Accepté**, **Refusé** (a refused devis prints
  "DEVIS REFUSÉ"). Any devis can be deleted.
- Printed with « Bon pour accord (date et signature du client) ».
- Print, PDF and WhatsApp: as for the invoices (above). For a devis made
  from a website request, **Envoyer sur WhatsApp** also puts the request in
  **Terminée** (it leaves « À traiter »); the page says so.
- **Transformer en facture**: a new invoice with the same client, lines and
  TVA (change anything before **Créer la facture**). The devis then becomes
  **Accepté** with a link to its invoice, and the website request **Terminée**.
- In the backups (table `estimates`, migration 0008).

The menu item "Devis" is now **Demandes de devis** (requests from the site);
**Devis** is the documents made by the admin.

## Demande → facture

Une facture créée depuis une demande de devis (**Créer une facture**) passe
la demande en **Terminée** : elle quitte la liste « À traiter » (vue par
défaut de Devis) et reste visible dans « Terminées » et « Toutes », avec un
lien **Facture F-…** vers sa facture.
