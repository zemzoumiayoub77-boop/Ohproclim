/**
 * PUT    /api/admin/faqs/:id   update the question and answer
 * PATCH  /api/admin/faqs/:id   { "status": "draft"|"published" } or { "move": -1|1 }
 * DELETE /api/admin/faqs/:id
 */
import type { APIRoute } from 'astro';
import { parseFaqInput, FAQ_JSON_MAX } from '@/lib/admin/content-input';
import { AdminError } from '@/lib/server/admin-projects';
import { deleteFaq, listAdminFaqs, moveFaq, setFaqStatus, updateFaq } from '@/lib/server/admin-content';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const PUT: APIRoute = (ctx) =>
  handle('update faq', async () => {
    const id = idParam(ctx, 'id');
    const parsed = parseFaqInput(await readJson(ctx.request, FAQ_JSON_MAX));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ faq: await updateFaq(getDb(), id, parsed.value) });
  });

export const PATCH: APIRoute = (ctx) =>
  handle('patch faq', async () => {
    const id = idParam(ctx, 'id');
    const body = ((await readJson(ctx.request)) ?? {}) as { status?: unknown; move?: unknown };
    const db = getDb();
    if (body.move === -1 || body.move === 1) {
      await moveFaq(db, id, body.move);
      return json({ faqs: await listAdminFaqs(db) });
    }
    if (body.status !== undefined) return json({ faq: await setFaqStatus(db, id, body.status) });
    throw new AdminError(400, 'Données invalides.');
  });

export const DELETE: APIRoute = (ctx) =>
  handle('delete faq', async () => {
    await deleteFaq(getDb(), idParam(ctx, 'id'));
    return json({ ok: true });
  });
