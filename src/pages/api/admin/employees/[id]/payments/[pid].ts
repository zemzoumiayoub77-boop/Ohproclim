/** DELETE /api/admin/employees/:id/payments/:pid   remove an advance or a pay entered by mistake */
import type { APIRoute } from 'astro';
import { handle, idParam, json } from '@/lib/server/api';
import { deletePayment } from '@/lib/server/employees';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const DELETE: APIRoute = (ctx) =>
  handle('delete employee payment', async () => {
    await deletePayment(getDb(), idParam(ctx, 'id'), idParam(ctx, 'pid'));
    return json({ ok: true });
  });
