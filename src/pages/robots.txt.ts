/**
 * GET /robots.txt: crawl rules. Only the real domain (PUBLIC_SITE_URL) may be
 * indexed; the admin and the APIs never are.
 */
import type { APIRoute } from 'astro';
import { robotsTxt } from '@/lib/seo';
import { getEnv } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = ({ url }) =>
  new Response(robotsTxt(url.host, String(getEnv().PUBLIC_SITE_URL)), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
  });
