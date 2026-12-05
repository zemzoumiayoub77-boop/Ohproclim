/**
 * GET    /api/admin/invoices/:id
 * PUT    /api/admin/invoices/:id   save the invoice (same number; date within the same year)
 * PATCH  /api/admin/invoices/:id   { "status": "unpaid"|"paid"|"cancelled" }
 * DELETE /api/admin/invoices/:id   only the last invoice of its year
 */
import type { APIRoute } from 'astro';
import { INVOICE_JSON_MAX, parseInvoiceInput } from '@/lib/invoices/invoice';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { deleteInvoice, getInvoice, setInvoiceStatus, updateInvoice } from '@/lib/server/invoices';

export const prerender = false;

export const GET: APIRoute = (ctx) =>
  handle('get invoice', async () => {
    const inv = await getInvoice(getDb(), idParam(ctx, 'id'));
    if (!inv) throw new AdminError(404, 'Facture introuvable.');
    return json({ invoice: inv });
  });

export const PUT: APIRoute = (ctx) =>
  handle('update invoice', async () => {
    const id = idParam(ctx, 'id');
    const parsed = parseInvoiceInput(await readJson(ctx.request, INVOICE_JSON_MAX));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ invoice: await updateInvoice(getDb(), id, parsed.value) });
  });

export const PATCH: APIRoute = (ctx) =>
  handle('invoice status', async () => {
    const id = idParam(ctx, 'id');
    const body = ((await readJson(ctx.request)) ?? {}) as { status?: unknown };
    return json({ invoice: await setInvoiceStatus(getDb(), id, body.status) });
  });

export const DELETE: APIRoute = (ctx) =>
  handle('delete invoice', async () => {
    await deleteInvoice(getDb(), idParam(ctx, 'id'));
    return json({ ok: true });
  });
