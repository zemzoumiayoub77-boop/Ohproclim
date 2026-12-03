/**
 * GET /api/admin/media/projects/<slug>/<name>.webp
 * Project photo for the admin screens, read from the PRIVATE bucket (master
 * copy, drafts included). Protected by the admin middleware (Cloudflare
 * Access) and never cached. Only project photo keys are accepted: quote
 * photos have their own route, tied to their request.
 */
import type { APIRoute } from 'astro';
import { isPublicMediaKey } from '@/lib/media';
import { AdminError } from '@/lib/server/admin-projects';
import { handle } from '@/lib/server/api';
import { getEnv } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = ({ params }) =>
  handle('admin media', async () => {
    const key = params.key ?? '';
    if (!isPublicMediaKey(key)) throw new AdminError(404, 'Photo introuvable.');
    const env = getEnv();
    // Fallback to the public copy for photos stored before Phase 10 that the
    // storage repair has not copied yet.
    const object = (await env.PRIVATE.get(key)) ?? (await env.MEDIA.get(key));
    if (!object) throw new AdminError(404, 'Photo introuvable.');
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('cache-control', 'private, no-store');
    headers.set('x-content-type-options', 'nosniff');
    return new Response(object.body, { headers });
  });
