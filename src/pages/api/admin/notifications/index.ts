/**
 * Notification centre (admin only).
 *  GET    ?unread=1&limit=50  list + number of unread
 *  DELETE { olderThanDays }    deletes READ notifications older than N days
 */
import type { APIRoute } from 'astro';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { clearRead, listNotifications } from '@/lib/server/notifications';

export const prerender = false;

export const GET: APIRoute = ({ url }) =>
  handle('list notifications', async () => {
    const limit = Number(url.searchParams.get('limit') ?? '50');
    return json(await listNotifications(getDb(), { unreadOnly: url.searchParams.get('unread') === '1', limit: Number.isFinite(limit) ? limit : 50 }));
  });

export const DELETE: APIRoute = ({ request }) =>
  handle('clear notifications', async () => {
    const raw = (await readJson(request, 1024)) as { olderThanDays?: unknown } | null;
    const days = typeof raw?.olderThanDays === 'number' ? raw.olderThanDays : 30;
    return json({ ok: true, deleted: await clearRead(getDb(), days) });
  });
