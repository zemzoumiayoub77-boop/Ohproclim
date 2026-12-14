/**
 * GET /api/admin/employees/days?day=YYYY-MM-DD   the day's attendance
 * PUT /api/admin/employees/days                  { day, entries: [{ employeeId, status: "full"|"half"|"absent"|null, note }] }
 */
import type { APIRoute } from 'astro';
import { parseDaysInput, todayMorocco } from '@/lib/employees/employee';
import { isValidDate } from '@/lib/invoices/invoice';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { dayBoard, setDays } from '@/lib/server/employees';
import { getDb } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = ({ url }) =>
  handle('employee day', async () => {
    const day = url.searchParams.get('day') ?? todayMorocco();
    if (!isValidDate(day)) throw new AdminError(400, 'Date non valide.');
    return json({ day, board: await dayBoard(getDb(), day) });
  });

export const PUT: APIRoute = ({ request }) =>
  handle('save employee days', async () => {
    const parsed = parseDaysInput(await readJson(request));
    if (!parsed.ok) throw new AdminError(400, 'Certains champs sont à corriger.', parsed.errors);
    const db = getDb();
    await setDays(db, parsed.value.day, parsed.value.entries);
    return json({ day: parsed.value.day, board: await dayBoard(db, parsed.value.day) });
  });
