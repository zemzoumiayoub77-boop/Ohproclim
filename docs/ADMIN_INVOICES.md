# Factures (admin › Factures)

Guide for the director. Everything stays in the site's own database (Cloudflare
D1, free plan): no paid service, no extra account.

## Create an invoice
1. **Admin › Factures › Nouvelle facture**, or from a quote request:
   **Devis › Créer une facture** (name, phone, city and service are copied).
2. Fill in the client (name required; ICE only for a company, 15 digits).
3. **Fournitures et matériel**: one line per item (quantity, unit, unit price HT).
   **Main-d’œuvre**: one line per job (e.g. 1,5 jour × 800 DH).
   Each part has its own subtotal; Total HT, TVA and Total TTC update live.
4. **TVA (%)**: 20 by default (change it in the settings, or 0 for an invoice
   without VAT). The server recomputes every amount when saving.
5. **Créer la facture**. The number is given then: `F-2026-001`, `F-2026-002`…
   (one series per year of the invoice date, never a gap). It never changes.

## Print or PDF
**Imprimer / PDF** opens the invoice on an A4 page. **Imprimer / Enregistrer en
PDF** opens the browser's print window: choose a printer, or "Enregistrer au
format PDF" to send it by e-mail or WhatsApp. The page shows the amount in
words ("Arrêtée la présente facture à la somme de …") and a box for the stamp
and signature.

## What is printed about the company
Name, phones, e-mail, address, ICE and RC come from **admin › Entreprise**;
anything empty there is not printed (nothing is invented). Other legal details
(IF, patente, CNSS, RIB) go in **Réglages des factures › Pied de facture**,
printed at the bottom of every invoice. Check with your accountant which
mentions your invoices must carry.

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

- Chaque facture enregistrée ajoute son client dans **Clients** (même
  téléphone ou même nom = même client ; les champs vides de la fiche sont
  complétés, ceux remplis à la main ne sont jamais écrasés).
- Depuis une fiche : **Nouvelle facture** (client déjà rempli), **Voir ses
  factures**, **Modifier**, **Supprimer**.
- Dans une nouvelle facture : **Client déjà enregistré** remplit les champs.
- Supprimer un client supprime seulement sa fiche : ses factures restent
  inchangées (chaque facture garde sa copie des coordonnées du client).
- Les clients des factures déjà faites sont ajoutés par la migration 0007.

## Devis → facture

Une facture créée depuis une demande de devis (**Créer une facture**) passe
la demande en **Terminée** : elle quitte la liste « À traiter » (vue par
défaut de Devis) et reste visible dans « Terminées » et « Toutes », avec un
lien **Facture F-…** vers sa facture.
