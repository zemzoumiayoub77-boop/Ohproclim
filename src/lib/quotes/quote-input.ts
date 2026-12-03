/**
 * Validation of the quote request form (shared by the browser and the API).
 * Pure: no runtime imports besides other pure modules. Errors are codes,
 * translated by the page. Limits mirror the `quote_requests` CHECKs.
 */
import { cleanLine, cleanText } from '@/lib/admin/project-input';

export const QUOTE_LIMITS = {
  nameMin: 2,
  nameMax: 100,
  cityMax: 80,
  descriptionMin: 10,
  descriptionMax: 3000,
} as const;

export type QuoteLang = 'fr' | 'ar' | 'en';

export interface QuoteInput {
  fullName: string;
  /** Normalised: "+212612345678" or another "+<country><number>". */
  phone: string;
  city: string;
  /** services.slug of a published service, or 'other'. */
  service: string;
  description: string;
  lang: QuoteLang;
}

export type QuoteErrorCode = 'required' | 'tooShort' | 'tooLong' | 'invalid';
export type QuoteField = 'fullName' | 'phone' | 'city' | 'service' | 'description';
export type QuoteFieldErrors = Partial<Record<QuoteField, QuoteErrorCode>>;
export type QuoteParse = { ok: true; value: QuoteInput } | { ok: false; errors: QuoteFieldErrors };

/**
 * Accepts the ways people write a phone number in Morocco and abroad:
 * "06 12 34 56 78", "0612-345-678", "+212 6 12 34 56 78", "00212612345678",
 * "212612345678", "+33 6 12 34 56 78". Returns null when it is not a number.
 */
export function normalizePhone(raw: string): string | null {
  const s = raw.trim();
  if (!s || /[^\d\s+().\-/]/.test(s)) return null;
  let d = s.replace(/\D/g, '');
  const plus = s.startsWith('+');
  if (!plus && d.startsWith('00')) d = d.slice(2);
  else if (!plus && /^0[5-7]\d{8}$/.test(d)) d = `212${d.slice(1)}`; // Moroccan national format
  if (d.startsWith('2120')) d = `212${d.slice(4)}`; // "+212 0 6..." written with the trunk 0
  if (d.startsWith('212')) return /^212[5-7]\d{8}$/.test(d) ? `+${d}` : null;
  if (!plus && !s.startsWith('00')) return null; // other countries need +XX or 00XX
  return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
}

export function parseQuoteInput(raw: unknown, allowedServices: readonly string[]): QuoteParse {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: QuoteFieldErrors = {};

  const fullName = cleanLine(r['fullName']);
  const phoneRaw = cleanLine(r['phone']);
  const city = cleanLine(r['city']);
  const service = cleanLine(r['service']);
  const description = cleanText(r['description']);
  const langRaw = r['lang'];
  const lang: QuoteLang = langRaw === 'ar' || langRaw === 'en' ? langRaw : 'fr';

  if (!fullName) errors.fullName = 'required';
  else if (fullName.length < QUOTE_LIMITS.nameMin) errors.fullName = 'tooShort';
  else if (fullName.length > QUOTE_LIMITS.nameMax) errors.fullName = 'tooLong';

  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  if (!phoneRaw) errors.phone = 'required';
  else if (!phone) errors.phone = 'invalid';

  if (!city) errors.city = 'required';
  else if (city.length > QUOTE_LIMITS.cityMax) errors.city = 'tooLong';

  if (!service) errors.service = 'required';
  else if (service !== 'other' && !allowedServices.includes(service)) errors.service = 'invalid';

  if (!description) errors.description = 'required';
  else if (description.length < QUOTE_LIMITS.descriptionMin) errors.description = 'tooShort';
  else if (description.length > QUOTE_LIMITS.descriptionMax) errors.description = 'tooLong';

  return Object.keys(errors).length || !phone
    ? { ok: false, errors }
    : { ok: true, value: { fullName, phone, city, service, description, lang } };
}

/** Pre-filled WhatsApp message summarising the request (visitor's language). */
export function quoteWhatsappMessage(
  q: { id: number | null; fullName: string; city: string; serviceLabel: string; description: string },
  t: { intro: string; ref: string; name: string; city: string; service: string; project: string },
  maxDescription = 600,
): string {
  const desc = q.description.length > maxDescription ? `${q.description.slice(0, maxDescription).trimEnd()}…` : q.description;
  return [
    q.id ? `${t.intro} (${t.ref} ${q.id})` : t.intro,
    `${t.name} : ${q.fullName}`,
    `${t.city} : ${q.city}`,
    `${t.service} : ${q.serviceLabel}`,
    `${t.project} : ${desc}`,
  ].join('\n');
}
