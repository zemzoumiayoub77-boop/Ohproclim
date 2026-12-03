/**
 * GET /api/health: runtime + database check.
 * Public, read-only, exposes no data: only whether the D1 schema is present.
 */
import type { APIRoute } from 'astro';
import { getDb } from '@/lib/server/env';

export const prerender = false;

const REQUIRED_TABLES = [
  'services',
  'projects',
  'project_images',
  'testimonials',
  'quote_requests',
  'faqs',
  'company_settings',
] as const;

export const GET: APIRoute = async () => {
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
  try {
    const { results } = await getDb()
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all<{ name: string }>();
    const present = new Set(results.map((r) => r.name));
    const missing = REQUIRED_TABLES.filter((t) => !present.has(t));
    const ok = missing.length === 0;
    return new Response(JSON.stringify({ ok, database: ok ? 'ready' : 'schema-missing', missing }), {
      status: ok ? 200 : 503,
      headers,
    });
  } catch {
    // Never leak internal error details publicly.
    return new Response(JSON.stringify({ ok: false, database: 'unavailable' }), { status: 503, headers });
  }
};
