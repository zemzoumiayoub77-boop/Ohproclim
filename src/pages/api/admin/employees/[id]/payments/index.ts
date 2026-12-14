/** POST /api/admin/employees/:id/payments   { day, amount, kind: "advance"|"pay", note } */
import type { APIRoute } from 'astro';
import { parsePaymentInput } from '@/lib/employees/employee';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { addPayment } from '@/lib/server/employees';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const POST: APIRoute = (ctx) =>
  handle('add employee payment', async () => {
    const id = idParam(ctx, 'id');
    const parsed = parsePaymentInput(await readJson(ctx.request));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ payment: await addPayment(getDb(), id, parsed.value) }, 201);
  });
