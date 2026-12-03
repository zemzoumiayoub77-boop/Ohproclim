/**
 * GET /sitemap.xml: every public page in the three languages, built from D1
 * so a newly published project or service is listed at once.
 */
import type { APIRoute } from 'astro';
import { sitemapXml } from '@/lib/seo';
import { getDb, getEnv } from '@/lib/server/env';
import { sitemapEntries } from '@/lib/server/sitemap';

export const prerender = false;

export const GET: APIRoute = async () => {
  try {
    const xml = sitemapXml(String(getEnv().PUBLIC_SITE_URL), await sitemapEntries(getDb()));
    return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
  } catch (err) {
    console.error('[sitemap] D1 unavailable', err);
    return new Response('Sitemap temporarily unavailable', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '3600', 'cache-control': 'no-store' } });
  }
};
