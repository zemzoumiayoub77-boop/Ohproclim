/**
 * Director's devices that receive push notifications (admin only).
 *  GET    ?endpoint=…  list (the endpoints themselves are never sent back;
 *                       `current` tells which one is the device asking)
 *  POST   { endpoint, keys: { p256dh, auth }, label }  add / refresh this device
 *  DELETE { endpoint }  this device stops receiving notifications
 * Only push services of known browsers are accepted (src/lib/push/webpush.ts).
 */
import type { APIRoute } from 'astro';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, json, readJson } from '@/lib/server/api';
import { getDb, getEnv } from '@/lib/server/env';
import { listDevices, MAX_ACTIVE_DEVICES, parseDevice, pushConfigFromEnv, removeDevice, saveDevice, TooManyDevices } from '@/lib/server/notifications';

export const prerender = false;

const testOrigin = () => pushConfigFromEnv(getEnv() as unknown as Record<string, unknown>).testOrigin ?? '';

/** The endpoint is sent in the body (POST) so it never appears in logs or URLs. */
const endpointOf = (raw: unknown) => (raw && typeof raw === 'object' && typeof (raw as { endpoint?: unknown }).endpoint === 'string' ? (raw as { endpoint: string }).endpoint : '');

export const GET: APIRoute = () => handle('list devices', async () => json({ devices: await listDevices(getDb()) }));

/** POST with { current: endpoint } only = "list, and tell me which one is me". */
export const POST: APIRoute = ({ request }) =>
  handle('save device', async () => {
    const raw = await readJson(request, 4096);
    const db = getDb();
    if (raw && typeof raw === 'object' && 'current' in raw && !('endpoint' in raw)) {
      const current = String((raw as { current: unknown }).current ?? '');
      return json({ devices: await listDevices(db, current) });
    }
    const d = parseDevice(raw, testOrigin());
    if (!d) throw new AdminError(400, 'Abonnement aux notifications invalide. Réessayez depuis ce navigateur.');
    const id = await saveDevice(db, d).catch((err: unknown) => {
      if (err instanceof TooManyDevices) throw new AdminError(409, `${MAX_ACTIVE_DEVICES} appareils reçoivent déjà les notifications (maximum). Retirez-en un dans « Appareils inscrits », puis réessayez.`);
      throw err;
    });
    return json({ ok: true, id, devices: await listDevices(db, d.endpoint) }, 201);
  });

export const DELETE: APIRoute = ({ request }) =>
  handle('remove device', async () => {
    const endpoint = endpointOf(await readJson(request, 4096));
    if (!endpoint) throw new AdminError(400, 'Appareil non indiqué.');
    const removed = await removeDevice(getDb(), { endpoint });
    return json({ ok: true, removed });
  });
