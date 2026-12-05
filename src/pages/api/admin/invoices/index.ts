/**
 * GET  /api/admin/invoices   list (newest number first)
 * POST /api/admin/invoices   create an invoice (the server gives the number and computes the totals)
 * Protected by src/middleware.ts (Cloudflare Access + same-origin check).
 */
import type { APIRoute } from 'astro';
import { INVOICE_JSON_MAX, parseInvoiceInput } from '@/lib/invoices/invoice';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { createInvoice, listInvoices } from '@/lib/server/invoices';

export const prerender = false;

export const GET: APIRoute = () => handle('list invoices', async () => json({ invoices: await listInvoices(getDb()) }));

export const POST: APIRoute = ({ request }) =>
  handle('create invoice', async () => {
    const parsed = parseInvoiceInput(await readJson(request, INVOICE_JSON_MAX));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ invoice: await createInvoice(getDb(), parsed.value) }, 201);
  });
