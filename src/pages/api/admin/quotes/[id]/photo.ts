/**
 * GET /api/admin/quotes/:id/photo: the customer's photo, from the PRIVATE
 * bucket. Only reachable through the admin middleware (Cloudflare Access);
 * never cached by browsers or proxies.
 */
import type { APIRoute } from 'astro';
import { handle, idParam } from '@/lib/server/api';
import { AdminError } from '@/lib/server/admin-projects';
import { getDb, getEnv } from '@/lib/server/env';
import { quoteAttachment } from '@/lib/server/quotes';

export const prerender = false;

export const GET: APIRoute = (ctx) =>
  handle('quote photo', async () => {
    const key = await quoteAttachment(getDb(), idParam(ctx, 'id'));
    const object = key ? await getEnv().PRIVATE.get(key) : null;
    if (!object) throw new AdminError(404, 'Aucune photo pour cette demande.');
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('cache-control', 'private, no-store');
    headers.set('x-content-type-options', 'nosniff');
    headers.set('content-disposition', `inline; filename="devis-${ctx.params['id']}.${key!.split('.').pop()}"`);
    return new Response(object.body, { headers });
  });
