/**
 * GET  /api/admin/employees?month=YYYY-MM   everyone, with that month's days and pay
 * POST /api/admin/employees                 add an employee
 * Protected by src/middleware.ts (Cloudflare Access + same-origin check).
 */
import type { APIRoute } from 'astro';
import { parseEmployeeInput, todayMorocco } from '@/lib/employees/employee';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { createEmployee, listEmployees } from '@/lib/server/employees';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = ({ url }) =>
  handle('list employees', async () => json({ employees: await listEmployees(getDb(), url.searchParams.get('month') ?? todayMorocco().slice(0, 7)) }));

export const POST: APIRoute = ({ request }) =>
  handle('create employee', async () => {
    const parsed = parseEmployeeInput(await readJson(request));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    return json({ employee: await createEmployee(getDb(), parsed.value) }, 201);
  });
