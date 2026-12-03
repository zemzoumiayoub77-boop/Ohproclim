/**
 * GET  /api/admin/faqs   every question (hidden ones included)
 * POST /api/admin/faqs   add a question (published at the end of the list)
 * Protected by src/middleware.ts (Cloudflare Access + same-origin check).
 */
import type { APIRoute } from 'astro';
import { parseFaqInput, FAQ_JSON_MAX } from '@/lib/admin/content-input';
import { AdminError } from '@/lib/server/admin-projects';
import { createFaq, listAdminFaqs } from '@/lib/server/admin-content';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = () => handle('list faqs', async () => json({ faqs: await listAdminFaqs(getDb()) }));

export const POST: APIRoute = ({ request }) =>
  handle('create faq', async () => {
    const parsed = parseFaqInput(await readJson(request, FAQ_JSON_MAX));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ faq: await createFaq(getDb(), parsed.value) }, 201);
  });
