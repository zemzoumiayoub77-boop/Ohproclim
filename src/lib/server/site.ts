/**
 * Content of the public site that the administrator edits: company
 * information, published services and FAQ. Read from D1 on each request
 * (once per request, shared by every component through `Astro.locals`).
 * If D1 is unreachable the built-in content is used, so the site stays up.
 */
import { LOCALES, type Locale } from '@/i18n/config';
import { COMPANY, type CompanyInfo } from '@/lib/company';
import { companyFromStored } from '@/lib/admin/company-input';
import { FAQ, type Faq } from '@/content/faq';
import { SERVICE_ICONS, SERVICES, serviceByDbSlug, type L, type Service, type ServiceIconName, type SystemKey } from '@/content/services';
import type { Db } from '@/lib/server/admin-projects';
import { getDb } from '@/lib/server/env';

export interface SiteService {
  /** D1 id (null for the built-in fallback). */
  id: number | null;
  /** services.slug (also the French URL slug). */
  dbSlug: string;
  slug: L<string>;
  icon: ServiceIconName;
  title: L<string>;
  summary: L<string>;
  intro: L<string[]>;
  included: L<string[]>;
  extra?: Service['extra'];
  systems: SystemKey[];
  whatsapp: L<string>;
}

export interface SiteData {
  company: CompanyInfo;
  services: SiteService[];
}

export interface ServiceRow {
  id: number;
  slug: string;
  slug_en: string | null;
  icon: string | null;
  title_fr: string;
  title_ar: string;
  title_en: string;
  summary_fr: string;
  summary_ar: string;
  summary_en: string;
  body_fr: string;
  body_ar: string;
  body_en: string;
  included_fr: string;
  included_ar: string;
  included_en: string;
}

export const SERVICE_COLUMNS =
  'id, slug, slug_en, icon, title_fr, title_ar, title_en, summary_fr, summary_ar, summary_en, body_fr, body_ar, body_en, included_fr, included_ar, included_en';

const GENERIC_WHATSAPP: Record<Locale, (title: string) => string> = {
  fr: (t) => `Bonjour O&H PRO CLIM, je souhaite un devis pour : ${t}.`,
  ar: (t) => `مرحبًا O&H PRO CLIM، أود الحصول على عرض سعر لـ: ${t}.`,
  en: (t) => `Hello O&H PRO CLIM, I would like a quote for: ${t}.`,
};

export const paragraphs = (text: string) => text.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
export const lines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);

/** Localized text with French fallback (AR/EN may still be empty). */
function localized<T>(get: (l: Locale) => T, empty: (v: T) => boolean): L<T> {
  const fr = get('fr');
  return Object.fromEntries(LOCALES.map((l) => [l, l === 'fr' || empty(get(l)) ? fr : get(l)])) as L<T>;
}

export function serviceFromRow(row: ServiceRow): SiteService {
  const builtIn = serviceByDbSlug(row.slug);
  const col = (field: 'title' | 'summary' | 'body' | 'included', l: Locale) => String(row[`${field}_${l}`] ?? '').trim();
  const title = localized((l) => col('title', l), (v) => !v);
  const altSlug = row.slug_en || row.slug;
  return {
    id: row.id,
    dbSlug: row.slug,
    slug: { fr: row.slug, ar: altSlug, en: altSlug },
    icon: (SERVICE_ICONS as readonly string[]).includes(row.icon ?? '') ? (row.icon as ServiceIconName) : 'wrench',
    title,
    summary: localized((l) => col('summary', l), (v) => !v),
    intro: localized((l) => paragraphs(col('body', l)), (v) => !v.length),
    included: localized((l) => lines(col('included', l)), (v) => !v.length),
    extra: builtIn?.extra,
    systems: builtIn?.systems ?? [],
    whatsapp: builtIn?.whatsapp ?? { fr: GENERIC_WHATSAPP.fr(title.fr), ar: GENERIC_WHATSAPP.ar(title.ar), en: GENERIC_WHATSAPP.en(title.en) },
  };
}

export function builtInSite(): SiteData {
  return { company: COMPANY, services: SERVICES.map(({ key: _key, ...s }) => ({ ...s, id: null })) };
}

export async function loadSite(db: Db): Promise<SiteData> {
  const [company, services] = await Promise.all([
    db.prepare("SELECT value FROM company_settings WHERE key = 'company'").first<{ value: string }>(),
    db.prepare(`SELECT ${SERVICE_COLUMNS} FROM services WHERE status = 'published' ORDER BY sort_order ASC, id ASC`).all<ServiceRow>(),
  ]);
  let stored: unknown = null;
  try {
    stored = company ? JSON.parse(company.value) : null;
  } catch {
    stored = null;
  }
  return { company: stored ? companyFromStored(stored) : COMPANY, services: services.results.map(serviceFromRow) };
}

/** Site data for this request (loaded once, shared by every component). */
export function getSite(locals: App.Locals): Promise<SiteData> {
  locals.site ??= loadSite(getDb()).catch((err) => {
    console.error('[site] D1 unavailable, using built-in content', err);
    return builtInSite();
  });
  return locals.site;
}

export function findService(site: SiteData, locale: Locale, slug: string): SiteService | undefined {
  return site.services.find((s) => s.slug[locale] === slug);
}

export function findServiceByDbSlug(site: SiteData, dbSlug: string | null | undefined): SiteService | undefined {
  return dbSlug ? site.services.find((s) => s.dbSlug === dbSlug) : undefined;
}

export async function listFaqs(db: Db, locale: Locale): Promise<Faq[]> {
  const { results } = await db
    .prepare("SELECT question_fr, question_ar, question_en, answer_fr, answer_ar, answer_en FROM faqs WHERE status = 'published' ORDER BY sort_order ASC, id ASC")
    .all<Record<string, string>>();
  return results.map((r) => ({
    q: (r[`question_${locale}`] ?? '').trim() || r['question_fr']!,
    a: (r[`answer_${locale}`] ?? '').trim() || r['answer_fr']!,
  }));
}

export async function getFaqs(locale: Locale): Promise<Faq[]> {
  try {
    return await listFaqs(getDb(), locale);
  } catch (err) {
    console.error('[site] FAQ unavailable, using built-in content', err);
    return FAQ[locale];
  }
}
