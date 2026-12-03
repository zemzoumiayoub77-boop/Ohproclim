/**
 * GET /api/admin/storage   photo storage check (read-only): usage and
 * anything out of place (see src/lib/server/media-store.ts).
 */
import type { APIRoute } from 'astro';
import { handle, json } from '@/lib/server/api';
import { getBuckets, getDb } from '@/lib/server/env';
import { inspectStorage } from '@/lib/server/media-store';

export const prerender = false;

export const GET: APIRoute = () => handle('inspect storage', async () => json({ report: await inspectStorage(getDb(), getBuckets()) }));
