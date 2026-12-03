/**
 * GET  /api/admin/services   every service (drafts included)
 * POST /api/admin/services   create a draft service
 * Protected by src/middleware.ts (Cloudflare Access + same-origin check).
 */
import type { APIRoute } from 'astro';
import { parseServiceInput, SERVICE_JSON_MAX } from '@/lib/admin/content-input';
import { AdminError } from '@/lib/server/admin-projects';
import { createService, listAdminServices } from '@/lib/server/admin-content';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = () => handle('list services', async () => json({ services: await listAdminServices(getDb()) }));

export const POST: APIRoute = ({ request }) =>
  handle('create service', async () => {
    const parsed = parseServiceInput(await readJson(request, SERVICE_JSON_MAX));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ service: await createService(getDb(), parsed.value) }, 201);
  });
