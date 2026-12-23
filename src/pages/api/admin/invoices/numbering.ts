/**
 * GET /api/admin/invoices/numbering   this year's last invoice number and the next one
 * PUT /api/admin/invoices/numbering   { "next": 20 }: the next invoice of this year gets F-<year>-020
 *                                     (only higher than the last number used)
 */
import type { APIRoute } from 'astro';
import { todayMorocco } from '@/lib/employees/employee';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { getNumbering, setNumbering } from '@/lib/server/invoices';

export const prerender = false;

const thisYear = () => Number(todayMorocco().slice(0, 4));

export const GET: APIRoute = () => handle('get invoice numbering', async () => json({ numbering: await getNumbering(getDb(), thisYear()) }));

export const PUT: APIRoute = ({ request }) =>
  handle('save invoice numbering', async () => {
    const body = ((await readJson(request)) ?? {}) as { next?: unknown };
    return json({ numbering: await setNumbering(getDb(), thisYear(), body.next) });
  });
