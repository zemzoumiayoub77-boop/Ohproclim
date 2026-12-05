/** DELETE /api/admin/push/devices/:id (admin only): removes a device (e.g. a lost phone). */
import type { APIRoute } from 'astro';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, idParam, json } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { removeDevice } from '@/lib/server/notifications';

export const prerender = false;

export const DELETE: APIRoute = (ctx) =>
  handle('remove device', async () => {
    if (!(await removeDevice(getDb(), { id: idParam(ctx, 'id') }))) throw new AdminError(404, 'Appareil introuvable.');
    return json({ ok: true });
  });
