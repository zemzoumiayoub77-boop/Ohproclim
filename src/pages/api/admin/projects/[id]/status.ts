/**
 * POST /api/admin/projects/:id/status   { "status": "published" | "draft" }
 * Publishing makes the project visible on the public site immediately (the
 * project pages read D1 on each request: no redeployment needed).
 */
import type { APIRoute } from 'astro';
import { AdminError, setProjectStatus } from '@/lib/server/admin-projects';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const POST: APIRoute = (ctx) =>
  handle('set project status', async () => {
    const id = idParam(ctx, 'id');
    const body = (await readJson(ctx.request)) as { status?: unknown } | null;
    const status = body?.status;
    if (status !== 'published' && status !== 'draft') throw new AdminError(400, 'Statut invalide.');
    await setProjectStatus(getDb(), id, status);
    return json({ id, status });
  });
