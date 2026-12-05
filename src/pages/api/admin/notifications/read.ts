/** POST /api/admin/notifications/read (admin only): { ids: number[] } or { all: true }. */
import type { APIRoute } from 'astro';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { markRead, unreadCount } from '@/lib/server/notifications';

export const prerender = false;

export const POST: APIRoute = ({ request }) =>
  handle('mark read', async () => {
    const raw = (await readJson(request, 8192)) as { ids?: unknown; all?: unknown } | null;
    const db = getDb();
    let changed: number;
    if (raw?.all === true) changed = await markRead(db, 'all');
    else if (Array.isArray(raw?.ids)) changed = await markRead(db, raw.ids.map(Number));
    else throw new AdminError(400, 'Notifications non indiquées.');
    return json({ ok: true, changed, unread: await unreadCount(db) });
  });
