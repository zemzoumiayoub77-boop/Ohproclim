/**
 * GET  /api/admin/employees?month=YYYY-MM   everyone, with that month's days and pay
 * POST /api/admin/employees                 add an employee (+ startDate: date of entry, today by default)
 * Protected by src/middleware.ts (Cloudflare Access + same-origin check).
 */
import type { APIRoute } from 'astro';
import { parseEmployeeInput, parseStartDate, todayMorocco } from '@/lib/employees/employee';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { createEmployee, listEmployees } from '@/lib/server/employees';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = ({ url }) =>
  handle('list employees', async () => json({ employees: await listEmployees(getDb(), url.searchParams.get('month') ?? todayMorocco().slice(0, 7)) }));

export const POST: APIRoute = ({ request }) =>
  handle('create employee', async () => {
    const body = await readJson(request);
    const parsed = parseEmployeeInput(body);
    const start = parseStartDate((body as { startDate?: unknown } | null)?.startDate, todayMorocco());
    if (!parsed.ok || !start.ok) throw new AdminError(400, 'Certains champs sont à corriger.', { ...(parsed.ok ? {} : parsed.errors), ...(start.ok ? {} : start.errors) });
    return json({ employee: await createEmployee(getDb(), parsed.value, start.value) }, 201);
  });
