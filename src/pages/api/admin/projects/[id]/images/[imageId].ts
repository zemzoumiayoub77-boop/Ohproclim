/**
 * PATCH  /api/admin/projects/:id/images/:imageId   { "action": "cover" | "up" | "down" }
 * DELETE /api/admin/projects/:id/images/:imageId   delete the photo (D1 + R2)
 */
import type { APIRoute } from 'astro';
import { AdminError, deleteProjectImage, moveImage, setCoverImage } from '@/lib/server/admin-projects';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { getBuckets, getDb } from '@/lib/server/env';
import { removeImages } from '@/lib/server/media-store';

export const prerender = false;

export const PATCH: APIRoute = (ctx) =>
  handle('update image', async () => {
    const id = idParam(ctx, 'id');
    const imageId = idParam(ctx, 'imageId');
    const action = ((await readJson(ctx.request)) as { action?: unknown } | null)?.action;
    const db = getDb();
    if (action === 'cover') await setCoverImage(db, id, imageId);
    else if (action === 'up' || action === 'down') await moveImage(db, id, imageId, action === 'up' ? -1 : 1);
    else throw new AdminError(400, 'Action invalide.');
    return json({ ok: true });
  });

export const DELETE: APIRoute = (ctx) =>
  handle('delete image', async () => {
    const { keys, coverImageId } = await deleteProjectImage(getDb(), idParam(ctx, 'id'), idParam(ctx, 'imageId'));
    try {
      await removeImages(getBuckets(), keys);
    } catch (err) {
      console.error('[admin-api] R2 delete failed for', keys, err);
    }
    return json({ ok: true, coverImageId });
  });
