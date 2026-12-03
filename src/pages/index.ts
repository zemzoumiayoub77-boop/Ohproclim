/**
 * "/" → the visitor's language (/fr/, /ar/ or /en/), French by default.
 * 302 (not 301) because the target depends on the browser language.
 */
import type { APIRoute } from 'astro';
import { negotiateLocale } from '@/lib/negotiate';

export const prerender = false;

export const GET: APIRoute = ({ request }) => {
  const locale = negotiateLocale(request.headers.get('accept-language'));
  return new Response(null, {
    status: 302,
    headers: { location: `/${locale}/`, vary: 'Accept-Language', 'cache-control': 'private, max-age=0' },
  });
};
