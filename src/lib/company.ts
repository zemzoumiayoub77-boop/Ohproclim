/**
 * Company information.
 *
 * Since Phase 8 the administrator edits these values (Admin → Entreprise,
 * stored in D1 `company_settings`, key "company"). `COMPANY` below holds the
 * verified values from the Phase 0 audit and owner confirmations: it is the
 * starting point of the admin form and the fallback when D1 is unreachable.
 * Empty values = official information still pending (DECISIONS D7): never
 * displayed, never invented.
 *
 * Pure module (also imported by browser scripts).
 */
export interface CompanyInfo {
  name: string;
  /** E.164, e.g. "+212649811813". 1 to 3 numbers; the first one is the main line. */
  phones: string[];
  /** International format, digits only (wa.me), e.g. "212649811813". */
  whatsapp: string;
  email: string;
  social: { instagram: string; facebook: string };
  address: string;
  /** Opening hours as written by the owner, per language ('' = not shown). */
  hours: { fr: string; ar: string; en: string };
  /** Legal identifiers (Morocco): ICE (15 digits), RC, IF (identifiant fiscal). '' = not shown. */
  ice: string;
  rc: string;
  taxId: string;
}

export const COMPANY: CompanyInfo = {
  name: 'O&H PRO CLIM',
  // Confirmed by the owner on 2026-12-03 (D10)
  phones: ['+212649811813', '+212660027984'],
  whatsapp: '212649811813',
  email: 'ohproclim93@gmail.com',
  social: {
    instagram: 'https://www.instagram.com/oh.pro.clim',
    facebook: 'https://www.facebook.com/share/1Ji1ip8Cxb/', // owner to provide permanent page URL (C6)
  },
  // Pending official information (D7)
  address: '',
  hours: { fr: '', ar: '', en: '' },
  // Given by the owner on 2026-12-12 (company card): ICE, RC, IF. The RIB is
  // deliberately on neither the website nor the invoices (owner's choice).
  ice: '003934820000080',
  rc: '725725',
  taxId: '72061254',
};

/** "+212649811813" → "+212 6 49 81 18 13" (Moroccan grouping). */
export function formatPhone(e164: string): string {
  const d = e164.replace(/\D/g, '');
  if (d.startsWith('212') && d.length === 12) {
    const n = d.slice(3);
    return `+212 ${n[0]} ${n.slice(1, 3)} ${n.slice(3, 5)} ${n.slice(5, 7)} ${n.slice(7, 9)}`;
  }
  return e164;
}

/** wa.me link to `number` (digits, international format) with an optional prefilled message. */
export function whatsappUrl(number: string, message?: string): string {
  const base = `https://wa.me/${number.replace(/\D/g, '')}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
