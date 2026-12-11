/**
 * GET    /api/admin/estimates/:id
 * PUT    /api/admin/estimates/:id   save the devis (same number; date within the same year)
 * PATCH  /api/admin/estimates/:id   { "status": "pending"|"accepted"|"refused" }
 * DELETE /api/admin/estimates/:id   any devis (its invoice, if any, is kept)
 */
import type { APIRoute } from 'astro';
import { INVOICE_JSON_MAX, parseInvoiceInput } from '@/lib/invoices/invoice';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { deleteDoc, getDoc, setDocStatus, updateDoc } from '@/lib/server/invoices';

export const prerender = false;

export const GET: APIRoute = (ctx) =>
  handle('get estimate', async () => {
    const doc = await getDoc(getDb(), 'estimate', idParam(ctx, 'id'));
    if (!doc) throw new AdminError(404, 'Devis introuvable.');
    return json({ estimate: doc });
  });

export const PUT: APIRoute = (ctx) =>
  handle('update estimate', async () => {
    const id = idParam(ctx, 'id');
    const parsed = parseInvoiceInput(await readJson(ctx.request, INVOICE_JSON_MAX));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ estimate: await updateDoc(getDb(), 'estimate', id, parsed.value) });
  });

export const PATCH: APIRoute = (ctx) =>
  handle('estimate status', async () => {
    const id = idParam(ctx, 'id');
    const body = ((await readJson(ctx.request)) ?? {}) as { status?: unknown };
    return json({ estimate: await setDocStatus(getDb(), 'estimate', id, body.status) });
  });

export const DELETE: APIRoute = (ctx) =>
  handle('delete estimate', async () => {
    await deleteDoc(getDb(), 'estimate', idParam(ctx, 'id'));
    return json({ ok: true });
  });
