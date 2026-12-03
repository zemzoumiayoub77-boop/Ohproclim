/**
 * POST /api/admin/backups/download   {}                 → a fresh backup now
 *                                    { name: "auto-…" } → a stored weekly backup
 * Returns the JSON file as a download. A POST (not a link) so that it goes
 * through the admin checks (same-origin, rate limit) and is written to the
 * admin log ("Sauvegarde téléchargée"): the file holds customer details.
 */
import type { APIRoute } from 'astro';
import { AdminError } from '@/lib/server/admin-projects';
import { handle, readJson } from '@/lib/server/api';
import { buildSnapshot, downloadName, isSnapshotName, SNAPSHOT_PREFIX, snapshotJson } from '@/lib/server/backup';
import { getDb, getEnv } from '@/lib/server/env';

export const prerender = false;

const headers = (filename: string) => ({
  'content-type': 'application/json; charset=utf-8',
  'content-disposition': `attachment; filename="${filename}"`,
  'cache-control': 'private, no-store',
});

export const POST: APIRoute = ({ request }) =>
  handle('download backup', async () => {
    const body = (await readJson(request)) as { name?: unknown } | null;
    const name = body && typeof body === 'object' ? body.name : undefined;
    if (name === undefined) {
      const snap = await buildSnapshot(getDb());
      return new Response(snapshotJson(snap), { headers: headers(downloadName(snap)) });
    }
    if (typeof name !== 'string' || !isSnapshotName(name)) throw new AdminError(404, 'Sauvegarde introuvable.');
    const object = await getEnv().PRIVATE.get(SNAPSHOT_PREFIX + name);
    if (!object) throw new AdminError(404, 'Sauvegarde introuvable.');
    return new Response(object.body, { headers: headers(`ohproclim-sauvegarde-${name.replace(/^auto-/, '')}`) });
  });
