/**
 * Small helpers shared by the admin API routes.
 */
import type { APIContext } from 'astro';
import { AdminError } from '@/lib/server/admin-projects';

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
}

/** Runs a handler and turns errors into clear JSON messages (French). */
export async function handle(label: string, fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof AdminError) return json({ error: err.message, ...(err.fields ? { fields: err.fields } : {}) }, err.status);
    console.error(`[admin-api] ${label} failed`, err);
    return json({ error: 'Une erreur est survenue. Réessayez dans un instant.' }, 500);
  }
}

/** Positive integer route parameter, or a 404. */
export function idParam(ctx: APIContext, name: string): number {
  const raw = ctx.params[name] ?? '';
  if (!/^\d{1,10}$/.test(raw)) throw new AdminError(404, 'Élément introuvable.');
  return Number(raw);
}

const MAX_JSON_BYTES = 32 * 1024;

/** JSON body with a size limit. */
export async function readJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_JSON_BYTES) throw new AdminError(413, 'Données trop volumineuses.');
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) throw new AdminError(413, 'Données trop volumineuses.');
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AdminError(400, 'Données invalides.');
  }
}
