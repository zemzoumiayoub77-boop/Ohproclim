/**
 * POST /api/admin/projects/:id/status   { "status": "published" | "draft" }
 * Publishing makes the project visible on the public site immediately (the
 * project pages read D1 on each request: no redeployment needed).
 */
import type { APIRoute } from 'astro';
import { AdminError, projectImageKeys, setProjectStatus } from '@/lib/server/admin-projects';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { getBuckets, getDb } from '@/lib/server/env';
import { MissingPhotoError, publishImages, unpublishImages } from '@/lib/server/media-store';

export const prerender = false;

export const POST: APIRoute = (ctx) =>
  handle('set project status', async () => {
    const id = idParam(ctx, 'id');
    const body = (await readJson(ctx.request)) as { status?: unknown } | null;
    const status = body?.status;
    if (status !== 'published' && status !== 'draft') throw new AdminError(400, 'Statut invalide.');
    const buckets = getBuckets();
    try {
      // Photos are copied to the public bucket BEFORE the project goes live.
      await setProjectStatus(getDb(), id, status, (keys) => publishImages(buckets, keys));
    } catch (err) {
      if (err instanceof MissingPhotoError) {
        console.error('[admin-api] publish blocked, missing photos', err.keys);
        throw new AdminError(409, 'Une photo de ce projet est introuvable dans le stockage. Supprimez-la et ajoutez-la de nouveau, puis publiez.');
      }
      throw err;
    }
    if (status === 'draft') {
      // Already hidden from the site; now remove the public copies.
      try {
        await unpublishImages(buckets, await projectImageKeys(getDb(), id));
      } catch (err) {
        console.error('[admin-api] could not remove public photos of project', id, err);
      }
    }
    return json({ id, status });
  });
