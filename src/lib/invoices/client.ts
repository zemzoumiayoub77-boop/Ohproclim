/**
 * Clients of the invoices (admin › Clients): validation of the form.
 * Same limits and rules as the client fields of an invoice.
 */
import { cleanLine, cleanText } from '@/lib/admin/project-input';
import { EMAIL, INVOICE_LIMITS as L, type InvoiceErrors } from '@/lib/invoices/invoice';

export interface ClientInput {
  name: string;
  phone: string;
  address: string;
  email: string;
  ice: string;
  notes: string;
}

export const CLIENT_NOTES_MAX = 1000;

export function parseClientInput(raw: unknown): { ok: true; value: ClientInput } | { ok: false; errors: InvoiceErrors } {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: InvoiceErrors = {};
  const text = (key: string, max: number, multi = false) => {
    const v = multi ? cleanText(r[key]) : cleanLine(r[key]);
    if (v.length > max) errors[key] = `${max} caractères maximum.`;
    return v;
  };
  const name = text('name', L.clientName);
  if (!name) errors['name'] = 'Indiquez le nom du client.';
  const phone = text('phone', L.clientPhone);
  const address = text('address', L.clientAddress, true);
  const email = text('email', L.clientEmail).toLowerCase();
  if (email && !EMAIL.test(email)) errors['email'] = 'Adresse e-mail non valide.';
  const ice = text('ice', L.clientIce).replace(/\s/g, '');
  if (ice && !/^\d{15}$/.test(ice)) errors['ice'] = 'L’ICE compte 15 chiffres.';
  const notes = text('notes', CLIENT_NOTES_MAX, true);
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, phone, address, email, ice, notes } };
}

/** Digits of a Moroccan phone number without country code or leading 0 ("+212 6 12…" and "06 12…" match). */
export function phoneKey(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.replace(/^00/, '').replace(/^212/, '').replace(/^0/, '');
}
