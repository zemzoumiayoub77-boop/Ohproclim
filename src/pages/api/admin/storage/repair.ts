/**
 * POST /api/admin/storage/repair   fixes what the storage check found:
 * copies missing photos, removes public copies that should not be public and
 * deletes unused private files (older than one hour).
 */
import type { APIRoute } from 'astro';
import { handle, json } from '@/lib/server/api';
import { getBuckets, getDb } from '@/lib/server/env';
import { repairStorage } from '@/lib/server/media-store';

export const prerender = false;

export const POST: APIRoute = () => handle('repair storage', async () => json(await repairStorage(getDb(), getBuckets())));
