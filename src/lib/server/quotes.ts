/**
 * Quote requests (devis): public submission and administrator follow-up.
 * Private data: never shown on the public site. The optional photo lives in
 * the PRIVATE R2 bucket and is only served to the administrator.
 */
import type { QuoteInput } from '@/lib/quotes/quote-input';
import { AdminError, type Db } from '@/lib/server/admin-projects';
import { clientForInvoice } from '@/lib/server/clients';

export type QuoteStatus = 'new' | 'contacted' | 'done' | 'archived';
export const QUOTE_STATUSES: readonly QuoteStatus[] = ['new', 'contacted', 'done', 'archived'];

export interface ServiceRef {
  id: number;
  slug: string;
  title: string;
}

export async function publishedServices(db: Db): Promise<ServiceRef[]> {
  const { results } = await db
    .prepare("SELECT id, slug, title_fr FROM services WHERE status = 'published' ORDER BY sort_order, id")
    .all<{ id: number; slug: string; title_fr: string }>();
  return results.map((s) => ({ id: s.id, slug: s.slug, title: s.title_fr }));
}

export interface Attachment {
  key: string;
  mime: 'image/webp' | 'image/jpeg';
}

/** Same phone + same description from the same connection in the last 24 h. */
export async function findRecentDuplicate(db: Db, phone: string, description: string, ipHash: string | null): Promise<{ id: number } | null> {
  return db
    .prepare(
      `SELECT id FROM quote_requests
        WHERE phone = ?1 AND description = ?2 AND ip_hash IS ?3
          AND created_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 day')
        ORDER BY id DESC LIMIT 1`,
    )
    .bind(phone, description, ipHash)
    .first<{ id: number }>();
}

/**
 * Saves a request. The same request (same phone + same description) sent
 * again within 24 h from the same connection is not stored twice: the first
 * one's id is returned (double click, page reloaded, network retry).
 */
export async function createQuote(
  db: Db,
  v: QuoteInput,
  service: ServiceRef | null,
  attachment: Attachment | null,
  ipHash: string | null,
): Promise<{ id: number; duplicate: boolean }> {
  const existing = await findRecentDuplicate(db, v.phone, v.description, ipHash);
  if (existing) return { id: existing.id, duplicate: true };

  const row = await db
    .prepare(
      `INSERT INTO quote_requests (full_name, phone, city, service_id, service_label, description, attachment_key, attachment_mime, lang, ip_hash)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) RETURNING id`,
    )
    .bind(
      v.fullName,
      v.phone,
      v.city,
      service?.id ?? null,
      service?.title ?? 'Autre / je ne sais pas',
      v.description,
      attachment?.key ?? null,
      attachment?.mime ?? null,
      v.lang,
      ipHash,
    )
    .first<{ id: number }>();
  if (!row) throw new Error('insert returned no row');
  return { id: row.id, duplicate: false };
}

export interface AdminQuote {
  id: number;
  fullName: string;
  phone: string;
  city: string;
  serviceLabel: string;
  description: string;
  hasPhoto: boolean;
  lang: string;
  status: QuoteStatus;
  adminNote: string;
  createdAt: string;
  /** Invoice made from this request, if any. */
  invoice: { id: number; number: string } | null;
  /** Devis made for this request, if any. */
  estimate: { id: number; number: string } | null;
}

interface QuoteRow {
  id: number;
  full_name: string;
  phone: string;
  city: string;
  service_label: string;
  description: string;
  attachment_key: string | null;
  lang: string;
  status: QuoteStatus;
  admin_note: string;
  created_at: string;
  invoice_id: number | null;
  invoice_number: string | null;
  estimate_id: number | null;
  estimate_number: string | null;
}

const toQuote = (r: QuoteRow): AdminQuote => ({
  id: r.id,
  fullName: r.full_name,
  phone: r.phone,
  city: r.city,
  serviceLabel: r.service_label,
  description: r.description,
  hasPhoto: !!r.attachment_key,
  lang: r.lang,
  status: r.status,
  adminNote: r.admin_note,
  createdAt: r.created_at,
  invoice: r.invoice_id ? { id: r.invoice_id, number: r.invoice_number ?? '' } : null,
  estimate: r.estimate_id ? { id: r.estimate_id, number: r.estimate_number ?? '' } : null,
});

const SELECT = `SELECT q.id, q.full_name, q.phone, q.city, q.service_label, q.description, q.attachment_key, q.lang, q.status, q.admin_note, q.created_at,
       (SELECT i.id FROM invoices i WHERE i.quote_id = q.id ORDER BY i.id DESC LIMIT 1) AS invoice_id,
       (SELECT i.number FROM invoices i WHERE i.quote_id = q.id ORDER BY i.id DESC LIMIT 1) AS invoice_number,
       (SELECT e.id FROM estimates e WHERE e.quote_id = q.id ORDER BY e.id DESC LIMIT 1) AS estimate_id,
       (SELECT e.number FROM estimates e WHERE e.quote_id = q.id ORDER BY e.id DESC LIMIT 1) AS estimate_number
  FROM quote_requests q`;

export async function listQuotes(db: Db, limit = 500): Promise<AdminQuote[]> {
  const { results } = await db.prepare(`${SELECT} ORDER BY q.created_at DESC, q.id DESC LIMIT ?1`).bind(limit).all<QuoteRow>();
  return results.map(toQuote);
}

async function quoteRow(db: Db, id: number): Promise<QuoteRow> {
  const row = await db.prepare(`${SELECT} WHERE q.id = ?1`).bind(id).first<QuoteRow>();
  if (!row) throw new AdminError(404, 'Cette demande n’existe pas ou a été supprimée.');
  return row;
}

export async function quoteAttachment(db: Db, id: number): Promise<string | null> {
  return (await quoteRow(db, id)).attachment_key;
}

/**
 * The visitor who sent the request becomes a client (admin › Clients) once
 * they have been contacted: same phone or same name → the existing card.
 */
export async function clientFromQuote(db: Db, id: number): Promise<number> {
  const q = await quoteRow(db, id);
  return clientForInvoice(db, { clientName: q.full_name.trim(), clientPhone: q.phone.trim(), clientAddress: q.city.trim(), clientEmail: '', clientIce: '' });
}

export async function updateQuote(db: Db, id: number, patch: { status?: unknown; adminNote?: unknown }): Promise<AdminQuote> {
  await quoteRow(db, id);
  if (patch.status !== undefined) {
    if (!QUOTE_STATUSES.includes(patch.status as QuoteStatus)) throw new AdminError(400, 'Statut invalide.');
    await db.prepare('UPDATE quote_requests SET status = ?2 WHERE id = ?1').bind(id, patch.status).run();
    if (patch.status === 'contacted' || patch.status === 'done') await clientFromQuote(db, id);
  }
  if (patch.adminNote !== undefined) {
    if (typeof patch.adminNote !== 'string' || patch.adminNote.length > 2000) throw new AdminError(400, 'Note trop longue (2000 caractères maximum).');
    await db.prepare('UPDATE quote_requests SET admin_note = ?2 WHERE id = ?1').bind(id, patch.adminNote.trim()).run();
  }
  return toQuote(await quoteRow(db, id));
}

/** Deletes the request; returns the private photo key to remove from R2. */
export async function deleteQuote(db: Db, id: number): Promise<string | null> {
  const row = await quoteRow(db, id);
  await db.prepare('DELETE FROM quote_requests WHERE id = ?1').bind(id).run();
  return row.attachment_key;
}
