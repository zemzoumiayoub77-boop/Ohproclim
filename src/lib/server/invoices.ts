/**
 * Invoices (factures) of /admin: storage in D1 (migration 0006).
 *
 * Numbers: F-<year of the invoice date>-<001, 002…>, given by the server in
 * the same SQL statement that inserts the row (no two invoices can get the
 * same number, no gap). The number never changes afterwards, so the invoice
 * date can only move within the same year. Only the last invoice of a year
 * can be deleted; any other one is marked "Annulée" to keep the series whole.
 */
import { computeTotals, INVOICE_STATUSES, invoiceNumber, settingsFromStored, type InvoiceInput, type InvoiceLine, type InvoiceSettings, type InvoiceStatus } from '@/lib/invoices/invoice';
import { AdminError, type Db } from '@/lib/server/admin-projects';

export interface Invoice extends InvoiceInput {
  id: number;
  number: string;
  year: number;
  seq: number;
  totalHt: number;
  totalTva: number;
  totalTtc: number;
  status: InvoiceStatus;
  createdAt: string;
  updatedAt: string;
}

export type InvoiceSummary = Pick<Invoice, 'id' | 'number' | 'issueDate' | 'clientName' | 'subject' | 'totalTtc' | 'status'>;

interface Row {
  id: number;
  year: number;
  seq: number;
  number: string;
  issue_date: string;
  client_name: string;
  client_address: string;
  client_phone: string;
  client_email: string;
  client_ice: string;
  subject: string;
  lines: string;
  tva_rate: number;
  total_ht: number;
  total_tva: number;
  total_ttc: number;
  payment_terms: string;
  notes: string;
  status: InvoiceStatus;
  quote_id: number | null;
  created_at: string;
  updated_at: string;
}

function fromRow(r: Row): Invoice {
  let lines: InvoiceLine[] = [];
  try {
    lines = JSON.parse(r.lines) as InvoiceLine[];
  } catch {
    lines = [];
  }
  return {
    id: r.id,
    number: r.number,
    year: r.year,
    seq: r.seq,
    issueDate: r.issue_date,
    clientName: r.client_name,
    clientAddress: r.client_address,
    clientPhone: r.client_phone,
    clientEmail: r.client_email,
    clientIce: r.client_ice,
    subject: r.subject,
    lines,
    tvaRate: r.tva_rate,
    totalHt: r.total_ht,
    totalTva: r.total_tva,
    totalTtc: r.total_ttc,
    paymentTerms: r.payment_terms,
    notes: r.notes,
    status: r.status,
    quoteId: r.quote_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function listInvoices(db: Db, limit = 500): Promise<InvoiceSummary[]> {
  const { results } = await db
    .prepare('SELECT id, number, issue_date, client_name, subject, total_ttc, status FROM invoices ORDER BY year DESC, seq DESC LIMIT ?1')
    .bind(limit)
    .all<Pick<Row, 'id' | 'number' | 'issue_date' | 'client_name' | 'subject' | 'total_ttc' | 'status'>>();
  return results.map((r) => ({ id: r.id, number: r.number, issueDate: r.issue_date, clientName: r.client_name, subject: r.subject, totalTtc: r.total_ttc, status: r.status }));
}

export async function getInvoice(db: Db, id: number): Promise<Invoice | null> {
  const r = await db.prepare('SELECT * FROM invoices WHERE id = ?1').bind(id).first<Row>();
  return r ? fromRow(r) : null;
}

async function mustGet(db: Db, id: number): Promise<Invoice> {
  const inv = await getInvoice(db, id);
  if (!inv) throw new AdminError(404, 'Facture introuvable.');
  return inv;
}

const yearOf = (date: string) => Number(date.slice(0, 4));

/** `v` must come from parseInvoiceInput. */
export async function createInvoice(db: Db, v: InvoiceInput): Promise<Invoice> {
  const t = computeTotals(v.lines, v.tvaRate);
  const year = yearOf(v.issueDate);
  // Next number of that year, computed and inserted in one statement (atomic in SQLite/D1).
  const row = await db
    .prepare(
      `INSERT INTO invoices (year, seq, number, issue_date, client_name, client_address, client_phone, client_email, client_ice, subject, lines, tva_rate, total_ht, total_tva, total_ttc, payment_terms, notes, quote_id)
       SELECT CAST(?1 AS INTEGER), n, printf('F-%d-%03d', CAST(?1 AS INTEGER), n), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16
         FROM (SELECT CAST(COALESCE(MAX(seq), 0) + 1 AS INTEGER) AS n FROM invoices WHERE year = CAST(?1 AS INTEGER))
       RETURNING *`,
    )
    .bind(year, v.issueDate, v.clientName, v.clientAddress, v.clientPhone, v.clientEmail, v.clientIce, v.subject, JSON.stringify(v.lines), v.tvaRate, t.ht, t.tva, t.ttc, v.paymentTerms, v.notes, v.quoteId)
    .first<Row>();
  if (!row) throw new AdminError(500, 'La facture n’a pas pu être enregistrée.');
  // The SQL builds the same text as invoiceNumber(); checked by a test.
  if (row.number !== invoiceNumber(row.year, row.seq)) console.warn('[invoices] unexpected number format', row.number);
  return fromRow(row);
}

export async function updateInvoice(db: Db, id: number, v: InvoiceInput): Promise<Invoice> {
  const cur = await mustGet(db, id);
  if (yearOf(v.issueDate) !== cur.year)
    throw new AdminError(400, `La facture ${cur.number} appartient à l’année ${cur.year} : choisissez une date en ${cur.year}, ou créez une nouvelle facture.`, {
      issueDate: `Date en ${cur.year} uniquement (numéro ${cur.number}).`,
    });
  const t = computeTotals(v.lines, v.tvaRate);
  await db
    .prepare(
      `UPDATE invoices SET issue_date = ?2, client_name = ?3, client_address = ?4, client_phone = ?5, client_email = ?6, client_ice = ?7, subject = ?8, lines = ?9,
              tva_rate = ?10, total_ht = ?11, total_tva = ?12, total_ttc = ?13, payment_terms = ?14, notes = ?15,
              updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
        WHERE id = ?1`,
    )
    .bind(id, v.issueDate, v.clientName, v.clientAddress, v.clientPhone, v.clientEmail, v.clientIce, v.subject, JSON.stringify(v.lines), v.tvaRate, t.ht, t.tva, t.ttc, v.paymentTerms, v.notes)
    .run();
  return mustGet(db, id);
}

export async function setInvoiceStatus(db: Db, id: number, status: unknown): Promise<Invoice> {
  if (!INVOICE_STATUSES.includes(status as InvoiceStatus)) throw new AdminError(400, 'Statut inconnu.');
  await mustGet(db, id);
  await db.prepare("UPDATE invoices SET status = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?1").bind(id, status).run();
  return mustGet(db, id);
}

/** True when no later invoice exists in the same year (it can then be deleted). */
export async function isLastOfYear(db: Db, inv: Pick<Invoice, 'year' | 'seq'>): Promise<boolean> {
  const r = await db.prepare('SELECT MAX(seq) AS m FROM invoices WHERE year = ?1').bind(inv.year).first<{ m: number }>();
  return (r?.m ?? 0) === inv.seq;
}

export async function deleteInvoice(db: Db, id: number): Promise<void> {
  const inv = await mustGet(db, id);
  if (!(await isLastOfYear(db, inv)))
    throw new AdminError(409, `Seule la dernière facture de ${inv.year} peut être supprimée (pour ne pas laisser de trou dans la numérotation). Marquez plutôt ${inv.number} comme « Annulée ».`);
  await db.prepare('DELETE FROM invoices WHERE id = ?1').bind(id).run();
}

// ------------------------------------------------------------------ settings

export async function getInvoiceSettings(db: Db): Promise<InvoiceSettings> {
  const row = await db.prepare("SELECT value FROM company_settings WHERE key = 'invoice'").first<{ value: string }>();
  if (!row) return settingsFromStored(null);
  try {
    return settingsFromStored(JSON.parse(row.value));
  } catch {
    return settingsFromStored(null);
  }
}

/** `value` must come from parseInvoiceSettings. */
export async function saveInvoiceSettings(db: Db, value: InvoiceSettings): Promise<InvoiceSettings> {
  await db
    .prepare(
      `INSERT INTO company_settings (key, value) VALUES ('invoice', ?1)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
    )
    .bind(JSON.stringify(value))
    .run();
  return getInvoiceSettings(db);
}

/** Client details from a quote request, to start an invoice from it. */
export async function quoteForInvoice(db: Db, id: number): Promise<{ id: number; clientName: string; clientPhone: string; clientAddress: string; subject: string } | null> {
  const r = await db.prepare('SELECT id, full_name, phone, city, service_label FROM quote_requests WHERE id = ?1').bind(id).first<{ id: number; full_name: string; phone: string; city: string; service_label: string }>();
  return r ? { id: r.id, clientName: r.full_name, clientPhone: r.phone, clientAddress: r.city, subject: r.service_label } : null;
}
