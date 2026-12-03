/** GET /api/admin/reviews: every review, hidden ones included (admin only). */
import type { APIRoute } from 'astro';
import { handle, json } from '@/lib/server/api';
import { getDb } from '@/lib/server/env';
import { listAllReviews } from '@/lib/server/reviews';

export const prerender = false;

export const GET: APIRoute = () => handle('list reviews', async () => json({ reviews: await listAllReviews(getDb()) }));
