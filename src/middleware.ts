/**
 * Guards the administrator area. Runs on every server-rendered request:
 *  - /admin/*      pages: Cloudflare Access identity required, else 403 page.
 *  - /api/admin/*  APIs:  identity required (401 JSON) and, for every
 *                  state-changing method, a same-origin JSON/upload request
 *                  (CSRF protection, 403 JSON).
 * Admin responses are never cached or indexed and cannot be framed.
 * Public pages pass through untouched.
 */
import { defineMiddleware } from 'astro:middleware';
import { checkSameOrigin, verifyAdmin } from '@/lib/server/access';
import { getEnv } from '@/lib/server/env';

const isAdminPath = (p: string) => p === '/admin' || p.startsWith('/admin/');
const isAdminApi = (p: string) => p === '/api/admin' || p.startsWith('/api/admin/');
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function harden(res: Response): Response {
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'no-store');
  out.headers.set('x-robots-tag', 'noindex, nofollow');
  out.headers.set('x-frame-options', 'DENY');
  out.headers.set('x-content-type-options', 'nosniff');
  out.headers.set('referrer-policy', 'same-origin');
  return out;
}

const json = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

const DENIED_PAGE = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Accès refusé · O&amp;H PRO CLIM</title>
<body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#0a1b33;line-height:1.6">
<h1 style="font-size:1.5rem">Accès réservé</h1>
<p>Cette page est réservée à l’administrateur du site. Connectez-vous avec l’adresse e-mail autorisée.</p>
<p><a href="/" style="color:#17689e">Retour au site</a></p></body></html>`;

export const onRequest = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  const page = isAdminPath(pathname);
  const api = isAdminApi(pathname);
  if (!(page || api) || context.isPrerendered) return next();

  const env = getEnv();
  const result = await verifyAdmin(context.request, {
    ACCESS_TEAM_DOMAIN: String(env.ACCESS_TEAM_DOMAIN ?? ''),
    ACCESS_AUD: String(env.ACCESS_AUD ?? ''),
    ADMIN_EMAIL: String(env.ADMIN_EMAIL ?? ''),
    DEV_ADMIN_EMAIL: String((env as { DEV_ADMIN_EMAIL?: string }).DEV_ADMIN_EMAIL ?? ''),
  });

  if (!result.ok) {
    console.warn(`[admin] access denied (${result.reason}) ${context.request.method} ${pathname}`);
    return harden(
      api
        ? json(401, 'Session expirée ou accès non autorisé. Rechargez la page pour vous reconnecter.')
        : new Response(DENIED_PAGE, { status: 403, headers: { 'content-type': 'text/html; charset=utf-8' } }),
    );
  }

  if (api && !SAFE_METHODS.has(context.request.method) && !checkSameOrigin(context.request)) {
    return harden(json(403, 'Requête refusée (origine non vérifiée).'));
  }

  context.locals.admin = result.admin;
  return harden(await next());
});
