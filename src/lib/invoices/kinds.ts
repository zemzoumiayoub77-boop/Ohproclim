/**
 * The two kinds of documents made in admin: the devis (estimate, before the
 * work) and the facture (invoice). Same content and editor; numbers, words
 * and statuses differ. Pure module, shared by server and browser.
 */
export type DocKind = 'invoice' | 'estimate';

export type InvoiceStatus = 'unpaid' | 'paid' | 'cancelled';
export type EstimateStatus = 'pending' | 'accepted' | 'refused';
export type DocStatus = InvoiceStatus | EstimateStatus;

export interface DocWords {
  kind: DocKind;
  /** Number prefix: F-2026-001, D-2026-001. */
  prefix: 'F' | 'D';
  /** "Facture" / "Devis" */
  label: string;
  /** "la facture" / "le devis" */
  the: string;
  /** "Nouvelle facture" / "Nouveau devis" */
  newLabel: string;
  /** "Créer la facture" / "Créer le devis" */
  create: string;
  /** "créée" / "créé" (agreement) */
  created: string;
  saved: string;
  deleted: string;
  /** "Factures" / "Devis" (list page) */
  plural: string;
  /** Printed title. */
  title: string;
  /** "Arrêtée la présente facture" / "Arrêté le présent devis" */
  amountSentence: string;
  /** Admin page and API. */
  base: string;
  api: string;
  statuses: readonly DocStatus[];
  statusLabel: Record<string, string>;
  defaultStatus: DocStatus;
}

export const DOC: Record<DocKind, DocWords> = {
  invoice: {
    kind: 'invoice',
    prefix: 'F',
    label: 'Facture',
    the: 'la facture',
    newLabel: 'Nouvelle facture',
    create: 'Créer la facture',
    created: 'créée',
    saved: 'enregistrée',
    deleted: 'supprimée',
    plural: 'Factures',
    title: 'Facture',
    amountSentence: 'Arrêtée la présente facture à la somme de',
    base: '/admin/invoices',
    api: '/api/admin/invoices',
    statuses: ['unpaid', 'paid', 'cancelled'],
    statusLabel: { unpaid: 'À payer', paid: 'Payée', cancelled: 'Annulée' },
    defaultStatus: 'unpaid',
  },
  estimate: {
    kind: 'estimate',
    prefix: 'D',
    label: 'Devis',
    the: 'le devis',
    newLabel: 'Nouveau devis',
    create: 'Créer le devis',
    created: 'créé',
    saved: 'enregistré',
    deleted: 'supprimé',
    plural: 'Devis',
    title: 'Devis',
    amountSentence: 'Arrêté le présent devis à la somme de',
    base: '/admin/estimates',
    api: '/api/admin/estimates',
    statuses: ['pending', 'accepted', 'refused'],
    statusLabel: { pending: 'En attente', accepted: 'Accepté', refused: 'Refusé' },
    defaultStatus: 'pending',
  },
};

/** "F-2026-001" / "D-2026-001". */
export function docNumber(kind: DocKind, year: number, seq: number): string {
  return `${DOC[kind].prefix}-${year}-${String(seq).padStart(3, '0')}`;
}

/** Validity of a new devis: 30 days after its date ("2026-12-11" → "2027-01-10"). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
