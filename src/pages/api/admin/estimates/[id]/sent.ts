/**
 * POST /api/admin/estimates/:id/sent   « Envoyer sur WhatsApp » pressed on the
 * printable devis: its website request (if any) becomes « Terminée ».
 * → { requestDone: boolean }
 */
import type { APIRoute } from 'astro';
import { handle, idParam, json } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { markEstimateSent } from '@/lib/server/invoices';

export const prerender = false;

export const POST: APIRoute = (ctx) => handle('estimate sent', async () => json(await markEstimateSent(getDb(), idParam(ctx, 'id'))));
