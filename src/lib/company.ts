/**
 * Verified company information (Phase 0 audit + owner confirmations).
 * `null` = pending official information (DECISIONS D7): never displayed,
 * never invented. In Phase 8 these values become editable in the admin
 * (D1 `company_settings`); this file is the build-time fallback.
 */
export const COMPANY = {
  name: 'O&H PRO CLIM',
  // Confirmed by the owner on 2026-12-03 (D10)
  phones: ['+212649811813', '+212660027984'] as const,
  whatsapp: '212649811813', // international format, digits only (wa.me)
  email: 'ohproclim93@gmail.com',
  social: {
    instagram: 'https://www.instagram.com/oh.pro.clim',
    facebook: 'https://www.facebook.com/share/1Ji1ip8Cxb/', // owner to provide permanent page URL (C6)
  },
  // Pending official information (D7)
  address: null as string | null,
  openingHours: null as string | null,
  ice: null as string | null,
  rc: null as string | null,
} as const;

/** "+212649811813" → "+212 6 49 81 18 13" (Moroccan grouping). */
export function formatPhone(e164: string): string {
  const d = e164.replace(/\D/g, '');
  if (d.startsWith('212') && d.length === 12) {
    const n = d.slice(3);
    return `+212 ${n[0]} ${n.slice(1, 3)} ${n.slice(3, 5)} ${n.slice(5, 7)} ${n.slice(7, 9)}`;
  }
  return e164;
}

export function whatsappUrl(message?: string): string {
  const base = `https://wa.me/${COMPANY.whatsapp}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
