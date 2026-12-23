/**
 * Devis (estimates, migration 0008) and factures (invoices, migration 0006)
 * of /admin: storage in D1. Both have the same content; the table, number
 * prefix and statuses differ (src/lib/invoices/kinds.ts).
 *
 * Numbers: F-<year of the date>-<001, 002…> (D-… for a devis), given by the
 * server in the same SQL statement that inserts the row (no two documents
 * can get the same number, no gap). The number never changes afterwards, so
 * the date can only move within the same year. Only the last invoice of a
 * year can be deleted (any other one is marked "Annulée"); a devis can be
 * deleted at any time.
 */
import { computeTotals, catalogueToText, settingsFromStored, type InvoiceInput, type InvoiceLine, type InvoiceSettings } from '@/lib/invoices/invoice';
import { addDays, DOC, docNumber, type DocKind, type DocStatus, type InvoiceStatus } from '@/lib/invoices/kinds';
import { AdminError, type Db } from '@/lib/server/admin-projects';
import { clientForInvoice } from '@/lib/server/clients';

export interface Invoice extends InvoiceInput {
  kind: DocKind;
  id: number;
  number: string;
  year: number;
  seq: number;
  totalHt: number;
  totalTva: number;
  totalTtc: number;
  status: DocStatus;
  /** Card in admin › Clients (null: deleted or never linked). */
  clientId: number | null;
  /** Devis only: the invoice made from it. */
  invoiceId: number | null;
  createdAt: string;
  updatedAt: string;
}

export type InvoiceSummary = Pick<Invoice, 'id' | 'number' | 'issueDate' | 'clientName' | 'subject' | 'totalTtc' | 'status' | 'clientId'>;

interface Row {
  id: number;
  year: number;
  seq: number;
  number: string;
  issue_date: string;
  valid_until?: string;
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
  status: DocStatus;
  quote_id: number | null;
  client_id: number | null;
  estimate_id?: number | null;
  invoice_id?: number | null;
  created_at: string;
  updated_at: string;
}

function fromRow(kind: DocKind, r: Row): Invoice {
  let lines: InvoiceLine[] = [];
  try {
    lines = JSON.parse(r.lines) as InvoiceLine[];
  } catch {
    lines = [];
  }
  return {
    kind,
    id: r.id,
    number: r.number,
    year: r.year,
    seq: r.seq,
    issueDate: r.issue_date,
    validUntil: r.valid_until ?? '',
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
    clientId: r.client_id ?? null,
    estimateId: r.estimate_id ?? null,
    invoiceId: r.invoice_id ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

// Fixed SQL text for each table (the table names are constants, never input).
const COMMON = 'issue_date, client_name, client_address, client_phone, client_email, client_ice, subject, lines, tva_rate, total_ht, total_tva, total_ttc, payment_terms, notes, quote_id';
function statements(table: 'invoices' | 'estimates', prefix: 'F' | 'D', extra: 'estimate_id' | 'valid_until') {
  return {
    list: `SELECT id, number, issue_date, client_name, subject, total_ttc, status, client_id FROM ${table} ORDER BY year DESC, seq DESC LIMIT ?1`,
    get: `SELECT * FROM ${table} WHERE id = ?1`,
    insert: `INSERT INTO ${table} (year, seq, number, ${COMMON}, ${extra})
       SELECT CAST(?1 AS INTEGER), n, printf('${prefix}-%d-%03d', CAST(?1 AS INTEGER), n), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17
         FROM (SELECT CAST(max(COALESCE(MAX(seq), 0) + 1, CAST(?18 AS INTEGER)) AS INTEGER) AS n FROM ${table} WHERE year = CAST(?1 AS INTEGER))
       RETURNING *`,
    update: `UPDATE ${table} SET issue_date = ?2, client_name = ?3, client_address = ?4, client_phone = ?5, client_email = ?6, client_ice = ?7, subject = ?8, lines = ?9,
              tva_rate = ?10, total_ht = ?11, total_tva = ?12, total_ttc = ?13, payment_terms = ?14, notes = ?15${extra === 'valid_until' ? ', valid_until = ?16' : ''},
              updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
        WHERE id = ?1`,
    status: `UPDATE ${table} SET status = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?1`,
    client: `UPDATE ${table} SET client_id = ?2 WHERE id = ?1`,
    maxSeq: `SELECT MAX(seq) AS m FROM ${table} WHERE year = ?1`,
    delete: `DELETE FROM ${table} WHERE id = ?1`,
  };
}
const DOC_SQL = { invoice: statements('invoices', 'F', 'estimate_id'), estimate: statements('estimates', 'D', 'valid_until') };

export async function listDocs(db: Db, kind: DocKind, limit = 500): Promise<InvoiceSummary[]> {
  const { results } = await db.prepare(DOC_SQL[kind].list).bind(limit).all<Pick<Row, 'id' | 'number' | 'issue_date' | 'client_name' | 'subject' | 'total_ttc' | 'status' | 'client_id'>>();
  return results.map((r) => ({ id: r.id, number: r.number, issueDate: r.issue_date, clientName: r.client_name, subject: r.subject, totalTtc: r.total_ttc, status: r.status, clientId: r.client_id ?? null }));
}

export async function getDoc(db: Db, kind: DocKind, id: number): Promise<Invoice | null> {
  const r = await db.prepare(DOC_SQL[kind].get).bind(id).first<Row>();
  return r ? fromRow(kind, r) : null;
}

async function mustGet(db: Db, kind: DocKind, id: number): Promise<Invoice> {
  const doc = await getDoc(db, kind, id);
  if (!doc) throw new AdminError(404, `${DOC[kind].label} introuvable.`);
  return doc;
}

const yearOf = (date: string) => Number(date.slice(0, 4));

/** `v` must come from parseInvoiceInput. */
export async function createDoc(db: Db, kind: DocKind, v: InvoiceInput): Promise<Invoice> {
  const t = computeTotals(v.lines, v.tvaRate);
  const year = yearOf(v.issueDate);
  let quoteId = v.quoteId;
  const estimate = kind === 'invoice' && v.estimateId !== null ? await getDoc(db, 'estimate', v.estimateId) : null;
  if (estimate && quoteId === null) quoteId = estimate.quoteId;
  // Next number of that year, computed and inserted in one statement (atomic in SQLite/D1):
  // the last number + 1, or the first number chosen in Réglages for that year if higher.
  const start = kind === 'invoice' ? await numberingStart(db, year) : 1;
  const row = await db
    .prepare(DOC_SQL[kind].insert)
    .bind(year, v.issueDate, v.clientName, v.clientAddress, v.clientPhone, v.clientEmail, v.clientIce, v.subject, JSON.stringify(v.lines), v.tvaRate, t.ht, t.tva, t.ttc, v.paymentTerms, v.notes, quoteId, kind === 'invoice' ? (estimate?.id ?? null) : v.validUntil, start)
    .first<Row>();
  if (!row) throw new AdminError(500, 'Le document n’a pas pu être enregistré.');
  // The SQL builds the same text as docNumber(); checked by a test.
  if (row.number !== docNumber(kind, row.year, row.seq)) console.warn('[documents] unexpected number format', row.number);
  await linkClient(db, kind, row.id, v);
  if (kind === 'invoice') {
    // The devis it comes from is accepted and points to it.
    if (estimate) await db.prepare("UPDATE estimates SET status = 'accepted', invoice_id = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?1").bind(estimate.id, row.id).run();
    // The website request it answers is done: it leaves the requests « à traiter ».
    if (quoteId !== null) await db.prepare("UPDATE quote_requests SET status = 'done' WHERE id = ?1 AND status IN ('new','contacted')").bind(quoteId).run();
  } else if (quoteId !== null) {
    // A devis was made for the request: the client has been answered.
    await db.prepare("UPDATE quote_requests SET status = 'contacted' WHERE id = ?1 AND status = 'new'").bind(quoteId).run();
  }
  return mustGet(db, kind, row.id);
}

/** Creates or completes the client card of the document and links them. */
async function linkClient(db: Db, kind: DocKind, id: number, v: InvoiceInput): Promise<void> {
  const clientId = await clientForInvoice(db, v);
  await db.prepare(DOC_SQL[kind].client).bind(id, clientId).run();
}

export async function updateDoc(db: Db, kind: DocKind, id: number, v: InvoiceInput): Promise<Invoice> {
  const cur = await mustGet(db, kind, id);
  if (yearOf(v.issueDate) !== cur.year)
    throw new AdminError(400, `${DOC[kind].label} ${cur.number} appartient à l’année ${cur.year} : choisissez une date en ${cur.year}, ou créez un nouveau document.`, {
      issueDate: `Date en ${cur.year} uniquement (numéro ${cur.number}).`,
    });
  const t = computeTotals(v.lines, v.tvaRate);
  const args: unknown[] = [id, v.issueDate, v.clientName, v.clientAddress, v.clientPhone, v.clientEmail, v.clientIce, v.subject, JSON.stringify(v.lines), v.tvaRate, t.ht, t.tva, t.ttc, v.paymentTerms, v.notes];
  if (kind === 'estimate') args.push(v.validUntil);
  await db.prepare(DOC_SQL[kind].update).bind(...args).run();
  await linkClient(db, kind, id, v);
  return mustGet(db, kind, id);
}

export async function setDocStatus(db: Db, kind: DocKind, id: number, status: unknown): Promise<Invoice> {
  if (!DOC[kind].statuses.includes(status as DocStatus)) throw new AdminError(400, 'Statut inconnu.');
  await mustGet(db, kind, id);
  await db.prepare(DOC_SQL[kind].status).bind(id, status).run();
  return mustGet(db, kind, id);
}

/** True when no later document of the same kind exists in the same year. */
export async function isLastOfYear(db: Db, doc: Pick<Invoice, 'year' | 'seq'> & { kind?: DocKind }): Promise<boolean> {
  const kind: DocKind = doc.kind ?? 'invoice';
  const r = await db.prepare(DOC_SQL[kind].maxSeq).bind(doc.year).first<{ m: number }>();
  return (r?.m ?? 0) === doc.seq;
}

/** Whether the document can be deleted (any devis; only the last invoice of its year). */
export async function canDeleteDoc(db: Db, doc: Invoice): Promise<boolean> {
  return doc.kind === 'estimate' || (await isLastOfYear(db, doc));
}

export async function deleteDoc(db: Db, kind: DocKind, id: number): Promise<void> {
  const doc = await mustGet(db, kind, id);
  if (!(await canDeleteDoc(db, doc)))
    throw new AdminError(409, `Seule la dernière facture de ${doc.year} peut être supprimée (pour ne pas laisser de trou dans la numérotation). Marquez plutôt ${doc.number} comme « Annulée ».`);
  if (kind === 'estimate') await db.prepare('UPDATE invoices SET estimate_id = NULL WHERE estimate_id = ?1').bind(id).run();
  else await db.prepare("UPDATE estimates SET invoice_id = NULL WHERE invoice_id = ?1").bind(id).run();
  await db.prepare(DOC_SQL[kind].delete).bind(id).run();
}

// Invoice shortcuts (the first API, kept for the routes and tests).
export const listInvoices = (db: Db, limit?: number) => listDocs(db, 'invoice', limit);
export const getInvoice = (db: Db, id: number) => getDoc(db, 'invoice', id);
export const createInvoice = (db: Db, v: InvoiceInput) => createDoc(db, 'invoice', v);
export const updateInvoice = (db: Db, id: number, v: InvoiceInput) => updateDoc(db, 'invoice', id, v);
export const setInvoiceStatus = (db: Db, id: number, status: unknown) => setDocStatus(db, 'invoice', id, status);
export const deleteInvoice = (db: Db, id: number) => deleteDoc(db, 'invoice', id);
export type { InvoiceStatus };

// ------------------------------------------------------------------ settings

export async function getInvoiceSettings(db: Db): Promise<InvoiceSettings> {
  const { results } = await db.prepare("SELECT key, value FROM company_settings WHERE key IN ('invoice', 'invoice_catalogue')").all<{ key: string; value: string }>();
  const read = (k: string): unknown => {
    const row = results.find((r) => r.key === k);
    if (!row) return null;
    try {
      return JSON.parse(row.value);
    } catch {
      return null;
    }
  };
  const cat = read('invoice_catalogue');
  return settingsFromStored(read('invoice'), typeof cat === 'string' ? cat : null);
}

/** `value` must come from parseInvoiceSettings. The supplies list is kept under its own key. */
export async function saveInvoiceSettings(db: Db, value: InvoiceSettings): Promise<InvoiceSettings> {
  const { catalogue, ...rest } = value;
  const upsert = (key: string, v: unknown) =>
    db
      .prepare(
        `INSERT INTO company_settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
      )
      .bind(key, JSON.stringify(v));
  await db.batch([upsert('invoice', rest), upsert('invoice_catalogue', catalogueToText(catalogue))]);
  return getInvoiceSettings(db);
}

// ------------------------------------------------------------------ numbering

/** Highest invoice number allowed as a starting point (F-<year>-NNNNN). */
export const MAX_START = 99999;

export interface InvoiceNumbering {
  year: number;
  /** Last invoice number used this year (0 = none). */
  last: number;
  /** Number the next invoice of that year will get. */
  next: number;
}

async function storedStart(db: Db): Promise<{ year: number; next: number } | null> {
  const r = await db.prepare("SELECT value FROM company_settings WHERE key = 'invoice_numbering'").first<{ value: string }>();
  try {
    const v = r ? (JSON.parse(r.value) as { year?: unknown; next?: unknown }) : null;
    return v && Number.isInteger(v.year) && Number.isInteger(v.next) ? { year: v.year as number, next: v.next as number } : null;
  } catch {
    return null;
  }
}

/** First number chosen for that year in Réglages (1 if none). */
async function numberingStart(db: Db, year: number): Promise<number> {
  const s = await storedStart(db);
  return s && s.year === year ? s.next : 1;
}

export async function getNumbering(db: Db, year: number): Promise<InvoiceNumbering> {
  const [m, start] = await Promise.all([db.prepare('SELECT MAX(seq) AS m FROM invoices WHERE year = ?1').bind(year).first<{ m: number | null }>(), numberingStart(db, year)]);
  const last = m?.m ?? 0;
  return { year, last, next: Math.max(last + 1, start) };
}

/**
 * Number of the next invoice of `year` (e.g. 20 → F-2026-020). It can only go
 * up: never at or below a number already used, so no number is given twice.
 */
export async function setNumbering(db: Db, year: number, raw: unknown): Promise<InvoiceNumbering> {
  const next = typeof raw === 'number' ? raw : typeof raw === 'string' && /^\s*\d{1,6}\s*$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(next) || next < 1 || next > MAX_START) throw new AdminError(400, 'Certains champs sont à corriger.', { next: `Indiquez un nombre entre 1 et ${MAX_START}.` });
  const now = await getNumbering(db, year);
  if (next <= now.last) {
    throw new AdminError(400, 'Certains champs sont à corriger.', { next: `La facture ${docNumber('invoice', year, now.last)} existe déjà : le prochain numéro doit être au moins ${now.last + 1}.` });
  }
  await db
    .prepare(
      `INSERT INTO company_settings (key, value) VALUES ('invoice_numbering', ?1)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')`,
    )
    .bind(JSON.stringify({ year, next }))
    .run();
  return getNumbering(db, year);
}

/** Client details from a quote request, to start an invoice from it. */
export async function quoteForInvoice(db: Db, id: number): Promise<{ id: number; clientName: string; clientPhone: string; clientAddress: string; subject: string } | null> {
  const r = await db.prepare('SELECT id, full_name, phone, city, service_label FROM quote_requests WHERE id = ?1').bind(id).first<{ id: number; full_name: string; phone: string; city: string; service_label: string }>();
  return r ? { id: r.id, clientName: r.full_name, clientPhone: r.phone, clientAddress: r.city, subject: r.service_label } : null;
}

/** Client card details, to start an invoice from admin › Clients. */
export async function clientDraft(db: Db, id: number): Promise<{ clientName: string; clientPhone: string; clientAddress: string; clientEmail: string; clientIce: string } | null> {
  const r = await db.prepare('SELECT name, phone, address, email, ice FROM clients WHERE id = ?1').bind(id).first<{ name: string; phone: string; address: string; email: string; ice: string }>();
  return r ? { clientName: r.name, clientPhone: r.phone, clientAddress: r.address, clientEmail: r.email, clientIce: r.ice } : null;
}

/**
 * Starting content of a new devis or invoice page, from the address:
 *   ?devis=<id>       a request sent from the website (client, city, service)
 *   ?client=<id>      a client card
 *   ?devis-doc=<id>   (invoice only) a devis: everything is copied from it
 */
export async function newDocStart(db: Db, kind: DocKind, params: URLSearchParams) {
  const num = (k: string) => {
    const v = params.get(k) ?? '';
    return /^\d{1,10}$/.test(v) ? Number(v) : null;
  };
  const settings = await getInvoiceSettings(db);
  // Today in Morocco (the date the director sees on the document).
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(new Date());
  const fromEstimate = kind === 'invoice' && num('devis-doc') !== null ? await getDoc(db, 'estimate', num('devis-doc')!) : null;
  const quote = !fromEstimate && num('devis') !== null ? await quoteForInvoice(db, num('devis')!) : null;
  const client = !fromEstimate && !quote && num('client') !== null ? await clientDraft(db, num('client')!) : null;
  const { results: clients } = await db.prepare('SELECT id, name, phone, address, email, ice FROM clients ORDER BY name COLLATE NOCASE, id LIMIT 2000').all<{ id: number; name: string; phone: string; address: string; email: string; ice: string }>();
  const draft = fromEstimate
    ? {
        issueDate: today,
        clientName: fromEstimate.clientName,
        clientAddress: fromEstimate.clientAddress,
        clientPhone: fromEstimate.clientPhone,
        clientEmail: fromEstimate.clientEmail,
        clientIce: fromEstimate.clientIce,
        subject: fromEstimate.subject,
        tvaRate: fromEstimate.tvaRate,
        paymentTerms: fromEstimate.paymentTerms || settings.paymentTerms,
        notes: fromEstimate.notes,
        quoteId: fromEstimate.quoteId,
        lines: fromEstimate.lines,
        validUntil: '',
        estimateId: fromEstimate.id,
      }
    : {
        issueDate: today,
        clientName: quote?.clientName ?? client?.clientName ?? '',
        clientAddress: quote?.clientAddress ?? client?.clientAddress ?? '',
        clientPhone: quote?.clientPhone ?? client?.clientPhone ?? '',
        clientEmail: client?.clientEmail ?? '',
        clientIce: client?.clientIce ?? '',
        subject: quote?.subject ?? '',
        tvaRate: settings.defaultTva,
        paymentTerms: settings.paymentTerms,
        notes: '',
        quoteId: quote?.id ?? null,
        lines: [] as InvoiceLine[],
        validUntil: kind === 'estimate' ? addDays(today, 30) : '',
        estimateId: null,
      };
  return { draft, settings, clients, fromEstimate: fromEstimate ? { id: fromEstimate.id, number: fromEstimate.number, invoiceId: fromEstimate.invoiceId } : null };
}

/**
 * « Envoyer sur WhatsApp » pressed on a devis made for a website request: the
 * request is answered, so it becomes « Terminée » (and its visitor a client,
 * already done when the devis was created). Returns whether it changed.
 */
export async function markEstimateSent(db: Db, id: number): Promise<{ requestDone: boolean }> {
  const doc = await getDoc(db, 'estimate', id);
  if (!doc) throw new AdminError(404, 'Devis introuvable.');
  if (!doc.quoteId) return { requestDone: false };
  const r = await db.prepare("UPDATE quote_requests SET status = 'done' WHERE id = ?1 AND status IN ('new', 'contacted')").bind(doc.quoteId).run();
  return { requestDone: ((r as { meta?: { changes?: number } }).meta?.changes ?? 0) > 0 };
}
