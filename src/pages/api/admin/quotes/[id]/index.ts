/**
 * PATCH  /api/admin/quotes/:id   { "status"?: "new"|"contacted"|"done"|"archived", "adminNote"?: string }
 * DELETE /api/admin/quotes/:id   delete the request and its private photo
 */
import type { APIRoute } from 'astro';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { getDb, getEnv } from '@/lib/server/env';
import { deleteQuote, updateQuote } from '@/lib/server/quotes';

export const prerender = false;

export const PATCH: APIRoute = (ctx) =>
  handle('update quote', async () => {
    const body = ((await readJson(ctx.request)) ?? {}) as { status?: unknown; adminNote?: unknown };
    return json({ quote: await updateQuote(getDb(), idParam(ctx, 'id'), { status: body.status, adminNote: body.adminNote }) });
  });

export const DELETE: APIRoute = (ctx) =>
  handle('delete quote', async () => {
    const key = await deleteQuote(getDb(), idParam(ctx, 'id'));
    if (key) {
      try {
        await getEnv().PRIVATE.delete(key);
      } catch (err) {
        console.error('[admin-api] private R2 delete failed for', key, err);
      }
    }
    return json({ ok: true });
  });
