/**
 * PUT    /api/admin/services/:id   update texts and icon (the web address never changes)
 * PATCH  /api/admin/services/:id   { "status": "draft"|"published" } or { "move": -1|1 }
 * DELETE /api/admin/services/:id   delete (linked projects and quotes are kept)
 */
import type { APIRoute } from 'astro';
import { parseServiceInput, SERVICE_JSON_MAX } from '@/lib/admin/content-input';
import { AdminError } from '@/lib/server/admin-projects';
import { deleteService, getAdminService, moveService, setServiceStatus, updateService } from '@/lib/server/admin-content';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const PUT: APIRoute = (ctx) =>
  handle('update service', async () => {
    const id = idParam(ctx, 'id');
    const parsed = parseServiceInput(await readJson(ctx.request, SERVICE_JSON_MAX));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ service: await updateService(getDb(), id, parsed.value) });
  });

export const PATCH: APIRoute = (ctx) =>
  handle('patch service', async () => {
    const id = idParam(ctx, 'id');
    const body = ((await readJson(ctx.request)) ?? {}) as { status?: unknown; move?: unknown };
    const db = getDb();
    if (body.move === -1 || body.move === 1) {
      await moveService(db, id, body.move);
      return json({ service: await getAdminService(db, id) });
    }
    if (body.status !== undefined) return json({ service: await setServiceStatus(db, id, body.status) });
    throw new AdminError(400, 'Données invalides.');
  });

export const DELETE: APIRoute = (ctx) =>
  handle('delete service', async () => {
    await deleteService(getDb(), idParam(ctx, 'id'));
    return json({ ok: true });
  });
