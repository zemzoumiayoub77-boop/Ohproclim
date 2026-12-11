/**
 * Clients (migration 0007). Created or completed automatically when an
 * invoice is saved, and managed by hand in admin › Clients. An invoice keeps
 * its own copy of the client details: editing or deleting a client never
 * changes an invoice.
 */
import { phoneKey, type ClientInput } from '@/lib/invoices/client';
import type { InvoiceInput } from '@/lib/invoices/invoice';
import { AdminError, type Db } from '@/lib/server/admin-projects';

const nameKey = (n: string) => n.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr');

export interface Client extends ClientInput {
  id: number;
  invoiceCount: number;
  /** Total TTC of the client's invoices that are not cancelled (centimes). */
  invoicedTtc: number;
  createdAt: string;
}

interface Row {
  id: number;
  name: string;
  phone: string;
  address: string;
  email: string;
  ice: string;
  notes: string;
  created_at: string;
  invoice_count: number;
  invoiced_ttc: number;
}

const SELECT = `SELECT c.id, c.name, c.phone, c.address, c.email, c.ice, c.notes, c.created_at,
       (SELECT COUNT(*) FROM invoices i WHERE i.client_id = c.id) AS invoice_count,
       (SELECT COALESCE(SUM(i.total_ttc), 0) FROM invoices i WHERE i.client_id = c.id AND i.status != 'cancelled') AS invoiced_ttc
  FROM clients c`;

const fromRow = (r: Row): Client => ({
  id: r.id,
  name: r.name,
  phone: r.phone,
  address: r.address,
  email: r.email,
  ice: r.ice,
  notes: r.notes,
  createdAt: r.created_at,
  invoiceCount: r.invoice_count,
  invoicedTtc: r.invoiced_ttc,
});

export async function listClients(db: Db, limit = 2000): Promise<Client[]> {
  const { results } = await db.prepare(`${SELECT} ORDER BY c.name COLLATE NOCASE, c.id LIMIT ?1`).bind(limit).all<Row>();
  return results.map(fromRow);
}

export async function getClient(db: Db, id: number): Promise<Client | null> {
  const r = await db.prepare(`${SELECT} WHERE c.id = ?1`).bind(id).first<Row>();
  return r ? fromRow(r) : null;
}

async function mustGet(db: Db, id: number): Promise<Client> {
  const c = await getClient(db, id);
  if (!c) throw new AdminError(404, 'Client introuvable.');
  return c;
}

export async function createClient(db: Db, v: ClientInput): Promise<Client> {
  const row = await db
    .prepare('INSERT INTO clients (name, phone, address, email, ice, notes) VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id')
    .bind(v.name, v.phone, v.address, v.email, v.ice, v.notes)
    .first<{ id: number }>();
  if (!row) throw new AdminError(500, 'Le client n’a pas pu être enregistré.');
  return mustGet(db, row.id);
}

export async function updateClient(db: Db, id: number, v: ClientInput): Promise<Client> {
  await mustGet(db, id);
  await db
    .prepare(
      `UPDATE clients SET name = ?2, phone = ?3, address = ?4, email = ?5, ice = ?6, notes = ?7,
              updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?1`,
    )
    .bind(id, v.name, v.phone, v.address, v.email, v.ice, v.notes)
    .run();
  return mustGet(db, id);
}

/** Deletes the client card only: its invoices stay as they are (unlinked). */
export async function deleteClient(db: Db, id: number): Promise<void> {
  await mustGet(db, id);
  await db.batch([db.prepare('UPDATE invoices SET client_id = NULL WHERE client_id = ?1').bind(id), db.prepare('DELETE FROM clients WHERE id = ?1').bind(id)]);
}

/**
 * The client of an invoice: the one with the same phone number, else the same
 * name; created if none. Empty details of an existing client are completed
 * with the invoice's (what the director typed by hand is never overwritten).
 */
export async function clientForInvoice(db: Db, v: Pick<InvoiceInput, 'clientName' | 'clientPhone' | 'clientAddress' | 'clientEmail' | 'clientIce'>): Promise<number> {
  // Compared here, not in SQL: SQLite's lower() ignores accents (« HÔTEL » ≠ « hôtel »).
  const { results } = await db.prepare('SELECT id, name, phone FROM clients ORDER BY id').all<{ id: number; name: string; phone: string }>();
  const key = phoneKey(v.clientPhone);
  const name = nameKey(v.clientName);
  const found = (key.length >= 6 ? results.find((c) => phoneKey(c.phone) === key) : undefined) ?? results.find((c) => nameKey(c.name) === name) ?? null;
  if (!found) {
    const row = await db
      .prepare('INSERT INTO clients (name, phone, address, email, ice) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id')
      .bind(v.clientName, v.clientPhone, v.clientAddress, v.clientEmail, v.clientIce)
      .first<{ id: number }>();
    if (!row) throw new AdminError(500, 'Le client n’a pas pu être enregistré.');
    return row.id;
  }
  await db
    .prepare(
      `UPDATE clients SET
         phone = CASE WHEN phone = '' THEN ?2 ELSE phone END,
         address = CASE WHEN address = '' THEN ?3 ELSE address END,
         email = CASE WHEN email = '' THEN ?4 ELSE email END,
         ice = CASE WHEN ice = '' THEN ?5 ELSE ice END,
         updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now')
       WHERE id = ?1`,
    )
    .bind(found.id, v.clientPhone, v.clientAddress, v.clientEmail, v.clientIce)
    .run();
  return found.id;
}
