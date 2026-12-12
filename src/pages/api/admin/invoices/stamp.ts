/**
 * GET    /api/admin/invoices/stamp   the company stamp (PNG), from the PRIVATE bucket
 * POST   /api/admin/invoices/stamp   multipart: stamp (PNG prepared by the admin page)
 * DELETE /api/admin/invoices/stamp   remove it (devis and factures then print an empty box)
 *
 * Only reachable through the admin middleware (Cloudflare Access); never cached.
 */
import type { APIRoute } from 'astro';
import { STAMP } from '@/lib/invoices/stamp';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json } from '@/lib/server/api';
import { getDb, getEnv } from '@/lib/server/env';
import { deleteStamp, getStamp, saveStamp, stampUrl } from '@/lib/server/stamp';

export const prerender = false;

export const GET: APIRoute = () =>
  handle('get stamp', async () => {
    const stamp = await getStamp(getDb());
    const object = stamp ? await getEnv().PRIVATE.get(stamp.key) : null;
    if (!object) throw new AdminError(404, 'Aucun cachet enregistré.');
    return new Response(object.body, {
      headers: { 'content-type': 'image/png', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-disposition': 'inline; filename="cachet.png"' },
    });
  });

export const POST: APIRoute = ({ request }) =>
  handle('save stamp', async () => {
    const declared = Number(request.headers.get('content-length') ?? '0');
    if (!declared || declared > STAMP.maxBytes + 64 * 1024) throw new AdminError(413, 'Image du cachet trop lourde.');
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new AdminError(400, 'Envoi invalide.');
    }
    const file = form.get('stamp');
    if (!(file instanceof File)) throw new AdminError(400, 'Image manquante.');
    const stamp = await saveStamp(getDb(), getEnv().PRIVATE, new Uint8Array(await file.arrayBuffer()));
    return json({ stamp: { ...stamp, url: stampUrl(stamp) } });
  });

export const DELETE: APIRoute = () =>
  handle('delete stamp', async () => {
    await deleteStamp(getDb(), getEnv().PRIVATE);
    return json({ ok: true });
  });
