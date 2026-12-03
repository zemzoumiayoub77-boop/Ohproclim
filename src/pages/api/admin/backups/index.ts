/**
 * GET /api/admin/backups   automatic weekly backups stored in the private
 * bucket, and when a copy was last downloaded (src/lib/server/backup.ts).
 */
import type { APIRoute } from 'astro';
import { handle, json } from '@/lib/server/api';
import { DOWNLOAD_REMINDER_DAYS, KEEP_SNAPSHOTS, lastDownload, listSnapshots, SNAPSHOT_STALE_DAYS } from '@/lib/server/backup';
import { getDb, getEnv } from '@/lib/server/env';

export const prerender = false;

export const GET: APIRoute = () =>
  handle('list backups', async () => {
    const [snapshots, downloadedAt] = await Promise.all([listSnapshots(getEnv().PRIVATE), lastDownload(getDb())]);
    return json({ snapshots, downloadedAt, keep: KEEP_SNAPSHOTS, staleDays: SNAPSHOT_STALE_DAYS, reminderDays: DOWNLOAD_REMINDER_DAYS });
  });
