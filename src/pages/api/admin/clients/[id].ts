/**
 * PUT    /api/admin/clients/:id   edit a client card
 * DELETE /api/admin/clients/:id   delete the card (its invoices are kept)
 */
import type { APIRoute } from 'astro';
import { parseClientInput } from '@/lib/invoices/client';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { deleteClient, updateClient } from '@/lib/server/clients';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const PUT: APIRoute = (ctx) =>
  handle('update client', async () => {
    const parsed = parseClientInput(await readJson(ctx.request));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ client: await updateClient(getDb(), idParam(ctx, 'id'), parsed.value) });
  });

export const DELETE: APIRoute = (ctx) =>
  handle('delete client', async () => {
    await deleteClient(getDb(), idParam(ctx, 'id'));
    return json({ ok: true });
  });
