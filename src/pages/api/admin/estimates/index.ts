/**
 * GET  /api/admin/estimates   devis list (newest number first)
 * POST /api/admin/estimates   create a devis (the server gives the number D-<year>-NNN and computes the totals)
 * Protected by src/middleware.ts (Cloudflare Access + same-origin check).
 */
import type { APIRoute } from 'astro';
import { INVOICE_JSON_MAX, parseInvoiceInput } from '@/lib/invoices/invoice';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { createDoc, listDocs } from '@/lib/server/invoices';

export const prerender = false;

export const GET: APIRoute = () => handle('list estimates', async () => json({ estimates: await listDocs(getDb(), 'estimate') }));

export const POST: APIRoute = ({ request }) =>
  handle('create estimate', async () => {
    const parsed = parseInvoiceInput(await readJson(request, INVOICE_JSON_MAX));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ estimate: await createDoc(getDb(), 'estimate', { ...parsed.value, estimateId: null }) }, 201);
  });
