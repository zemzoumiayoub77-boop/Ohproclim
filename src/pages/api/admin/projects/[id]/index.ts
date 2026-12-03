/**
 * GET    /api/admin/projects/:id   one project with its photos
 * PUT    /api/admin/projects/:id   update the texts and details
 * DELETE /api/admin/projects/:id   delete the project and its photos (D1 + R2)
 */
import type { APIRoute } from 'astro';
import { parseProjectInput } from '@/lib/admin/project-input';
import { AdminError, deleteProject, getAdminProject, updateProject } from '@/lib/server/admin-projects';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { getBuckets, getDb } from '@/lib/server/env';
import { removeImages } from '@/lib/server/media-store';

export const prerender = false;

export const GET: APIRoute = (ctx) => handle('get project', async () => json({ project: await getAdminProject(getDb(), idParam(ctx, 'id')) }));

export const PUT: APIRoute = (ctx) =>
  handle('update project', async () => {
    const id = idParam(ctx, 'id');
    const parsed = parseProjectInput(await readJson(ctx.request));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    const { slug } = await updateProject(getDb(), id, parsed.value);
    return json({ id, slug });
  });

export const DELETE: APIRoute = (ctx) =>
  handle('delete project', async () => {
    const keys = await deleteProject(getDb(), idParam(ctx, 'id'));
    // The database is the source of truth: the project is already gone from
    // the site. A failed R2 delete only leaves unused files, logged for cleanup.
    if (keys.length) {
      try {
        await removeImages(getBuckets(), keys);
      } catch (err) {
        console.error('[admin-api] R2 delete failed for', keys, err);
      }
    }
    return json({ ok: true });
  });
