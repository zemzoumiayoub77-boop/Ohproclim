/**
 * GET    /api/admin/employees/:id?month=YYYY-MM   the person's month (days, payments, totals)
 * PUT    /api/admin/employees/:id                 save the card (a new daily pay applies to new days only)
 * DELETE /api/admin/employees/:id                 delete the card with its days and payments
 */
import type { APIRoute } from 'astro';
import { parseEmployeeInput, todayMorocco } from '@/lib/employees/employee';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, idParam, json, readJson } from '@/lib/server/api';
import { deleteEmployee, employeeMonth, updateEmployee } from '@/lib/server/employees';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = (ctx) =>
  handle('get employee', async () => json(await employeeMonth(getDb(), idParam(ctx, 'id'), ctx.url.searchParams.get('month') ?? todayMorocco().slice(0, 7))));

export const PUT: APIRoute = (ctx) =>
  handle('update employee', async () => {
    const id = idParam(ctx, 'id');
    const parsed = parseEmployeeInput(await readJson(ctx.request));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ employee: await updateEmployee(getDb(), id, parsed.value) });
  });

export const DELETE: APIRoute = (ctx) =>
  handle('delete employee', async () => {
    await deleteEmployee(getDb(), idParam(ctx, 'id'));
    return json({ ok: true });
  });
