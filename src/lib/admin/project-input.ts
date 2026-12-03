/**
 * Validation of the project form (shared by the admin UI and the API).
 *
 * Pure functions, no runtime imports: the browser uses them for instant
 * feedback and the server runs them again, because client checks can always
 * be bypassed. Limits mirror the CHECK constraints in migrations/0001.
 * Messages are in French: the admin interface is French.
 */

export const LIMITS = {
  title: 140,
  summary: 1000,
  city: 80,
  client: 120,
  slug: 100,
} as const;

export const MIN_YEAR = 1990;

export interface ProjectInput {
  slug: string; // '' = generate from the French title
  titleFr: string;
  titleAr: string;
  titleEn: string;
  summaryFr: string;
  summaryAr: string;
  summaryEn: string;
  city: string;
  cityAr: string;
  cityEn: string;
  year: number | null;
  month: number | null;
  serviceId: number | null;
  clientName: string | null;
}

export type FieldErrors = Partial<Record<keyof ProjectInput, string>>;

export type ParseResult = { ok: true; value: ProjectInput } | { ok: false; errors: FieldErrors };

// C0/C1 control characters except tab and newline, plus bidi overrides that
// could be used to disguise text.
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F‪-‮⁦-⁩]/g;

/** One-line text: trimmed, inner whitespace collapsed. */
export function cleanLine(v: unknown): string {
  return typeof v === 'string' ? v.normalize('NFC').replace(CONTROL, '').replace(/\s+/g, ' ').trim() : '';
}

/** Multi-line text: trimmed, at most one empty line between paragraphs. */
export function cleanText(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL, '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** URL-friendly identifier: "Hôtel à Rabat" → "hotel-a-rabat". */
export function slugify(text: string, max = 80): string {
  const s = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[œ]/g, 'oe')
    .replace(/[æ]/g, 'ae')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s.slice(0, max).replace(/-+$/, '');
}

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,99}$/;

function toInt(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN;
  return Number.isSafeInteger(n) ? n : NaN;
}

export function parseProjectInput(raw: unknown, now = new Date()): ParseResult {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const errors: FieldErrors = {};

  const v: ProjectInput = {
    slug: cleanLine(r['slug']).toLowerCase(),
    titleFr: cleanLine(r['titleFr']),
    titleAr: cleanLine(r['titleAr']),
    titleEn: cleanLine(r['titleEn']),
    summaryFr: cleanText(r['summaryFr']),
    summaryAr: cleanText(r['summaryAr']),
    summaryEn: cleanText(r['summaryEn']),
    city: cleanLine(r['city']),
    cityAr: cleanLine(r['cityAr']),
    cityEn: cleanLine(r['cityEn']),
    year: null,
    month: null,
    serviceId: null,
    clientName: cleanLine(r['clientName']) || null,
  };

  if (v.titleFr.length < 3) errors.titleFr = 'Le titre en français est obligatoire (3 caractères minimum).';
  for (const k of ['titleFr', 'titleAr', 'titleEn'] as const) {
    if (v[k].length > LIMITS.title) errors[k] = `${LIMITS.title} caractères maximum.`;
  }
  for (const k of ['summaryFr', 'summaryAr', 'summaryEn'] as const) {
    if (v[k].length > LIMITS.summary) errors[k] = `${LIMITS.summary} caractères maximum.`;
  }
  if (!v.city) errors.city = 'La ville est obligatoire.';
  for (const k of ['city', 'cityAr', 'cityEn'] as const) {
    if (v[k].length > LIMITS.city) errors[k] = `${LIMITS.city} caractères maximum.`;
  }
  if (v.clientName && v.clientName.length > LIMITS.client) errors.clientName = `${LIMITS.client} caractères maximum.`;

  if (v.slug && !SLUG_RE.test(v.slug)) {
    errors.slug = 'Lettres minuscules sans accents, chiffres et tirets uniquement (2 à 100 caractères).';
  }

  const year = toInt(r['year']);
  const maxYear = now.getUTCFullYear() + 1;
  if (year !== null && (Number.isNaN(year) || year < MIN_YEAR || year > maxYear)) {
    errors.year = `Année entre ${MIN_YEAR} et ${maxYear}.`;
  } else {
    v.year = year;
  }
  const month = toInt(r['month']);
  if (month !== null && (Number.isNaN(month) || month < 1 || month > 12)) {
    errors.month = 'Mois invalide.';
  } else if (month !== null && v.year === null && !errors.year) {
    errors.month = 'Indiquez aussi l’année.';
  } else {
    v.month = month;
  }

  const serviceId = toInt(r['serviceId']);
  if (serviceId !== null && (Number.isNaN(serviceId) || serviceId < 1)) errors.serviceId = 'Service invalide.';
  else v.serviceId = serviceId;

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value: v };
}

/** 'YYYY', 'YYYY-MM' or null, as stored in projects.project_date. */
export function toProjectDate(year: number | null, month: number | null): string | null {
  if (year === null) return null;
  return month === null ? String(year) : `${year}-${String(month).padStart(2, '0')}`;
}

export function fromProjectDate(date: string | null): { year: number | null; month: number | null } {
  const m = date ? /^(\d{4})(?:-(\d{2}))?/.exec(date) : null;
  return m ? { year: Number(m[1]), month: m[2] ? Number(m[2]) : null } : { year: null, month: null };
}

/** Slug proposed for a new project: French title plus city. */
export function suggestSlug(titleFr: string, city: string): string {
  const base = slugify(titleFr, 70);
  const c = slugify(city, 25);
  const s = c && !base.endsWith(c) ? `${base}-${c}` : base;
  return s.length >= 2 ? s : 'projet';
}

// ---------------------------------------------------------------------------
// Image upload limits (browser and server)
// ---------------------------------------------------------------------------
export const UPLOAD = {
  /** Formats the admin may pick (converted to WebP, or JPEG on old Safari). */
  acceptedInput: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
  /** Original photo picked on the phone/computer, before compression. */
  maxInputBytes: 25 * 1024 * 1024,
  /** Compressed files received by the server. */
  maxFullBytes: 2 * 1024 * 1024,
  maxCardBytes: 1024 * 1024,
  fullLongSide: 1600,
  /** Card copy: width ≤ 800 px (cards are 4:3 crops, so a portrait photo needs its width, not its height). */
  cardWidth: 800,
  /** Smallest acceptable photo (long side, px). */
  minLongSide: 400,
  maxImagesPerProject: 30,
} as const;
