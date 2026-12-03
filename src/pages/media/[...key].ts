/**
 * Local-development / fallback media server: streams public project photos
 * from the MEDIA R2 binding. Active only when MEDIA_BASE_URL is "/media"
 * (set in .dev.vars). In production photos are served directly by the R2
 * custom domain (media.ohproclim.com) and this route answers 404, so it costs
 * no Worker requests.
 */
import type { APIRoute } from 'astro';
import { getEnv } from '@/lib/server/env';
import { isPublicMediaKey } from '@/lib/media';

export const prerender = false;

export const GET: APIRoute = async ({ params, request }) => {
  const env = getEnv();
  const key = params.key ?? '';
  // MEDIA_BASE_URL is typed from wrangler.jsonc; .dev.vars overrides it locally.
  if (String(env.MEDIA_BASE_URL) !== '/media' || !isPublicMediaKey(key)) {
    return new Response('Not found', { status: 404 });
  }
  const object = await env.MEDIA.get(key, { onlyIf: request.headers });
  if (!object) return new Response('Not found', { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('cache-control', 'public, max-age=86400');
  headers.set('x-content-type-options', 'nosniff');
  if (!('body' in object) || !object.body) return new Response(null, { status: 304, headers });
  return new Response(object.body, { headers });
};
