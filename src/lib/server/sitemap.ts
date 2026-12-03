/**
 * Pages listed in /sitemap.xml: the fixed pages in the three languages, then
 * every PUBLISHED service and project (drafts are never listed).
 */
import { ROUTES, routeAlternates, type RouteKey } from '@/i18n/config';
import type { SitemapEntry } from '@/lib/seo';
import type { Db } from '@/lib/server/admin-projects';

/** Fixed pages, in the order they appear in the sitemap. */
export const SITEMAP_ROUTES = Object.keys(ROUTES) as RouteKey[];

export async function sitemapEntries(db: Db): Promise<SitemapEntry[]> {
  const [services, projects] = await Promise.all([
    db.prepare("SELECT slug, slug_en, updated_at FROM services WHERE status = 'published' ORDER BY sort_order ASC, id ASC").all<{ slug: string; slug_en: string | null; updated_at: string }>(),
    db
      .prepare(
        "SELECT p.slug, MAX(p.updated_at, COALESCE((SELECT MAX(i.updated_at) FROM project_images i WHERE i.project_id = p.id), '')) AS updated_at FROM projects p WHERE p.status = 'published' ORDER BY p.sort_order ASC, p.project_date DESC, p.id DESC",
      )
      .all<{ slug: string; updated_at: string }>(),
  ]);
  const latest = (rows: { updated_at: string }[]) => rows.reduce<string | null>((m, r) => (!m || r.updated_at > m ? r.updated_at : m), null);
  return [
    ...SITEMAP_ROUTES.map((route) => ({
      alternates: routeAlternates(route),
      lastmod: route === 'services' ? latest(services.results) : route === 'projects' ? latest(projects.results) : null,
    })),
    ...services.results.map((s) => ({ alternates: routeAlternates('services', (l) => [l === 'fr' ? s.slug : s.slug_en || s.slug]), lastmod: s.updated_at })),
    ...projects.results.map((p) => ({ alternates: routeAlternates('projects', () => [p.slug]), lastmod: p.updated_at })),
  ];
}
