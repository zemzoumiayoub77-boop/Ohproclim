/**
 * GET /api/admin/company   current company information (stored, or the verified defaults)
 * PUT /api/admin/company   save it (validated: phones, e-mail, social links, ICE…)
 * Protected by src/middleware.ts (Cloudflare Access + same-origin check).
 */
import type { APIRoute } from 'astro';
import { parseCompanyInput } from '@/lib/admin/company-input';
import { AdminError } from '@/lib/server/admin-projects';
import { getCompanySettings, saveCompanySettings } from '@/lib/server/admin-content';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = () => handle('get company', async () => json(await getCompanySettings(getDb())));

export const PUT: APIRoute = ({ request }) =>
  handle('save company', async () => {
    const parsed = parseCompanyInput(await readJson(request));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json(await saveCompanySettings(getDb(), parsed.value));
  });
