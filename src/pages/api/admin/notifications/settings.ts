/**
 * Which events are pushed to the devices (admin only). The notification
 * centre always records every event.
 *  GET  → { settings: { quote, review, contact, system } }
 *  PUT  { quote?: boolean, review?: boolean, contact?: boolean, system?: boolean }
 */
import type { APIRoute } from 'astro';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { getSettings, NOTIFICATION_TYPES, saveSettings, type NotificationType } from '@/lib/server/notifications';

export const prerender = false;

export const GET: APIRoute = () => handle('notification settings', async () => json({ settings: await getSettings(getDb()) }));

export const PUT: APIRoute = ({ request }) =>
  handle('save notification settings', async () => {
    const raw = await readJson(request, 1024);
    if (!raw || typeof raw !== 'object') throw new AdminError(400, 'Réglages invalides.');
    const s: Partial<Record<NotificationType, boolean>> = {};
    for (const t of NOTIFICATION_TYPES) {
      const v = (raw as Record<string, unknown>)[t];
      if (v !== undefined && typeof v !== 'boolean') throw new AdminError(400, 'Réglages invalides.');
      if (typeof v === 'boolean') s[t] = v;
    }
    await saveSettings(getDb(), s);
    return json({ ok: true, settings: await getSettings(getDb()) });
  });
