/**
 * Validation of the "Entreprise" admin form (browser and API). Pure.
 * Only the phones, WhatsApp number and e-mail are required; everything else
 * is optional and simply not shown on the site while empty (never invented).
 */
import { cleanLine } from '@/lib/admin/project-input';
import { normalizePhone } from '@/lib/quotes/quote-input';
import { COMPANY, type CompanyInfo } from '@/lib/company';

export const COMPANY_LIMITS = { phonesMax: 3, emailMax: 120, urlMax: 300, addressMax: 200, hoursMax: 200, rcMax: 40, taxIdMax: 12 } as const;

export type CompanyField = 'phones' | 'whatsapp' | 'email' | 'instagram' | 'facebook' | 'address' | 'hours' | 'ice' | 'rc' | 'taxId';
export type CompanyErrors = Partial<Record<CompanyField, string>>;
export type CompanyParse = { ok: true; value: CompanyInfo } | { ok: false; errors: CompanyErrors };

const EMAIL = /^[^\s@<>()",;:]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

/** https URL on one of the given hosts (exactly, or a subdomain listed). */
function socialUrl(raw: string, hosts: readonly string[]): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    if (!hosts.includes(u.hostname.toLowerCase())) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function parseCompanyInput(raw: unknown): CompanyParse {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: CompanyErrors = {};

  const phonesRaw = Array.isArray(r['phones']) ? r['phones'].map(cleanLine).filter(Boolean) : [];
  const phones: string[] = [];
  if (!phonesRaw.length) errors.phones = 'Indiquez au moins un numéro de téléphone.';
  else if (phonesRaw.length > COMPANY_LIMITS.phonesMax) errors.phones = `${COMPANY_LIMITS.phonesMax} numéros maximum.`;
  else {
    for (const p of phonesRaw) {
      const n = normalizePhone(p);
      if (!n) {
        errors.phones = `Numéro non valide : « ${p} ». Exemple : 06 12 34 56 78.`;
        break;
      }
      if (!phones.includes(n)) phones.push(n);
    }
  }

  const waRaw = cleanLine(r['whatsapp']);
  const wa = waRaw ? normalizePhone(waRaw) : null;
  if (!waRaw) errors.whatsapp = 'Indiquez le numéro WhatsApp.';
  else if (!wa) errors.whatsapp = 'Numéro WhatsApp non valide. Exemple : 06 12 34 56 78.';

  const email = cleanLine(r['email']).toLowerCase();
  if (!email) errors.email = 'Indiquez l’adresse e-mail.';
  else if (email.length > COMPANY_LIMITS.emailMax || !EMAIL.test(email)) errors.email = 'Adresse e-mail non valide.';

  const igRaw = cleanLine(r['instagram']);
  const instagram = igRaw ? socialUrl(igRaw, ['instagram.com', 'www.instagram.com']) : '';
  if (igRaw && (!instagram || igRaw.length > COMPANY_LIMITS.urlMax)) errors.instagram = 'Lien Instagram non valide. Exemple : https://www.instagram.com/votre.compte';

  const fbRaw = cleanLine(r['facebook']);
  const facebook = fbRaw ? socialUrl(fbRaw, ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com']) : '';
  if (fbRaw && (!facebook || fbRaw.length > COMPANY_LIMITS.urlMax)) errors.facebook = 'Lien Facebook non valide. Exemple : https://www.facebook.com/votre.page';

  const address = cleanLine(r['address']);
  if (address.length > COMPANY_LIMITS.addressMax) errors.address = `${COMPANY_LIMITS.addressMax} caractères maximum.`;

  const h = r['hours'] && typeof r['hours'] === 'object' ? (r['hours'] as Record<string, unknown>) : {};
  const hours = { fr: cleanLine(h['fr']), ar: cleanLine(h['ar']), en: cleanLine(h['en']) };
  if (Object.values(hours).some((v) => v.length > COMPANY_LIMITS.hoursMax)) errors.hours = `${COMPANY_LIMITS.hoursMax} caractères maximum par langue.`;

  const ice = cleanLine(r['ice']).replace(/\s/g, '');
  if (ice && !/^\d{15}$/.test(ice)) errors.ice = 'L’ICE comporte 15 chiffres.';

  const rc = cleanLine(r['rc']);
  if (rc.length > COMPANY_LIMITS.rcMax) errors.rc = `${COMPANY_LIMITS.rcMax} caractères maximum.`;

  const taxId = cleanLine(r['taxId']).replace(/\s/g, '');
  if (taxId && (!/^\d+$/.test(taxId) || taxId.length > COMPANY_LIMITS.taxIdMax)) errors.taxId = 'L’IF ne comporte que des chiffres.';

  if (Object.keys(errors).length || !wa) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name: COMPANY.name,
      phones,
      whatsapp: wa.slice(1),
      email,
      social: { instagram: instagram ?? '', facebook: facebook ?? '' },
      address,
      hours,
      ice,
      rc,
      taxId,
    },
  };
}

/**
 * Reads a stored value defensively: anything missing or malformed falls back
 * to the verified defaults, so a bad row can never break the public site.
 */
export function companyFromStored(stored: unknown): CompanyInfo {
  if (!stored || typeof stored !== 'object') return COMPANY;
  const s = stored as Record<string, unknown>;
  const parsed = parseCompanyInput({
    ...s,
    instagram: (s['social'] as Record<string, unknown> | undefined)?.['instagram'],
    facebook: (s['social'] as Record<string, unknown> | undefined)?.['facebook'],
  });
  return parsed.ok ? parsed.value : COMPANY;
}
