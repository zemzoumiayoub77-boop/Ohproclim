/**
 * POST /api/admin/push/test (admin only): sends a test notification.
 * { endpoint } = only this device; {} = every active device.
 * The answer says honestly what the push service(s) replied. Test messages
 * are not stored in the notification centre.
 */
import type { APIRoute } from 'astro';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb, getEnv } from '@/lib/server/env';
import { activeSubscriptions, deliver, MESSAGES, pushConfigFromEnv } from '@/lib/server/notifications';

export const prerender = false;

export const POST: APIRoute = ({ request }) =>
  handle('test push', async () => {
    const cfg = pushConfigFromEnv(getEnv() as unknown as Record<string, unknown>);
    if (!cfg.vapid) throw new AdminError(503, 'Les notifications ne sont pas encore configurées sur le serveur (clé VAPID manquante).');
    const raw = (await readJson(request, 4096)) as { endpoint?: unknown } | null;
    const only = raw && typeof raw.endpoint === 'string' ? raw.endpoint : '';
    const db = getDb();
    const subs = (await activeSubscriptions(db)).filter((s) => !only || s.endpoint === only);
    if (!subs.length) throw new AdminError(404, only ? 'Cet appareil n’est pas inscrit aux notifications. Activez-les d’abord.' : 'Aucun appareil inscrit aux notifications.');
    const report = await deliver(db, subs, { ...MESSAGES.test, url: '/admin/notifications', tag: `test-${Date.now()}` }, { ...cfg, retryDelays: [1500] });
    return json({ ok: report.sent > 0, report });
  });
