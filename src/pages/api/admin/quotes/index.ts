/** GET /api/admin/quotes: every quote request, newest first (admin only). */
import type { APIRoute } from 'astro';
import { handle, json } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { listQuotes } from '@/lib/server/quotes';

export const prerender = false;

export const GET: APIRoute = () => handle('list quotes', async () => json({ quotes: await listQuotes(getDb()) }));
