/**
 * GET /api/admin/push/config (admin only): the VAPID PUBLIC key the browser
 * needs to subscribe (applicationServerKey). The private key never leaves
 * the Worker secret VAPID_PRIVATE_KEY.
 */
import type { APIRoute } from 'astro';
import { handle, json } from '@/lib/server/api';
import { getEnv } from '@/lib/server/env';
import { pushConfigFromEnv } from '@/lib/server/notifications';

export const prerender = false;

export const GET: APIRoute = () =>
  handle('push config', async () => {
    const cfg = pushConfigFromEnv(getEnv() as unknown as Record<string, unknown>);
    return json({ configured: !!cfg.vapid, publicKey: cfg.vapid?.publicKey ?? null });
  });
