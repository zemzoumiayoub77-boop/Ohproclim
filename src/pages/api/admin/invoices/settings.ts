/**
 * GET /api/admin/invoices/settings   default VAT rate, payment terms, footer text
 * PUT /api/admin/invoices/settings   save them
 */
import type { APIRoute } from 'astro';
import { parseInvoiceSettings } from '@/lib/invoices/invoice';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { getInvoiceSettings, saveInvoiceSettings } from '@/lib/server/invoices';

export const prerender = false;

export const GET: APIRoute = () => handle('get invoice settings', async () => json({ settings: await getInvoiceSettings(getDb()) }));

export const PUT: APIRoute = ({ request }) =>
  handle('save invoice settings', async () => {
    const parsed = parseInvoiceSettings(await readJson(request, 128 * 1024));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ settings: await saveInvoiceSettings(getDb(), parsed.value) });
  });
