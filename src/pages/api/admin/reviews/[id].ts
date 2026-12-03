/**
 * PATCH  /api/admin/reviews/:id   { "status": "published" | "hidden" }
 * DELETE /api/admin/reviews/:id
 * Protected by src/middleware.ts (Cloudflare Access + same-origin check).
 */
import type { APIRoute } from 'astro';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { deleteReview, setReviewStatus } from '@/lib/server/reviews';

export const prerender = false;

export const PATCH: APIRoute = (ctx) =>
  handle('set review status', async () => {
    const id = idParam(ctx, 'id');
    const status = ((await readJson(ctx.request)) as { status?: unknown } | null)?.status;
    if (status !== 'published' && status !== 'hidden') throw new AdminError(400, 'Statut invalide.');
    await setReviewStatus(getDb(), id, status);
    return json({ id, status });
  });

export const DELETE: APIRoute = (ctx) =>
  handle('delete review', async () => {
    await deleteReview(getDb(), idParam(ctx, 'id'));
    return json({ ok: true });
  });
