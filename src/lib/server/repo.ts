/**
 * Read-only queries for the public pages (D1). Only published projects are
 * read, on every request: a project published in /admin appears at once.
 * Admin writes live in admin-projects.ts.
 */
import type { Locale } from '@/i18n/config';
import { getDb, getEnv } from '@/lib/server/env';
import { mediaUrl, remoteImage, type RemoteImage } from '@/lib/media';

type Localized<K extends string> = { [P in `${K}_${Locale}`]: string };

interface ProjectRow extends Localized<'title'>, Localized<'summary'> {
  id: number;
  slug: string;
  city: string;
  city_ar: string;
  city_en: string;
  project_date: string | null;
  client_name: string | null;
  cover_image_id: number | null;
  service_slug: string | null;
  cover_key: string | null;
  cover_width: number | null;
  cover_height: number | null;
  cover_alt_fr: string | null;
  cover_alt_ar: string | null;
  cover_alt_en: string | null;
}

interface ImageRow extends Localized<'alt'> {
  id: number;
  r2_key: string;
  width: number;
  height: number;
}

export interface ProjectSummary {
  slug: string;
  title: string;
  summary: string;
  city: string;
  year: string | null;
  serviceSlug: string | null;
  /** Shown only when the admin filled it in (client's agreement required). */
  clientName: string | null;
  cover: (RemoteImage & { alt: string }) | null;
}

export interface ProjectDetail extends ProjectSummary {
  images: (RemoteImage & { alt: string; full: string })[];
}

export interface Review {
  id: number;
  name: string;
  city: string | null;
  rating: number;
  body: string;
  createdAt: string;
}

/** Localized column with French fallback (AR/EN may still be empty). */
function pick(row: object, field: string, locale: Locale): string {
  const r = row as Record<string, unknown>;
  const v = r[`${field}_${locale}`];
  if (typeof v === 'string' && v.trim()) return v;
  const fr = r[`${field}_fr`];
  return typeof fr === 'string' ? fr : '';
}

const PROJECT_SELECT = `
  SELECT p.id, p.slug, p.city, p.city_ar, p.city_en, p.project_date, p.client_name, p.cover_image_id,
         p.title_fr, p.title_ar, p.title_en, p.summary_fr, p.summary_ar, p.summary_en,
         s.slug AS service_slug,
         i.r2_key AS cover_key, i.width AS cover_width, i.height AS cover_height,
         i.alt_fr AS cover_alt_fr, i.alt_ar AS cover_alt_ar, i.alt_en AS cover_alt_en
    FROM projects p
    LEFT JOIN services s ON s.id = p.service_id
    LEFT JOIN project_images i ON i.id = p.cover_image_id
   WHERE p.status = 'published'`;

function toSummary(row: ProjectRow, locale: Locale, base: string): ProjectSummary {
  const title = pick(row, 'title', locale);
  return {
    slug: row.slug,
    title,
    summary: pick(row, 'summary', locale),
    city: (locale === 'ar' ? row.city_ar : locale === 'en' ? row.city_en : '') || row.city,
    year: row.project_date ? row.project_date.slice(0, 4) : null,
    serviceSlug: row.service_slug,
    clientName: row.client_name,
    cover:
      row.cover_key && row.cover_width && row.cover_height
        ? { ...remoteImage(base, row.cover_key, row.cover_width, row.cover_height), alt: pick(row, 'cover_alt', locale) || title }
        : null,
  };
}

export async function listProjects(locale: Locale, limit = 60): Promise<ProjectSummary[]> {
  const base = getEnv().MEDIA_BASE_URL;
  const { results } = await getDb()
    .prepare(`${PROJECT_SELECT} ORDER BY p.sort_order ASC, p.project_date DESC, p.id DESC LIMIT ?1`)
    .bind(limit)
    .all<ProjectRow>();
  return results.map((r) => toSummary(r, locale, base));
}

export async function getProject(locale: Locale, slug: string): Promise<ProjectDetail | null> {
  const db = getDb();
  const base = getEnv().MEDIA_BASE_URL;
  const row = await db.prepare(`${PROJECT_SELECT} AND p.slug = ?1`).bind(slug).first<ProjectRow>();
  if (!row) return null;
  const { results } = await db
    .prepare('SELECT id, r2_key, width, height, alt_fr, alt_ar, alt_en FROM project_images WHERE project_id = ?1 ORDER BY id = ?2 DESC, sort_order ASC, id ASC')
    .bind(row.id, row.cover_image_id)
    .all<ImageRow>();
  const summary = toSummary(row, locale, base);
  return {
    ...summary,
    images: results.map((img) => ({
      ...remoteImage(base, img.r2_key, img.width, img.height),
      full: mediaUrl(base, img.r2_key),
      alt: pick(img, 'alt', locale) || summary.title,
    })),
  };
}

export async function listReviews(limit = 50): Promise<Review[]> {
  const { results } = await getDb()
    .prepare(`SELECT id, name, city, rating, body, created_at FROM testimonials WHERE status = 'published' ORDER BY created_at DESC, id DESC LIMIT ?1`)
    .bind(limit)
    .all<{ id: number; name: string; city: string | null; rating: number; body: string; created_at: string }>();
  return results.map((r) => ({ id: r.id, name: r.name, city: r.city, rating: r.rating, body: r.body, createdAt: r.created_at }));
}

export async function reviewStats(): Promise<{ count: number; average: number | null }> {
  const row = await getDb()
    .prepare(`SELECT COUNT(*) AS n, AVG(rating) AS avg FROM testimonials WHERE status = 'published'`)
    .first<{ n: number; avg: number | null }>();
  return { count: row?.n ?? 0, average: row?.avg ?? null };
}

/**
 * Runs a read and logs (instead of throwing) when D1 is unavailable, so a
 * database incident degrades a section instead of breaking the whole page.
 */
export async function safely<T>(label: string, fallback: T, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    console.error(`[repo] ${label} failed`, err);
    return fallback;
  }
}
